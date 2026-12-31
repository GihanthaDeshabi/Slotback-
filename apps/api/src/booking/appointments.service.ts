import { Injectable } from '@nestjs/common';
import { audit, Actor } from '../core/audit';
import { Clock } from '../core/clock';
import { Database, Tx } from '../core/database';
import { conflict, invalid, notFound } from '../core/errors';
import { addMinutes, at, busyUntil, dayRange, isDate, local, MINUTE, timeLabel } from '../core/time';
import { Prisma } from '../generated/prisma/client';
import { RecoveryService } from '../recovery/recovery.service';
import type { AppointmentView, BlockDto, CreateAppointmentDto, FreeTimesQuery, OutcomeDto, RangeQuery, UpdateAppointmentDto } from './booking.dto';
import { DiaryService } from './diary.service';

const include = { staff: true, service: true, customer: true } satisfies Prisma.AppointmentInclude;
type Row = Prisma.AppointmentGetPayload<{ include: typeof include }>;

export const appointmentView = (a: Row): AppointmentView => ({
  id: a.id, staffId: a.staffId, staffName: a.staff.name, serviceId: a.serviceId, serviceName: a.serviceName, color: a.service.color,
  customerId: a.customerId, customerName: a.customer.name, customerPhone: a.customer.phone, startsAt: a.startsAt, endsAt: a.endsAt,
  durationMin: a.durationMin, bufferMin: a.bufferMin, priceMinor: a.priceMinor, status: a.status, source: a.source, openingId: a.openingId,
  paidMinor: a.paidMinor, notes: a.notes, version: a.version,
});

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly diary: DiaryService,
    private readonly recovery: RecoveryService,
  ) {}

  async get(businessId: string, id: string) {
    const row = await this.db.appointment.findFirst({ where: { id, businessId }, include: { ...include, originalOpening: true } });
    if (!row) throw notFound('That booking');
    const history = await this.db.auditEvent.findMany({ where: { businessId, appointmentId: id }, orderBy: { seq: 'desc' }, take: 20 });
    return {
      ...appointmentView(row), recoveryId: row.originalOpening?.id ?? null,
      history: history.map((h) => ({ id: h.id, title: h.title, detail: h.detail, actorName: h.actorName, at: h.at })),
    };
  }

  /** Everything the calendar draws between two local dates. */
  async calendar(businessId: string, query: RangeQuery) {
    if (!isDate(query.from) || !isDate(query.to)) throw invalid('from', 'Choose a valid date.');
    const business = await this.db.business.findUniqueOrThrow({ where: { id: businessId } });
    const { start, end } = dayRange(query.from, query.to, business.timezone);
    if (end <= start || end.getTime() - start.getTime() > 45 * 24 * 60 * MINUTE) throw invalid('to', 'Choose up to 45 days.');
    const overlap = { businessId, startsAt: { lt: end }, endsAt: { gt: start }, ...(query.staffId ? { staffId: query.staffId } : {}) };
    const [staff, appointments, openings, blocks] = await Promise.all([
      this.db.staff.findMany({ where: { businessId, archivedAt: null }, include: { hours: { orderBy: [{ weekday: 'asc' }, { startMin: 'asc' }] } }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }),
      this.db.appointment.findMany({ where: { ...overlap, status: { not: 'CANCELLED' } }, include, orderBy: [{ startsAt: 'asc' }, { id: 'asc' }] }),
      this.db.opening.findMany({ where: { ...overlap, status: { in: ['WAITING', 'OFFERING', 'HELD', 'EXHAUSTED'] } }, orderBy: [{ startsAt: 'asc' }, { id: 'asc' }] }),
      this.db.diaryBlock.findMany({ where: overlap, orderBy: [{ startsAt: 'asc' }, { id: 'asc' }] }),
    ]);
    return {
      now: await this.clock.now(businessId),
      staff: staff.map((s) => ({ id: s.id, name: s.name, color: s.color, hours: s.hours.map(({ weekday, startMin, endMin }) => ({ weekday, startMin, endMin })) })),
      appointments: appointments.map(appointmentView),
      openings: openings.map((o) => ({
        id: o.id, staffId: o.staffId, serviceName: o.serviceName, durationMin: o.durationMin, bufferMin: o.bufferMin, startsAt: o.startsAt, endsAt: o.endsAt, status: o.status,
      })),
      blocks: blocks.map((b) => ({ id: b.id, staffId: b.staffId, startsAt: b.startsAt, endsAt: b.endsAt, label: b.label })),
    };
  }

  private async offering(tx: Tx, businessId: string, staffId: string, serviceId: string) {
    const staff = await tx.staff.findFirst({ where: { id: staffId, businessId, archivedAt: null }, include: { services: true } });
    const service = await tx.service.findFirst({ where: { id: serviceId, businessId, archivedAt: null } });
    if (!staff) throw invalid('staffId', 'Choose a team member.');
    if (!service) throw invalid('serviceId', 'Choose a service.');
    if (!staff.services.some((s) => s.serviceId === serviceId)) throw invalid('staffId', `${staff.name} does not offer ${service.name}.`);
    return { staff, service };
  }

  async create(businessId: string, dto: CreateAppointmentDto, key: string | undefined, actor: Actor) {
    const replayed = async () => (key ? this.db.appointment.findFirst({ where: { businessId, idempotencyKey: key }, include }) : null);
    const earlier = await replayed();
    if (earlier) return appointmentView(earlier);
    try {
      const created = await this.db.tx(async (tx) => {
        const now = await this.clock.now(businessId, tx);
        const { staff, service } = await this.offering(tx, businessId, dto.staffId, dto.serviceId);
        const customer = await tx.customer.findFirst({ where: { id: dto.customerId, businessId, archivedAt: null } });
        if (!customer) throw invalid('customerId', 'Choose a customer.');
        const startsAt = new Date(dto.startsAt);
        if (startsAt < addMinutes(now, -5)) throw invalid('startsAt', 'Choose a time that has not passed.');
        const times = { startsAt, endsAt: addMinutes(startsAt, service.durationMin) };
        const visit = { businessId, staffId: staff.id, ...times };
        const slot = { ...visit, busyUntil: addMinutes(times.endsAt, service.bufferMin) };
        await this.diary.assertWorking(tx, slot);
        await this.recovery.yieldSlot(tx, slot, actor, now, dto.withdrawOffer ?? false);
        await this.diary.assertFree(tx, { ...slot, customerId: customer.id });
        const appointment = await tx.appointment.create({
          data: {
            ...visit, serviceId: service.id, customerId: customer.id, serviceName: service.name, durationMin: service.durationMin, bufferMin: service.bufferMin,
            priceMinor: service.priceMinor, notes: dto.notes || null, idempotencyKey: key ?? null,
          },
          include,
        });
        await tx.reservation.create({ data: { ...slot, customerId: customer.id, kind: 'APPOINTMENT', appointmentId: appointment.id } });
        await audit(tx, actor, { businessId, appointmentId: appointment.id, type: 'appointment.created', title: 'Appointment booked', detail: `${customer.name} · ${service.name}`, at: now });
        return appointment;
      });
      await this.recovery.announce(businessId);
      return appointmentView(created);
    } catch (error) {
      // Identical submits at once: whichever check stopped the loser, it returns the winner’s booking.
      const winner = await replayed();
      if (winner) return appointmentView(winner);
      throw error;
    }
  }

  async update(businessId: string, id: string, dto: UpdateAppointmentDto, actor: Actor) {
    const saved = await this.db.tx(async (tx) => {
      const known = await tx.appointment.findFirst({ where: { id, businessId } });
      if (!known) throw notFound('That booking');
      const now = await this.clock.now(businessId, tx);
      const staffId = dto.staffId ?? known.staffId;
      const serviceId = dto.serviceId ?? known.serviceId;
      const startsAt = dto.startsAt ? new Date(dto.startsAt) : known.startsAt;
      const changesService = serviceId !== known.serviceId;
      const moves = staffId !== known.staffId || changesService || startsAt.getTime() !== known.startsAt.getTime();

      let snapshot = { serviceName: known.serviceName, durationMin: known.durationMin, bufferMin: known.bufferMin, priceMinor: known.priceMinor };
      if (moves) {
        const { service } = await this.offering(tx, businessId, staffId, serviceId);
        if (changesService) snapshot = { serviceName: service.name, durationMin: service.durationMin, bufferMin: service.bufferMin, priceMinor: service.priceMinor };
        if (startsAt < addMinutes(now, -5)) throw invalid('startsAt', 'Choose a time that has not passed.');
      }
      const endsAt = addMinutes(startsAt, snapshot.durationMin);
      const slot = { businessId, staffId, startsAt, endsAt, busyUntil: addMinutes(endsAt, snapshot.bufferMin) };
      if (moves) {
        await this.diary.assertWorking(tx, slot);
        if (known.openingId) await tx.$queryRaw`SELECT "id" FROM "Opening" WHERE "id" = ${known.openingId}::uuid FOR UPDATE`;
        await this.recovery.yieldSlot(tx, slot, actor, now, dto.withdrawOffer ?? false);
      }

      await tx.$queryRaw`SELECT "id" FROM "Appointment" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const current = await tx.appointment.findUniqueOrThrow({ where: { id } });
      if (current.version !== dto.version) throw conflict('STALE', 'Somebody else changed this booking. Review it and try again.');
      if (current.status !== 'BOOKED') throw conflict('NOT_EDITABLE', 'Only upcoming bookings can be changed.');

      let recovered: { source?: 'STAFF'; openingId?: null } = {};
      if (moves) {
        await this.diary.assertFree(tx, { ...slot, customerId: current.customerId }, { appointmentId: id });
        await tx.reservation.update({ where: { appointmentId: id }, data: { staffId, startsAt, endsAt, busyUntil: slot.busyUntil } });
        // A moved replacement no longer fills the slot it was meant to recover.
        if (current.openingId) {
          recovered = { source: 'STAFF', openingId: null };
          await tx.opening.update({ where: { id: current.openingId }, data: { status: 'CLOSED', closeReason: 'REPLACEMENT_MOVED', closedAt: now } });
          await audit(tx, actor, { businessId, openingId: current.openingId, type: 'replacement.moved', title: 'Replacement moved', detail: 'No longer counts as a recovery', at: now });
        }
        const { timezone } = await tx.business.findUniqueOrThrow({ where: { id: businessId } });
        await audit(tx, actor, {
          businessId, appointmentId: id, type: 'appointment.moved', title: 'Appointment rescheduled',
          detail: `${timeLabel(current.startsAt, timezone)} to ${local(startsAt, timezone).setLocale('en').toFormat('d LLL')}, ${timeLabel(startsAt, timezone)}`, at: now,
        });
      }
      return tx.appointment.update({
        where: { id },
        data: { staffId, serviceId, startsAt, endsAt, ...snapshot, ...recovered, notes: dto.notes === undefined ? undefined : dto.notes || null, version: { increment: 1 } },
        include,
      });
    });
    await this.recovery.announce(businessId);
    return appointmentView(saved);
  }

  /** Attendance and payment are each recorded once. Repeating the same answer changes nothing. */
  async outcome(businessId: string, id: string, dto: OutcomeDto, actor: Actor) {
    const saved = await this.db.tx(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Appointment" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const current = await tx.appointment.findFirst({ where: { id, businessId }, include });
      if (!current) throw notFound('That booking');
      if (dto.outcome === 'NO_SHOW' && dto.paid) throw invalid('paid', 'A no-show cannot be marked as paid.');
      const wanted = dto.outcome === 'ATTENDED' ? 'COMPLETED' : 'NO_SHOW';
      const now = await this.clock.now(businessId, tx);
      if (current.status === 'BOOKED') {
        if (current.startsAt > now) throw conflict('NOT_STARTED', 'This visit has not started yet.');
      } else if (current.status !== wanted) {
        throw conflict('OUTCOME_RECORDED', 'This visit already has a different outcome.');
      } else if (!dto.paid || current.paidMinor !== null) {
        return { row: current, changed: false };
      }
      const pays = Boolean(dto.paid) && current.paidMinor === null;
      const row = await tx.appointment.update({
        where: { id },
        data: {
          status: wanted, outcomeAt: current.outcomeAt ?? now, version: { increment: 1 },
          ...(pays ? { paidMinor: current.priceMinor, paidAt: now } : {}),
        },
        include,
      });
      await audit(tx, actor, {
        businessId, appointmentId: id, openingId: current.openingId, type: wanted === 'NO_SHOW' ? 'visit.no_show' : 'visit.attended',
        title: wanted === 'NO_SHOW' ? 'No-show' : pays ? 'Attended and paid' : 'Attended', detail: current.customer.name, at: now,
      });
      return { row, changed: true };
    });
    if (saved.changed) await this.recovery.announce(businessId);
    return appointmentView(saved.row);
  }

  /** Start times that would pass every check, every 15 minutes. The save checks again. */
  async freeTimes(businessId: string, query: FreeTimesQuery) {
    if (!isDate(query.date)) throw invalid('date', 'Choose a valid date.');
    const [business, staff, service, now] = await Promise.all([
      this.db.business.findUniqueOrThrow({ where: { id: businessId } }),
      this.db.staff.findFirst({ where: { id: query.staffId, businessId }, include: { hours: true, services: true } }),
      this.db.service.findFirst({ where: { id: query.serviceId, businessId } }),
      this.clock.now(businessId),
    ]);
    if (!staff || !service) throw notFound('That team member or service');
    const { start, end } = dayRange(query.date, query.date, business.timezone);
    const weekday = local(start, business.timezone).weekday;
    const periods = staff.hours.filter((h) => h.weekday === weekday).sort((a, b) => a.startMin - b.startMin);
    if (!periods.length || !staff.services.some((s) => s.serviceId === service.id)) return { times: [] };
    const where = { businessId, staffId: staff.id, startsAt: { lt: end }, endsAt: { gt: addMinutes(start, -240) } };
    const [reservations, blocks, openings] = await Promise.all([
      this.db.reservation.findMany({ where }), this.db.diaryBlock.findMany({ where }),
      this.db.opening.findMany({ where: { ...where, status: { in: ['WAITING', 'OFFERING', 'HELD', 'EXHAUSTED'] } } }),
    ]);
    const busy = [...reservations.filter((r) => !query.ignoreAppointmentId || r.appointmentId !== query.ignoreAppointmentId), ...blocks.map((b) => ({ ...b, busyUntil: b.endsAt }))];
    const onOffer = openings.map((o) => ({ startsAt: o.startsAt, busyUntil: busyUntil(o) }));
    const length = service.durationMin + service.bufferMin;
    const times: { startsAt: Date; onOffer: boolean }[] = [];
    for (const period of periods) {
      for (let minute = period.startMin; minute + length <= period.endMin; minute += 15) {
        const startsAt = at(query.date, minute, business.timezone);
        const until = addMinutes(startsAt, length);
        const hits = (item: { startsAt: Date; busyUntil: Date }) => item.startsAt < until && item.busyUntil > startsAt;
        if (startsAt < now || busy.some(hits)) continue;
        times.push({ startsAt, onOffer: onOffer.some(hits) });
      }
    }
    return { times };
  }

  async addBlock(businessId: string, dto: BlockDto) {
    const staff = await this.db.staff.findFirst({ where: { id: dto.staffId, businessId, archivedAt: null } });
    if (!staff) throw invalid('staffId', 'Choose a team member.');
    const startsAt = new Date(dto.startsAt);
    const slot = { businessId, staffId: staff.id, startsAt, endsAt: addMinutes(startsAt, dto.minutes) };
    const block = await this.db.tx(async (tx) => {
      await this.diary.assertFree(tx, { ...slot, busyUntil: slot.endsAt });
      return tx.diaryBlock.create({ data: { ...slot, label: dto.label } });
    });
    await this.recovery.announce(businessId);
    return { id: block.id };
  }

  async removeBlock(businessId: string, id: string) {
    const { count } = await this.db.diaryBlock.deleteMany({ where: { id, businessId } });
    if (!count) throw notFound('That blocked time');
    await this.recovery.announce(businessId);
    return { ok: true };
  }
}
