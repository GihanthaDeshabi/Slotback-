import { Injectable } from '@nestjs/common';
import { Actor, audit } from '../core/audit';
import { Clock } from '../core/clock';
import { Database, Tx } from '../core/database';
import { conflict, invalid, notFound } from '../core/errors';
import { slice } from '../core/paging.dto';
import { dateColumn, isDate, localDate } from '../core/time';
import { Prisma } from '../generated/prisma/client';
import { RecoveryService } from '../recovery/recovery.service';
import type { EntryActionDto, EntryPatchDto, PreferencesDto, PublicEntryDto, StaffEntryDto, WaitlistQuery } from './waitlist.dto';

const include = { customer: true, service: true, staff: true } satisfies Prisma.WaitlistEntryInclude;
type Row = Prisma.WaitlistEntryGetPayload<{ include: typeof include }>;
const column = (date: string) => new Date(`${date}T00:00:00Z`);

@Injectable()
export class WaitlistService {
  constructor(private readonly db: Database, private readonly clock: Clock, private readonly recovery: RecoveryService) {}

  private view(entry: Row, position: number | null, hasOffer: boolean) {
    return {
      id: entry.id, customerId: entry.customerId, customerName: entry.customer.name, customerPhone: entry.customer.phone,
      serviceId: entry.serviceId, serviceName: entry.service.name, staffId: entry.staffId, staffName: entry.staff?.name ?? null,
      durationMin: entry.durationMin, dateFrom: dateColumn(entry.dateFrom), dateTo: dateColumn(entry.dateTo), timeFromMin: entry.timeFromMin,
      timeToMin: entry.timeToMin, minNoticeMinutes: entry.minNoticeMinutes, contact: entry.contact, status: entry.status,
      joinedAt: entry.joinedAt, consentAt: entry.consentAt, consentSource: entry.consentSource, position, hasOffer,
    };
  }

