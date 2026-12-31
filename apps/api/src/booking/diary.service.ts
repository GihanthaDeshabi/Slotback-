import { Injectable } from '@nestjs/common';
import type { Tx } from '../core/database';
import { AppError, conflict } from '../core/errors';
import { local, localDate, minuteLabel, timeLabel } from '../core/time';

/** `busyUntil` is the end plus the buffer. It blocks the provider, never the customer. */
export interface Interval { businessId: string; staffId: string; startsAt: Date; endsAt: Date; busyUntil: Date }
export interface Clash { code: 'SLOT_TAKEN' | 'CUSTOMER_BUSY' | 'DIARY_CONFLICT'; message: string }
interface Ignore { appointmentId?: string; holdId?: string }

/**
 * The one place that answers "is this time free?". Manual bookings, offers, holds and
 * confirmations all use it. The exclusion constraints on Reservation back it up.
 */
@Injectable()
export class DiaryService {
  async clash(tx: Tx, slot: Interval & { customerId?: string }, ignore: Ignore = {}): Promise<Clash | null> {
    const { businessId, staffId, startsAt, endsAt, busyUntil } = slot;
    const { timezone } = await tx.business.findUniqueOrThrow({ where: { id: businessId }, select: { timezone: true } });
    const range = (item: { startsAt: Date; endsAt: Date }) => `${timeLabel(item.startsAt, timezone)} to ${timeLabel(item.endsAt, timezone)}`;
    const extra = (item: { endsAt: Date; busyUntil: Date }) => {
      const minutes = Math.round((item.busyUntil.getTime() - item.endsAt.getTime()) / 60_000);
      return minutes ? `, then ${minutes} minutes to prepare` : '';
    };

    const rows = await tx.reservation.findMany({
      where: {
        businessId,
        OR: [
          { staffId, startsAt: { lt: busyUntil }, busyUntil: { gt: startsAt } },
          ...(slot.customerId ? [{ customerId: slot.customerId, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } }] : []),
        ],
      },
      include: { staff: true },
    });
    const others = rows.filter((r) =>
      !(ignore.holdId && r.holdId === ignore.holdId) && !(ignore.appointmentId && r.appointmentId === ignore.appointmentId));
    const provider = others.find((r) => r.staffId === staffId);
    if (provider) return { code: 'SLOT_TAKEN', message: `${provider.staff.name} already has a booking from ${range(provider)}${extra(provider)}.` };
    if (others[0]) return { code: 'CUSTOMER_BUSY', message: `This customer already has a visit from ${range(others[0])}.` };

    const block = await tx.diaryBlock.findFirst({ where: { businessId, staffId, startsAt: { lt: busyUntil }, endsAt: { gt: startsAt } }, include: { staff: true } });
    if (block) return { code: 'DIARY_CONFLICT', message: `${block.staff.name} is busy from ${range(block)}: ${block.label}.` };
    return null;
  }

  /**
   * Bookings and blocked times live in two tables, so no single constraint covers both. Taking the
   * provider's row first makes two saves for one provider wait for each other.
   */
  async assertFree(tx: Tx, slot: Interval & { customerId?: string }, ignore?: Ignore) {
    await tx.$queryRaw`SELECT "id" FROM "Staff" WHERE "id" = ${slot.staffId}::uuid FOR NO KEY UPDATE`;
    const clash = await this.clash(tx, slot, ignore);
    if (clash) throw conflict(clash.code, clash.message);
  }

  /** The visit and its buffer must fit inside one working period, so nothing runs into a break. */
  async assertWorking(tx: Tx, slot: Interval) {
    // One connection per transaction, so queries run one after another.
    const business = await tx.business.findUniqueOrThrow({ where: { id: slot.businessId } });
    const staff = await tx.staff.findUniqueOrThrow({ where: { id: slot.staffId }, include: { hours: true } });
    const start = local(slot.startsAt, business.timezone);
    const periods = staff.hours.filter((h) => h.weekday === start.weekday).sort((a, b) => a.startMin - b.startMin);
    const from = start.hour * 60 + start.minute;
    const to = from + Math.round((slot.busyUntil.getTime() - slot.startsAt.getTime()) / 60_000);
    if (!periods.length) {
      throw new AppError(409, 'OUTSIDE_HOURS', `${staff.name} does not work on ${start.setLocale('en').weekdayLong}s.`);
    }
    if (!periods.some((p) => from >= p.startMin && to <= p.endMin)) {
      const text = periods.map((p) => `${minuteLabel(p.startMin)} to ${minuteLabel(p.endMin)}`).join(' and ');
      const buffer = Math.round((slot.busyUntil.getTime() - slot.endsAt.getTime()) / 60_000);
      throw new AppError(409, 'OUTSIDE_HOURS',
        `${staff.name} works ${text} on ${localDate(slot.startsAt, business.timezone)}.${buffer ? ` This service also needs ${buffer} minutes afterwards.` : ''}`);
    }
  }
}
