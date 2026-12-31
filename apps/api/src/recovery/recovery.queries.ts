import { Injectable } from '@nestjs/common';
import { DiaryService } from '../booking/diary.service';
import { Database } from '../core/database';
import { notFound } from '../core/errors';
import { busyUntil } from '../core/time';
import { Prisma } from '../generated/prisma/client';
import type { RecoveryDetail, RecoveryQuery, RecoverySummary } from './recovery.dto';
import { CLOSE_REASONS } from './recovery.service';

const include = {
  staff: true,
  // Offers can share a business time while the demo clock is paused; v7 IDs keep creation order.
  offers: { orderBy: [{ sentAt: 'desc' }, { id: 'desc' }], take: 1, include: { customer: true, hold: true } },
  replacements: { orderBy: { createdAt: 'desc' }, take: 1, include: { customer: true } },
} satisfies Prisma.OpeningInclude;
type Row = Prisma.OpeningGetPayload<{ include: typeof include }>;

function summary(o: Row): RecoverySummary {
  const offer = o.offers[0];
  const window = o.status === 'OFFERING' && offer?.status === 'OPEN' ? { from: offer.sentAt, to: offer.expiresAt }
    : o.status === 'HELD' && offer?.hold ? { from: offer.hold.createdAt, to: offer.hold.expiresAt } : null;
  return {
    id: o.id, status: o.status, closeReason: o.closeReason ? (CLOSE_REASONS[o.closeReason] ?? o.closeReason) : null, serviceName: o.serviceName,
    staffId: o.staffId, staffName: o.staff.name, startsAt: o.startsAt, endsAt: o.endsAt, durationMin: o.durationMin, priceMinor: o.priceMinor,
    createdAt: o.createdAt, windowStart: window?.from ?? null, deadline: window?.to ?? null, resumeAt: o.resumeAt,
    customerName: window ? offer!.customer.name : o.status === 'FILLED' ? (o.replacements[0]?.customer.name ?? null) : null,
  };
}

/** Holds waiting for staff come first, then the nearest deadline, then openings without one. */
export function byUrgency(a: RecoverySummary, b: RecoverySummary) {
  const rank = { HELD: 0, OFFERING: 1, EXHAUSTED: 2, WAITING: 3, FILLED: 4, CLOSED: 5 };
  return rank[a.status] - rank[b.status]
    || (a.deadline ?? a.startsAt).getTime() - (b.deadline ?? b.startsAt).getTime() || (a.id < b.id ? -1 : 1);
}

@Injectable()
export class RecoveryQueries {
  constructor(private readonly db: Database, private readonly diary: DiaryService) {}

  async live(businessId: string): Promise<RecoverySummary[]> {
    const rows = await this.db.opening.findMany({ where: { businessId, status: { in: ['HELD', 'OFFERING', 'EXHAUSTED', 'WAITING'] } }, include });
    return rows.map(summary).sort(byUrgency);
  }

  async list(businessId: string, query: RecoveryQuery) {
    const statuses = { live: ['HELD', 'OFFERING', 'WAITING'], filled: ['FILLED'], exhausted: ['EXHAUSTED'], closed: ['CLOSED'], all: undefined } as const;
    const wanted = statuses[query.view];
    const where: Prisma.OpeningWhereInput = { businessId, ...(wanted ? { status: { in: [...wanted] } } : {}) };
    const [rows, total, counts] = await Promise.all([
      this.db.opening.findMany({ where, include, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
      this.db.opening.count({ where }),
      this.db.opening.groupBy({ by: ['status'], where: { businessId }, _count: true }),
    ]);
    const items = rows.map(summary);
    if (query.view === 'live') items.sort(byUrgency);
    return { items, total, page: query.page, pageSize: query.pageSize, counts: Object.fromEntries(counts.map((c) => [c.status, c._count])) as Record<string, number> };
  }

  async detail(businessId: string, id: string): Promise<RecoveryDetail> {
    const row = await this.db.opening.findFirst({ where: { id, businessId }, include: { ...include, original: { include: { customer: true } } } });
    if (!row) throw notFound('That recovery');
    const [events, decisions, hold] = await Promise.all([
      this.db.auditEvent.findMany({ where: { businessId, openingId: id }, orderBy: { seq: 'desc' }, take: 200 }),
      this.db.candidateDecision.findMany({ where: { businessId, openingId: id }, include: { entry: { include: { customer: true } } }, orderBy: [{ decidedAt: 'asc' }, { id: 'asc' }] }),
      this.db.hold.findFirst({ where: { businessId, openingId: id, status: 'ACTIVE' } }),
    ]);
    const clash = hold ? await this.diary.clash(this.db, { ...row, busyUntil: busyUntil(row), customerId: hold.customerId }, { holdId: hold.id }) : null;
    const replacement = row.replacements[0];
    return {
      ...summary(row),
      originalCustomerName: row.original.customer.name,
      diary: hold ? { clear: !clash, message: clash?.message ?? `${row.staff.name} is free for the whole visit.` } : null,
      replacement: replacement ? { appointmentId: replacement.id, status: replacement.status, paidMinor: replacement.paidMinor } : null,
      timeline: events.map((e) => ({ id: e.id, type: e.type, title: e.title, detail: e.detail, actorName: e.actorName, at: e.at })),
      candidates: decisions.map((d) => ({ id: d.id, customerName: d.entry.customer.name, offered: d.offered, code: d.code, reason: d.reason, decidedAt: d.decidedAt })),
    };
  }
}