  async list(businessId: string, query: WaitlistQuery) {
    const text = query.q?.trim();
    const where: Prisma.WaitlistEntryWhereInput = {
      businessId, status: query.status, serviceId: query.serviceId,
      ...(query.staffId ? { OR: [{ staffId: query.staffId }, { staffId: null }] } : {}),
      ...(text ? { customer: { OR: [{ name: { contains: text, mode: 'insensitive' } }, { phone: { contains: text } }] } } : {}),
    };
    const [rows, total, queue, offers, counts] = await Promise.all([
      this.db.waitlistEntry.findMany({ where, include, orderBy: [{ joinedAt: query.status === 'BOOKED' || query.status === 'LEFT' ? 'desc' : 'asc' }, { id: 'asc' }], ...slice(query) }),
      this.db.waitlistEntry.count({ where }),
      this.db.waitlistEntry.findMany({ where: { businessId, status: 'ACTIVE' }, select: { id: true }, orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }] }),
      this.db.offer.findMany({ where: { businessId, status: 'OPEN' }, select: { entryId: true } }),
      this.db.waitlistEntry.groupBy({ by: ['status'], where: { businessId }, _count: true }),
    ]);
    const place = new Map(queue.map((q, index) => [q.id, index + 1]));
    const offered = new Set(offers.map((o) => o.entryId));
    return {
      items: rows.map((r) => this.view(r, place.get(r.id) ?? null, offered.has(r.id))), total, page: query.page, pageSize: query.pageSize,
      counts: Object.fromEntries(counts.map((c) => [c.status, c._count])) as Partial<Record<Row['status'], number>>,
    };
  }

  /** Checks a service, provider and window; returns the columns to store. */
  private async preferences(tx: Tx, businessId: string, dto: PreferencesDto, now: Date, durationMin?: number) {
    const business = await tx.business.findUniqueOrThrow({ where: { id: businessId } });
    const service = await tx.service.findFirst({ where: { id: dto.serviceId, businessId, archivedAt: null } });
    if (!service) throw invalid('serviceId', 'Choose a service.');
    if (dto.staffId) {
      const staff = await tx.staff.findFirst({ where: { id: dto.staffId, businessId, archivedAt: null }, include: { services: true } });
      if (!staff) throw invalid('staffId', 'Choose a team member.');
      if (!staff.services.some((s) => s.serviceId === service.id)) throw invalid('staffId', `${staff.name} does not offer ${service.name}.`);
    }
    if (!isDate(dto.dateFrom)) throw invalid('dateFrom', 'Choose a valid date.');
    if (!isDate(dto.dateTo)) throw invalid('dateTo', 'Choose a valid date.');
    if (dto.dateTo < dto.dateFrom) throw invalid('dateTo', 'The last date must not be before the first.');
    if (dto.dateTo < localDate(now, business.timezone)) throw invalid('dateTo', 'Choose a date that has not passed.');
    const minutes = Math.max(durationMin ?? service.durationMin, service.durationMin);
    if (dto.timeToMin - dto.timeFromMin < minutes) throw invalid('timeToMin', `Allow at least ${minutes} minutes between the two times.`);
    return {
      serviceId: service.id, staffId: dto.staffId || null, durationMin: minutes, dateFrom: column(dto.dateFrom), dateTo: column(dto.dateTo),
      timeFromMin: dto.timeFromMin, timeToMin: dto.timeToMin, minNoticeMinutes: dto.minNoticeMinutes, contact: dto.contact,
    };
  }

  async add(businessId: string, dto: StaffEntryDto, actor: Actor) {
    await this.db.tx(async (tx) => {
      const now = await this.clock.now(businessId, tx);
      const customer = await tx.customer.findFirst({ where: { id: dto.customerId, businessId, archivedAt: null } });
      if (!customer) throw invalid('customerId', 'Choose a customer.');
      const wanted = await this.preferences(tx, businessId, dto, now, dto.durationMin);
      await tx.waitlistEntry.create({ data: { businessId, customerId: customer.id, ...wanted, joinedAt: now, consentAt: now, consentSource: `Recorded by ${actor.name}` } });
      // New consent replaces an earlier opt-out.
      if (customer.optedOutAt) await tx.customer.update({ where: { id: customer.id }, data: { optedOutAt: null } });
      await audit(tx, actor, { businessId, type: 'waitlist.joined', title: 'Added to the waitlist', detail: customer.name, at: now });
    });
    await this.recovery.announce(businessId);
    return { ok: true };
  }

  async edit(businessId: string, id: string, dto: EntryPatchDto, actor: Actor) {
    const customerId = await this.db.tx(async (tx) => {
      const entry = await tx.waitlistEntry.findFirst({ where: { id, businessId } });
      if (!entry) throw notFound('That waitlist entry');
      if (entry.status !== 'ACTIVE' && entry.status !== 'PAUSED') throw conflict('NOT_WAITING', 'This person is no longer waiting.');
      const merged: PreferencesDto = {
        serviceId: dto.serviceId ?? entry.serviceId, staffId: dto.staffId === undefined ? entry.staffId : dto.staffId,
        dateFrom: dto.dateFrom ?? dateColumn(entry.dateFrom), dateTo: dto.dateTo ?? dateColumn(entry.dateTo),
        timeFromMin: dto.timeFromMin ?? entry.timeFromMin, timeToMin: dto.timeToMin ?? entry.timeToMin,
        minNoticeMinutes: dto.minNoticeMinutes ?? entry.minNoticeMinutes, contact: dto.contact ?? entry.contact,
      };
      const duration = dto.durationMin ?? (merged.serviceId === entry.serviceId ? entry.durationMin : undefined);
      const now = await this.clock.now(businessId, tx);
      await tx.waitlistEntry.update({ where: { id }, data: await this.preferences(tx, businessId, merged, now, duration) });
      return entry.customerId;
    });
    // What they want changed, so an offer based on the old wishes is taken back.
    await this.recovery.withdrawFor(businessId, customerId, actor);
    await this.recovery.announce(businessId);
    return { ok: true };
  }

  async act(businessId: string, id: string, dto: EntryActionDto, actor: Actor) {
    const withdraw = await this.db.tx(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "WaitlistEntry" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const entry = await tx.waitlistEntry.findFirst({ where: { id, businessId }, include: { customer: true } });
      if (!entry) throw notFound('That waitlist entry');
      const now = await this.clock.now(businessId, tx);
      const from: Record<EntryActionDto['action'], Row['status'][]> = { PAUSE: ['ACTIVE'], RESUME: ['PAUSED'], LEAVE: ['ACTIVE', 'PAUSED'], REJOIN: ['LEFT', 'BOOKED'] };
      const done: Record<EntryActionDto['action'], Row['status']> = { PAUSE: 'PAUSED', RESUME: 'ACTIVE', LEAVE: 'LEFT', REJOIN: 'ACTIVE' };
      if (entry.status === done[dto.action]) return null;
      if (!from[dto.action].includes(entry.status)) throw conflict('NOT_POSSIBLE', 'That is not possible for this entry now. Refresh and try again.');
      const data: Prisma.WaitlistEntryUncheckedUpdateInput = { status: done[dto.action] };
      if (dto.action === 'LEAVE') data.closedAt = now;
      if (dto.action === 'REJOIN') {
        // Rejoining goes to the back of the queue and needs fresh consent.
        Object.assign(data, { joinedAt: now, consentAt: now, consentSource: `Recorded by ${actor.name}`, closedAt: null });
        await tx.customer.update({ where: { id: entry.customerId }, data: { optedOutAt: null } });
      }
      await tx.waitlistEntry.update({ where: { id }, data });
      const titles = { PAUSE: 'Waitlist place paused', RESUME: 'Waitlist place resumed', LEAVE: 'Left the waitlist', REJOIN: 'Rejoined the waitlist' };
      await audit(tx, actor, { businessId, type: `waitlist.${dto.action.toLowerCase()}`, title: titles[dto.action], detail: entry.customer.name, at: now });
      return dto.action === 'PAUSE' || dto.action === 'LEAVE' ? entry.customerId : null;
    });
    if (withdraw) await this.recovery.withdrawFor(businessId, withdraw, actor);
    await this.recovery.announce(businessId);
    return { ok: true };
  }

  // ---- the public form

  async publicStudio(slug: string) {
    const b = await this.db.business.findUnique({
      where: { slug }, include: { services: { where: { archivedAt: null }, orderBy: { name: 'asc' } }, staff: { where: { archivedAt: null }, include: { services: true }, orderBy: { sortOrder: 'asc' } } },
    });
    if (!b) throw notFound('That business');
    return {
      name: b.name, type: b.type, city: b.city, timezone: b.timezone, currency: b.currency, today: localDate(await this.clock.now(b.id), b.timezone),
      services: b.services.map((s) => ({ id: s.id, name: s.name, durationMin: s.durationMin, priceMinor: s.priceMinor })),
      staff: b.staff.map((s) => ({ id: s.id, name: s.name, serviceIds: s.services.map((x) => x.serviceId) })),
    };
  }

  /** The answer is the same whether or not we already know this contact, so it reveals nothing. */
  async join(slug: string, dto: PublicEntryDto) {
    const business = await this.db.business.findUnique({ where: { slug } });
    if (!business) throw notFound('That business');
    const businessId = business.id;
    await this.db.tx(async (tx) => {
      const now = await this.clock.now(businessId, tx);
      const wanted = await this.preferences(tx, businessId, dto, now);
      const contact = dto.contact === 'EMAIL' ? { email: dto.email!.toLowerCase() } : { phone: dto.phone!.replace(/[ ()-]/g, '') };
      const known = await tx.customer.findFirst({ where: { businessId, archivedAt: null, ...contact, name: { equals: dto.name, mode: 'insensitive' } } });
      const customer = known ?? (await tx.customer.create({ data: { businessId, name: dto.name, ...contact } }));
      if (customer.optedOutAt) await tx.customer.update({ where: { id: customer.id }, data: { optedOutAt: null } });
      const waiting = await tx.waitlistEntry.findFirst({ where: { businessId, customerId: customer.id, serviceId: wanted.serviceId, status: { in: ['ACTIVE', 'PAUSED'] } } });
      if (waiting) return;
      await tx.waitlistEntry.create({ data: { businessId, customerId: customer.id, ...wanted, joinedAt: now, consentAt: now, consentSource: 'Public waitlist form' } });
      await audit(tx, { type: 'CUSTOMER', name: customer.name }, { businessId, type: 'waitlist.joined', title: 'Joined the waitlist', detail: customer.name, at: now });
    });
    await this.recovery.announce(businessId);
    return { ok: true };
  }
}
