import { Injectable } from '@nestjs/common';
import type { Caller } from '../auth/auth.guard';
import { AppointmentsService } from '../booking/appointments.service';
import { Clock } from '../core/clock';
import { Database } from '../core/database';
import { invalid } from '../core/errors';
import { dayRange, isDate, localDate, shiftDate } from '../core/time';
import type { RecoveryDetail } from '../recovery/recovery.dto';
import { RecoveryQueries } from '../recovery/recovery.queries';
import { contribution, Replacement, summarise } from './money';
import type { OverviewView, ReportQuery, ReportView } from './reports.dto';

const TREND_DAYS = 7;
/** Below this many days of activity, a line would suggest a trend that is not there. */
const MIN_TREND_DAYS = 3;
const MOVED_WINDOW_MS = 14 * 86_400_000;

@Injectable()
export class ReportsService {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly appointments: AppointmentsService,
    private readonly recoveries: RecoveryQueries,
  ) {}

  /** The cohort: openings whose time falls in the range. One slot counts once, by its root opening. */
  private async cohort(businessId: string, start: Date, end: Date, staffId?: string) {
    const openings = await this.db.opening.findMany({
      where: { businessId, startsAt: { gte: start, lt: end }, ...(staffId ? { staffId } : {}) },
      include: { replacements: true },
    });
    const filled = openings.flatMap((o) => o.replacements.map((a) => ({ opening: o, appointment: a })));
    const cancelled = filled.length ? await this.db.appointment.findMany({
      where: { businessId, status: 'CANCELLED', customerId: { in: filled.map((f) => f.appointment.customerId) } },
      select: { id: true, customerId: true, serviceId: true, startsAt: true, cancelledAt: true, openingId: true },
    }) : [];
    const replacements = filled.map(({ opening, appointment }): Replacement & { startsAt: Date } => ({
      rootOpeningId: opening.rootOpeningId, status: appointment.status, paidMinor: appointment.paidMinor, startsAt: opening.startsAt,
      // The customer dropped another booking for the same service after this opening appeared: a move, not a gain.
      moved: cancelled.some((c) => c.id !== appointment.id && c.openingId === null && c.customerId === appointment.customerId
        && c.serviceId === appointment.serviceId && c.cancelledAt !== null && c.cancelledAt >= opening.createdAt
        && Math.abs(c.startsAt.getTime() - appointment.startsAt.getTime()) <= MOVED_WINDOW_MS),
    }));
    return { openings, replacements };
  }

  async report(businessId: string, query: ReportQuery): Promise<ReportView> {
    if (!isDate(query.from)) throw invalid('from', 'Choose a valid date.');
    if (!isDate(query.to)) throw invalid('to', 'Choose a valid date.');
    if (query.to < query.from) throw invalid('to', 'The last date must not be before the first.');
    const business = await this.db.business.findUniqueOrThrow({ where: { id: businessId } });
    const zone = business.timezone;
    const { start, end } = dayRange(query.from, query.to, zone);
    if (end.getTime() - start.getTime() > 367 * 86_400_000) throw invalid('to', 'Choose up to one year.');
    const range = { businessId, startsAt: { gte: start, lt: end }, ...(query.staffId ? { staffId: query.staffId } : {}) };
    const [{ openings, replacements }, visits] = await Promise.all([
      this.cohort(businessId, start, end, query.staffId),
      this.db.appointment.findMany({ where: range, select: { status: true, paidMinor: true, startsAt: true } }),
    ]);
    const totals = summarise(openings.map((o) => o.rootOpeningId), replacements);
    const assumptions = { refillPct: query.refillPct, marginPct: query.marginPct, extraCostMinor: query.extraCostMinor };

    const days: ReportView['days'] = [];
    for (let date = query.from; date <= query.to; date = shiftDate(date, 1)) {
      const on = (value: Date) => localDate(value, zone) === date;
      const day = summarise(openings.filter((o) => on(o.startsAt)).map((o) => o.rootOpeningId), replacements.filter((r) => on(r.startsAt)));
      days.push({
        date, cancellations: visits.filter((v) => v.status === 'CANCELLED' && on(v.startsAt)).length, eligibleOpenings: day.eligibleOpenings,
        confirmations: day.confirmations, attendedReplacements: day.attendedReplacements, noShows: day.noShows, recoveredSalesMinor: day.recoveredSalesMinor,
      });
    }
    return {
      from: query.from, to: query.to, timezone: zone, currency: business.currency,
      totals: {
        ...totals,
        visits: visits.filter((v) => v.status !== 'CANCELLED').length,
        cancellations: visits.filter((v) => v.status === 'CANCELLED').length,
        allNoShows: visits.filter((v) => v.status === 'NO_SHOW').length,
        totalSalesMinor: visits.reduce((sum, v) => sum + (v.paidMinor ?? 0), 0),
      },
      estimate: { ...assumptions, contributionMinor: contribution(totals.recoveredSalesMinor, totals.attendedReplacements, assumptions) },
      days,
    };
  }

  async overview(me: Caller, requested?: string): Promise<OverviewView> {
    const { businessId, timezone: zone } = me;
    const { now, mode, isDemo } = await this.clock.state(businessId);
    const today = localDate(now, zone);
    const date = requested ?? today;
    if (!isDate(date)) throw invalid('date', 'Choose a valid date.');
    const first = shiftDate(date, 1 - TREND_DAYS);
    const { start, end } = dayRange(first, date, zone);

    const [calendar, visits, { openings, replacements }, entries, activeWaitlist, openOffers, live] = await Promise.all([
      this.appointments.calendar(businessId, { from: date, to: date }),
      this.db.appointment.findMany({ where: { businessId, startsAt: { gte: start, lt: end } }, select: { status: true, startsAt: true } }),
      this.cohort(businessId, start, end),
      this.db.waitlistEntry.findMany({ where: { businessId, status: { not: 'PAUSED' }, OR: [{ closedAt: null }, { closedAt: { gte: start } }] }, select: { joinedAt: true, closedAt: true } }),
      this.db.waitlistEntry.count({ where: { businessId, status: 'ACTIVE' } }),
      this.db.offer.count({ where: { businessId, status: 'OPEN', expiresAt: { gt: now } } }),
      this.recoveries.live(businessId),
    ]);

    const days = Array.from({ length: TREND_DAYS }, (_, i) => shiftDate(first, i)).map((day) => {
      const on = (value: Date) => localDate(value, zone) === day;
      const dayEnd = dayRange(day, day, zone).end;
      const kept = visits.filter((v) => v.status !== 'CANCELLED' && on(v.startsAt));
      return {
        date: day, appointments: kept.length, completed: kept.filter((v) => v.status === 'COMPLETED').length,
        cancellations: visits.filter((v) => v.status === 'CANCELLED' && on(v.startsAt)).length,
        waiting: day >= today ? activeWaitlist : entries.filter((e) => e.joinedAt < dayEnd && (!e.closedAt || e.closedAt >= dayEnd)).length,
        ...summarise(openings.filter((o) => on(o.startsAt)).map((o) => o.rootOpeningId), replacements.filter((r) => on(r.startsAt))),
      };
    });
    const current = days[days.length - 1]!;
    const enough = days.filter((d) => d.appointments > 0).length >= MIN_TREND_DAYS;
    const trend = (pick: (day: (typeof days)[number]) => number) => (enough ? days.map((d) => ({ date: d.date, value: pick(d) })) : null);
    const lead: RecoveryDetail | null = live[0] ? await this.recoveries.detail(businessId, live[0].id) : null;

    return {
      now, clockRunning: mode === 'RUNNING', isDemo, today, date, timezone: zone,
      metrics: {
        appointments: { value: current.appointments, completed: current.completed, trend: trend((d) => d.appointments) },
        waitlist: { value: activeWaitlist, openOffers, trend: date === today ? trend((d) => d.waiting) : null },
        recovered: { value: current.attendedReplacements, cancellations: current.cancellations, trend: trend((d) => d.attendedReplacements) },
        // Financial figures are for the owner only.
        sales: me.role === 'OWNER' ? { valueMinor: current.recoveredSalesMinor, trend: trend((d) => d.recoveredSalesMinor) } : null,
      },
      calendar, live, lead,
    };
  }
}
