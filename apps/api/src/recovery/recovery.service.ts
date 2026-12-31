import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { DiaryService } from '../booking/diary.service';
import { Actor, audit, customerActor, SYSTEM } from '../core/audit';
import { Clock } from '../core/clock';
import { constraintName, Database, Tx } from '../core/database';
import { AppError, conflict, gone, notFound } from '../core/errors';
import { addMinutes, busyUntil, dayLabel, earliest, MINUTE, timeLabel } from '../core/time';
import { LinkTokens, sha256 } from '../core/tokens';
import { DeliveryService } from '../delivery/delivery.service';
import type { Business, Hold, Offer, Opening } from '../generated/prisma/client';
import { Realtime } from '../realtime/realtime.gateway';
import { byQueueOrder, Candidate, evaluate, isOver, quietUntil } from './matching';

const LIVE = ['WAITING', 'OFFERING', 'HELD', 'EXHAUSTED'] as const;
const ORDINALS = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth'];
const firstName = (name: string) => name.split(' ')[0] ?? name;

export const CLOSE_REASONS: Record<string, string> = {
  START_PASSED: 'The start time passed',
  DIARY_CONFLICT: 'The time is no longer free',
  BOOKED_DIRECTLY: 'Staff booked this time directly',
  STAFF_CLOSED: 'Closed by staff',
  REPLACEMENT_CANCELLED: 'The replacement was cancelled',
  REPLACEMENT_MOVED: 'The replacement moved to another time',
};

/**
 * Owns the life of an opening: WAITING -> OFFERING -> HELD -> FILLED, or EXHAUSTED / CLOSED.
 * Every transition is one short transaction that first locks the opening row. Lock order is
 * always opening, then offer/hold, then reservation, which keeps deadlocks out.
 */
@Injectable()
export class RecoveryService {
  private readonly log = new Logger('Recovery');

  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly diary: DiaryService,
    private readonly tokens: LinkTokens,
    private readonly deliveries: DeliveryService,
    private readonly realtime: Realtime,
  ) {}

  /** Runs after commit: hand over messages, then tell open screens to refetch. */
  async announce(businessId: string) {
    await this.deliveries.flush().catch((error: unknown) => this.log.error(error));
    this.realtime.changed(businessId);
  }

  private async lockOpening(tx: Tx, id: string, businessId?: string): Promise<Opening> {
    await tx.$queryRaw`SELECT "id" FROM "Opening" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const opening = await tx.opening.findUnique({ where: { id } });
    if (!opening || (businessId && opening.businessId !== businessId)) throw notFound('That recovery');
    return opening;
  }

  // ---------------------------------------------------------------- cancellation

  async cancelAppointment(businessId: string, id: string, actor: Actor, options: { findReplacement: boolean; reason?: string }) {
    const result = await this.db.tx(async (tx) => {
      const known = await tx.appointment.findFirst({ where: { id, businessId }, select: { openingId: true } });
      if (!known) throw notFound('That booking');
      if (known.openingId) await this.lockOpening(tx, known.openingId);
      await tx.$queryRaw`SELECT "id" FROM "Appointment" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const appointment = await tx.appointment.findUniqueOrThrow({ where: { id }, include: { staff: true, customer: true, originalOpening: true } });
      if (appointment.status === 'CANCELLED') {
        return { openingId: appointment.originalOpening?.id ?? null, repeated: true, notice: null };
      }
      if (appointment.status !== 'BOOKED') throw conflict('OUTCOME_RECORDED', 'This visit already has an outcome and cannot be cancelled.');
      const business = await tx.business.findUniqueOrThrow({ where: { id: businessId } });
      const now = await this.clock.now(businessId, tx);
      if (appointment.startsAt <= now) {
        throw conflict('ALREADY_STARTED', 'This visit has already started. Record it as attended or as a no-show.');
      }

      await tx.appointment.update({ where: { id }, data: { status: 'CANCELLED', cancelledAt: now, cancelReason: options.reason, version: { increment: 1 } } });
      await tx.reservation.deleteMany({ where: { appointmentId: id } });

      // A cancelled replacement keeps the first opening as its root, so reports count this slot once.
      let rootOpeningId: string | null = null;
      if (appointment.openingId) {
        const filled = await tx.opening.update({
          where: { id: appointment.openingId }, data: { status: 'CLOSED', closeReason: 'REPLACEMENT_CANCELLED', closedAt: now },
        });
        rootOpeningId = filled.rootOpeningId;
        await audit(tx, actor, {
          businessId, openingId: filled.id, appointmentId: id, type: 'replacement.cancelled', title: 'Replacement cancelled',
          detail: appointment.customer.name, at: now,
        });
      }

      const minutesLeft = (appointment.startsAt.getTime() - now.getTime()) / MINUTE;
      const tooLate = minutesLeft < business.minNoticeMinutes;
      const search = options.findReplacement && !tooLate;
      const openingId = search ? randomUUID() : null;
      if (openingId) {
        await tx.opening.create({
          data: {
            id: openingId, businessId, originalAppointmentId: id, rootOpeningId: rootOpeningId ?? openingId,
            staffId: appointment.staffId, serviceId: appointment.serviceId, startsAt: appointment.startsAt, endsAt: appointment.endsAt,
            serviceName: appointment.serviceName, durationMin: appointment.durationMin, bufferMin: appointment.bufferMin, priceMinor: appointment.priceMinor,
            status: 'OFFERING', createdById: actor.userId, createdAt: now,
          },
        });
      }
      await audit(tx, actor, {
        businessId, openingId, appointmentId: id, type: 'appointment.cancelled', title: 'Appointment cancelled',
        detail: `${appointment.staff.name} · ${timeLabel(appointment.startsAt, business.timezone)}`, at: now,
      });
      if (openingId) await this.advance(tx, await this.lockOpening(tx, openingId), now);
      return {
        openingId, repeated: false,
        notice: options.findReplacement && tooLate
          ? `The visit starts in less than ${business.minNoticeMinutes} minutes, so no replacement search was started.` : null,
      };
    });
    if (!result.repeated) await this.announce(businessId);
    return result;
  }

  // ---------------------------------------------------------------- the queue

  /** Sends the next offer, waits for quiet hours to end, or hands control back. The opening must be locked. */
  private async advance(tx: Tx, opening: Opening, now: Date) {
    const business = await tx.business.findUniqueOrThrow({ where: { id: opening.businessId } });
    if (isOver(opening.startsAt, now)) return this.shut(tx, opening, 'START_PASSED', SYSTEM, now);
    const clash = await this.diary.clash(tx, { ...opening, busyUntil: busyUntil(opening) });
    if (clash) return this.shut(tx, opening, 'DIARY_CONFLICT', SYSTEM, now, clash.message);

    const resumeAt = quietUntil(now, business);
    if (resumeAt && addMinutes(resumeAt, business.minNoticeMinutes) <= opening.startsAt) {
      await tx.opening.update({ where: { id: opening.id }, data: { status: 'WAITING', resumeAt } });
      await audit(tx, SYSTEM, {
        businessId: opening.businessId, openingId: opening.id, type: 'quiet.wait', title: 'Waiting for quiet hours to end',
        detail: `Offers resume at ${timeLabel(resumeAt, business.timezone)}`, at: now,
      });
      return;
    }

    if (!resumeAt && (await this.offerNext(tx, opening, business, now))) return;
    await tx.opening.update({ where: { id: opening.id }, data: { status: 'EXHAUSTED', resumeAt: null } });
    await audit(tx, SYSTEM, {
      businessId: opening.businessId, openingId: opening.id, type: 'opening.exhausted', title: 'No one else to ask',
      detail: resumeAt ? 'Quiet hours last until the visit is too close' : 'The waitlist has no other match. Staff can search again or book directly.', at: now,
    });
  }

  private async offerNext(tx: Tx, opening: Opening, business: Business, now: Date): Promise<boolean> {
    const staff = await tx.staff.findUniqueOrThrow({ where: { id: opening.staffId } });
    const rows = await tx.waitlistEntry.findMany({
      where: { businessId: opening.businessId, status: 'ACTIVE' }, include: { customer: true, service: true, staff: true },
      orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }],
    });
    // Anyone already asked about this slot, including before a replacement was cancelled.
    const earlier = await tx.offer.findMany({ where: { opening: { rootOpeningId: opening.rootOpeningId } }, select: { customerId: true } });
    const customerIds = rows.map((r) => r.customerId);
    const busy = await tx.reservation.findMany({
      where: { businessId: opening.businessId, customerId: { in: customerIds }, startsAt: { lt: opening.endsAt }, endsAt: { gt: opening.startsAt } },
      select: { customerId: true },
    });
    const open = await tx.offer.findMany({ where: { businessId: opening.businessId, status: 'OPEN', customerId: { in: customerIds } }, select: { customerId: true } });
    const asked = new Set(earlier.map((o) => o.customerId));
    const situation = {
      now, busyCustomers: new Set(busy.map((b) => b.customerId)), customersWithOpenOffer: new Set(open.map((o) => o.customerId)),
    };
    const slot = { ...opening, staffName: staff.name };

    for (const row of rows.sort(byQueueOrder)) {
      if (asked.has(row.customerId)) continue;
      const person: Candidate = {
        ...row, serviceName: row.service.name, staffName: row.staff?.name ?? null, optedOut: row.customer.optedOutAt !== null,
      };
      const verdict = evaluate(slot, business, person, situation);
      if (!verdict.eligible) {
        const { count } = await tx.candidateDecision.createMany({
          data: [{ businessId: opening.businessId, openingId: opening.id, entryId: row.id, offered: false, code: verdict.code, reason: verdict.reason, decidedAt: now }], skipDuplicates: true,
        });
        if (count) {
          await audit(tx, SYSTEM, {
            businessId: opening.businessId, openingId: opening.id, type: 'candidate.skipped',
            title: `${firstName(row.customer.name)} skipped`, detail: verdict.reason, at: now,
          });
        }
        continue;
      }
      // Staff may be pausing this entry right now: lock it and look again.
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "WaitlistEntry" WHERE "id" = ${row.id}::uuid AND "status" = 'ACTIVE' FOR UPDATE`;
      if (!locked.length) continue;

      await this.sendOffer(tx, opening, business, staff.name, row, now);
      return true;
    }
    return false;
  }

  private async sendOffer(
    tx: Tx, opening: Opening, business: Business, staffName: string,
    entry: { id: string; customerId: string; customer: { name: string } }, now: Date,
  ) {
    const expiresAt = earliest(addMinutes(now, business.offerMinutes), opening.startsAt);
    const deliveryId = randomUUID();
    const offer = await tx.offer.create({
      data: {
        businessId: opening.businessId, openingId: opening.id, entryId: entry.id, customerId: entry.customerId,
        tokenHash: sha256(this.tokens.offer(deliveryId, expiresAt)), sentAt: now, expiresAt,
      },
    });
    await tx.opening.update({ where: { id: opening.id }, data: { status: 'OFFERING', resumeAt: null } });
    await tx.candidateDecision.create({
      data: { businessId: opening.businessId, openingId: opening.id, entryId: entry.id, offered: true, code: 'OFFERED', reason: 'First eligible person in the queue', decidedAt: now },
    });
    const zone = business.timezone;
    const name = firstName(entry.customer.name);
    await this.deliveries.queue(tx, {
      id: deliveryId, businessId: opening.businessId, customerId: entry.customerId, openingId: opening.id, offerId: offer.id, kind: 'OFFER',
      subject: `A time opened up at ${business.name}`,
      body: `Hi ${name}, ${opening.serviceName} with ${staffName} on ${dayLabel(opening.startsAt, zone)} at ${timeLabel(opening.startsAt, zone)}. Please reply by ${timeLabel(expiresAt, zone)}.`,
      dedupeKey: `offer:${offer.id}`, createdAt: now,
    });
    await audit(tx, SYSTEM, {
      businessId: opening.businessId, openingId: opening.id, type: 'offer.sent', title: `Offer made to ${name}`,
      detail: `Reply by ${timeLabel(expiresAt, zone)}`, at: now,
    });
  }

  /** Ends the opening and everything still attached to it. The opening must be locked. */
  private async shut(tx: Tx, opening: Opening, reason: string, actor: Actor, now: Date, detail?: string) {
    await this.withdrawOffer(tx, opening, now);
    await this.releaseHold(tx, opening, reason === 'DIARY_CONFLICT' ? 'CONFLICT' : 'RELEASED', now);
    await tx.opening.update({ where: { id: opening.id }, data: { status: 'CLOSED', closeReason: reason, closedAt: now, resumeAt: null } });
    await audit(tx, actor, {
      businessId: opening.businessId, openingId: opening.id, type: reason === 'DIARY_CONFLICT' ? 'opening.conflict' : 'opening.closed',
      title: reason === 'DIARY_CONFLICT' ? 'Diary conflict' : 'Opening closed', detail: detail ?? CLOSE_REASONS[reason], at: now,
    });
  }

  private async withdrawOffer(tx: Tx, opening: Opening, now: Date) {
    const offer = await tx.offer.findFirst({ where: { openingId: opening.id, status: 'OPEN' } });
    if (!offer) return;
    await tx.offer.update({ where: { id: offer.id }, data: { status: 'WITHDRAWN', respondedAt: now } });
    await this.tell(tx, opening, offer.customerId, 'OFFER_WITHDRAWN', `offer-withdrawn:${offer.id}`, 'That time is no longer available',
      'This offer was withdrawn. You keep your place on the waitlist.', now);
  }

  private async releaseHold(tx: Tx, opening: Opening, status: 'CONFLICT' | 'RELEASED' | 'EXPIRED', now: Date) {
    const hold = await tx.hold.findFirst({ where: { openingId: opening.id, status: 'ACTIVE' }, include: { customer: true } });
    if (!hold) return null;
    await tx.hold.update({ where: { id: hold.id }, data: { status, resolvedAt: now } });
    await tx.reservation.deleteMany({ where: { holdId: hold.id } });
    if (status === 'EXPIRED') {
      await this.tell(tx, opening, hold.customerId, 'HOLD_EXPIRED', `hold-expired:${hold.id}`, 'We could not confirm that time',
        'Nobody confirmed the time, so the hold ended. You keep your place on the waitlist.', now);
    } else {
      await this.tell(tx, opening, hold.customerId, 'CONFLICT', `hold-conflict:${hold.id}`, 'That time is no longer available',
        'There was a clash in the diary. We are sorry. You keep your place on the waitlist.', now);
    }
    return hold;
  }

  private async tell(tx: Tx, opening: Opening, customerId: string, kind: 'HOLD_PLACED' | 'HOLD_EXPIRED' | 'OFFER_WITHDRAWN' | 'CONFIRMED' | 'CONFLICT',
    dedupeKey: string, subject: string, body: string, createdAt: Date) {
    await this.deliveries.queue(tx, { businessId: opening.businessId, openingId: opening.id, customerId, kind, dedupeKey, subject, body, createdAt });
  }

  // ---------------------------------------------------------------- customer answers

  /** Locks the opening, then returns the offer this token belongs to. */
  private async lockOffer(tx: Tx, token: string) {
    const found = await tx.offer.findUnique({ where: { tokenHash: sha256(token) }, select: { id: true, openingId: true } });
    if (!found) throw notFound('This offer');
    const opening = await this.lockOpening(tx, found.openingId);
    const offer = await tx.offer.findUniqueOrThrow({ where: { id: found.id }, include: { customer: true, entry: true, hold: true } });
    return { opening, offer, now: await this.clock.now(opening.businessId, tx) };
  }

  private assertOpen(offer: Offer, now: Date) {
    if (offer.status === 'ACCEPTED') throw conflict('OFFER_USED', 'This offer has already been accepted.');
    if (offer.status === 'DECLINED') throw gone('OFFER_DECLINED', 'You declined this offer.');
    if (offer.status === 'WITHDRAWN') throw gone('OFFER_WITHDRAWN', 'This offer was withdrawn.');
    // Trust the deadline, not the scheduler: the job may not have run yet.
    if (offer.status === 'EXPIRED' || isOver(offer.expiresAt, now)) throw gone('OFFER_EXPIRED', 'This offer has expired.');
  }

  /**
   * Turns one offer into one hold. `key` identifies the customer's tap: the same key gets the
   * same receipt again, any other attempt on a used offer is refused.
   */
  async accept(token: string, key: string) {
    // Cheap refusal without a lock, so a crowd does not queue up behind the winner.
    const seen = await this.db.offer.findUnique({ where: { tokenHash: sha256(token) }, include: { hold: true } });
    if (!seen) throw notFound('This offer');
    if (seen.status === 'ACCEPTED') return this.replay(seen, key);

    try {
      const { hold, repeated } = await this.db.tx(async (tx) => {
        const { opening, offer, now } = await this.lockOffer(tx, token);
        if (offer.status === 'ACCEPTED' && offer.acceptKey === key && offer.hold) return { hold: offer.hold, repeated: true };
        this.assertOpen(offer, now);
        if (opening.status !== 'OFFERING') throw gone('OFFER_WITHDRAWN', 'This time is no longer available.');
        if (offer.entry.status !== 'ACTIVE' || offer.customer.optedOutAt) throw gone('OFFER_WITHDRAWN', 'You are no longer on this waitlist.');
        await this.diary.assertFree(tx, { ...opening, busyUntil: busyUntil(opening), customerId: offer.customerId });

        const business = await tx.business.findUniqueOrThrow({ where: { id: opening.businessId } });
        const holdId = randomUUID();
        const expiresAt = earliest(addMinutes(now, business.holdMinutes), opening.startsAt);
        await tx.offer.update({ where: { id: offer.id }, data: { status: 'ACCEPTED', respondedAt: now, acceptKey: key } });
        const created = await tx.hold.create({
          data: {
            id: holdId, businessId: opening.businessId, openingId: opening.id, offerId: offer.id, customerId: offer.customerId,
            receiptHash: sha256(this.tokens.receipt(holdId)), createdAt: now, expiresAt,
          },
        });
        await tx.reservation.create({
          data: {
            businessId: opening.businessId, staffId: opening.staffId, customerId: offer.customerId, kind: 'HOLD', holdId,
            startsAt: opening.startsAt, endsAt: opening.endsAt, busyUntil: busyUntil(opening),
          },
        });
        await tx.opening.update({ where: { id: opening.id }, data: { status: 'HELD' } });
        const name = firstName(offer.customer.name);
        await audit(tx, customerActor(offer.customer.name), {
          businessId: opening.businessId, openingId: opening.id, type: 'hold.placed', title: `${name} accepted`,
          detail: `Held until ${timeLabel(expiresAt, business.timezone)}. Waiting for staff to confirm.`, at: now,
        });
        await this.tell(tx, opening, offer.customerId, 'HOLD_PLACED', `hold-placed:${holdId}`, 'We are holding your time',
          `${business.name} is checking its diary and will confirm by ${timeLabel(expiresAt, business.timezone)}.`, now);
        return { hold: created, repeated: false };
      });
      if (!repeated) await this.announce(hold.businessId);
      return { receipt: this.tokens.receipt(hold.id) };
    } catch (error) {
      await this.handleLostSlot(error, seen);
      throw error;
    }
  }

  private replay(offer: Offer & { hold: Hold | null }, key: string) {
    if (offer.acceptKey !== key || !offer.hold) throw conflict('OFFER_USED', 'This offer has already been accepted.');
    return { receipt: this.tokens.receipt(offer.hold.id) };
  }

  /** The time or the customer turned out to be busy: stop offering what does not exist. */
  private async handleLostSlot(error: unknown, offer: Offer) {
    const guard = constraintName(error);
    const code = error instanceof AppError ? error.code : undefined;
    const slotGone = guard === 'reservation_no_staff_overlap' || code === 'SLOT_TAKEN' || code === 'DIARY_CONFLICT';
    const customerBusy = guard === 'reservation_no_customer_overlap' || code === 'CUSTOMER_BUSY';
    if (!slotGone && !customerBusy) return;
    await this.db.tx(async (tx) => {
      const opening = await this.lockOpening(tx, offer.openingId);
      const current = await tx.offer.findUniqueOrThrow({ where: { id: offer.id } });
      if (opening.status !== 'OFFERING' || current.status !== 'OPEN') return;
      const now = await this.clock.now(opening.businessId, tx);
      if (slotGone) return this.shut(tx, opening, 'DIARY_CONFLICT', SYSTEM, now);
      await this.withdrawOffer(tx, opening, now);
      await this.advance(tx, opening, now);
    });
    await this.announce(offer.businessId);
  }

  async decline(token: string) {
    const businessId = await this.db.tx(async (tx) => {
      const { opening, offer, now } = await this.lockOffer(tx, token);
      if (offer.status === 'DECLINED') return null;
      this.assertOpen(offer, now);
      await tx.offer.update({ where: { id: offer.id }, data: { status: 'DECLINED', respondedAt: now } });
      await audit(tx, customerActor(offer.customer.name), {
        businessId: opening.businessId, openingId: opening.id, type: 'offer.declined', title: `${firstName(offer.customer.name)} declined`,
        detail: 'Stays on the waitlist', at: now,
      });
      await this.advance(tx, opening, now);
      return opening.businessId;
    });
    if (businessId) await this.announce(businessId);
    return { ok: true };
  }

  async optOut(token: string) {
    const businessId = await this.db.tx(async (tx) => {
      const { opening, offer, now } = await this.lockOffer(tx, token);
      if (offer.status === 'DECLINED' && offer.customer.optedOutAt) return null;
      this.assertOpen(offer, now);
      await tx.offer.update({ where: { id: offer.id }, data: { status: 'DECLINED', respondedAt: now } });
      await tx.customer.update({ where: { id: offer.customerId }, data: { optedOutAt: now } });
      await tx.waitlistEntry.updateMany({
        where: { businessId: opening.businessId, customerId: offer.customerId, status: { in: ['ACTIVE', 'PAUSED'] } }, data: { status: 'LEFT', closedAt: now },
      });
      await audit(tx, customerActor(offer.customer.name), {
        businessId: opening.businessId, openingId: opening.id, type: 'customer.left', title: `${firstName(offer.customer.name)} left the waitlist`,
        detail: 'Opted out of further offers', at: now,
      });
      await this.advance(tx, opening, now);
      return opening.businessId;
    });
    if (businessId) await this.announce(businessId);
    return { ok: true };
  }

  // ---------------------------------------------------------------- staff decisions

  async confirm(businessId: string, id: string, actor: Actor) {
    const { appointmentId, repeated } = await this.db.tx(async (tx) => {
      const opening = await this.lockOpening(tx, id, businessId);
      if (opening.status === 'FILLED') {
        const existing = await tx.appointment.findFirstOrThrow({ where: { openingId: id, status: { not: 'CANCELLED' } } });
        return { appointmentId: existing.id, repeated: true };
      }
      const hold = await tx.hold.findFirst({ where: { openingId: id, status: 'ACTIVE' }, include: { customer: true, offer: true } });
      const now = await this.clock.now(businessId, tx);
      if (opening.status !== 'HELD' || !hold) throw conflict('NO_HOLD', 'There is no held time to confirm.');
      if (isOver(hold.expiresAt, now)) throw gone('HOLD_EXPIRED', 'The hold ended before it was confirmed.');
      await this.diary.assertFree(tx, { ...opening, busyUntil: busyUntil(opening), customerId: hold.customerId }, { holdId: hold.id });

      const appointment = await tx.appointment.create({
        data: {
          businessId, staffId: opening.staffId, serviceId: opening.serviceId, customerId: hold.customerId, startsAt: opening.startsAt,
          endsAt: opening.endsAt, serviceName: opening.serviceName, durationMin: opening.durationMin, bufferMin: opening.bufferMin, priceMinor: opening.priceMinor,
          source: 'RECOVERY', openingId: id,
        },
      });
      // The same row changes owner, so the time is never free in between.
      await tx.reservation.update({ where: { holdId: hold.id }, data: { kind: 'APPOINTMENT', appointmentId: appointment.id } });
      await tx.hold.update({ where: { id: hold.id }, data: { status: 'CONFIRMED', resolvedAt: now } });
      await tx.opening.update({ where: { id }, data: { status: 'FILLED', closedAt: now } });
      await tx.waitlistEntry.update({ where: { id: hold.offer.entryId }, data: { status: 'BOOKED', closedAt: now } });
      const { timezone } = await tx.business.findUniqueOrThrow({ where: { id: businessId } });
      await audit(tx, actor, {
        businessId, openingId: id, appointmentId: appointment.id, type: 'booking.confirmed', title: 'Booking confirmed',
        detail: `${hold.customer.name} · ${timeLabel(opening.startsAt, timezone)}`, at: now,
      });
      await this.tell(tx, opening, hold.customerId, 'CONFIRMED', `confirmed:${hold.id}`, 'Your visit is confirmed',
        `${opening.serviceName} on ${dayLabel(opening.startsAt, timezone)} at ${timeLabel(opening.startsAt, timezone)}. See you then.`, now);
      return { appointmentId: appointment.id, repeated: false };
    });
    if (!repeated) await this.announce(businessId);
    return { appointmentId };
  }

  /** Staff found the time taken. The offer stops; the busy time is recorded so nothing offers it again. */
  async reportConflict(businessId: string, id: string, actor: Actor, reason?: string) {
    await this.db.tx(async (tx) => {
      const opening = await this.lockOpening(tx, id, businessId);
      if (opening.status === 'CLOSED' && opening.closeReason === 'DIARY_CONFLICT') return;
      if (!LIVE.some((s) => s === opening.status)) throw conflict('NOT_LIVE', 'This recovery has already ended.');
      const now = await this.clock.now(businessId, tx);
      const known = await tx.diaryBlock.findFirst({
        where: { businessId, staffId: opening.staffId, startsAt: { lt: opening.endsAt }, endsAt: { gt: opening.startsAt } },
      });
      await this.shut(tx, opening, 'DIARY_CONFLICT', actor, now, reason || known?.label || 'The time was already taken');
      if (!known) {
        await tx.diaryBlock.create({
          data: { businessId, staffId: opening.staffId, startsAt: opening.startsAt, endsAt: opening.endsAt, label: reason || 'Taken in the diary' },
        });
      }
    });
    await this.announce(businessId);
  }

  async searchAgain(businessId: string, id: string, actor: Actor) {
    await this.db.tx(async (tx) => {
      const opening = await this.lockOpening(tx, id, businessId);
      if (opening.status !== 'EXHAUSTED') throw conflict('NOT_EXHAUSTED', 'This opening is not waiting for a new search.');
      const now = await this.clock.now(businessId, tx);
      await audit(tx, actor, { businessId, openingId: id, type: 'opening.search', title: 'Searched the waitlist again', at: now });
      await this.advance(tx, opening, now);
    });
    await this.announce(businessId);
  }

  async close(businessId: string, id: string, actor: Actor) {
    await this.db.tx(async (tx) => {
      const opening = await this.lockOpening(tx, id, businessId);
      if (opening.status === 'CLOSED') return;
      if (!LIVE.some((s) => s === opening.status)) throw conflict('NOT_LIVE', 'This recovery has already ended.');
      await this.shut(tx, opening, 'STAFF_CLOSED', actor, await this.clock.now(businessId, tx));
    });
    await this.announce(businessId);
  }

  // ---------------------------------------------------------------- used by bookings and the waitlist

  /** Called before a manual booking takes a slot that is being recovered. */
  async yieldSlot(tx: Tx, slot: { businessId: string; staffId: string; startsAt: Date; busyUntil: Date }, actor: Actor, now: Date, withdraw: boolean) {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "Opening"
      WHERE "businessId" = ${slot.businessId}::uuid AND "staffId" = ${slot.staffId}::uuid
        AND "status" IN ('WAITING', 'OFFERING', 'HELD', 'EXHAUSTED')
        AND "startsAt" < ${slot.busyUntil} AND "endsAt" + make_interval(mins => "bufferMin") > ${slot.startsAt}
      ORDER BY "id" FOR UPDATE`;
    for (const { id } of rows) {
      const opening = await tx.opening.findUniqueOrThrow({ where: { id } });
      if (opening.status === 'HELD') throw conflict('SLOT_HELD', 'A customer accepted this time and is waiting for you to confirm it.');
      if (opening.status === 'OFFERING' && !withdraw) {
        throw conflict('OPENING_ACTIVE', 'This time is on offer to someone on the waitlist. Booking it will withdraw that offer.');
      }
      if (LIVE.some((s) => s === opening.status)) await this.shut(tx, opening, 'BOOKED_DIRECTLY', actor, now);
    }
  }

  /** The person paused or left: take back their open offer and ask the next one. */
  async withdrawFor(businessId: string, customerId: string, actor: Actor) {
    const offer = await this.db.offer.findFirst({ where: { businessId, customerId, status: 'OPEN' }, include: { customer: true } });
    if (!offer) return;
    await this.db.tx(async (tx) => {
      const opening = await this.lockOpening(tx, offer.openingId);
      const current = await tx.offer.findUniqueOrThrow({ where: { id: offer.id } });
      if (current.status !== 'OPEN') return;
      const now = await this.clock.now(businessId, tx);
      await this.withdrawOffer(tx, opening, now);
      await audit(tx, actor, {
        businessId, openingId: opening.id, type: 'offer.withdrawn', title: `Offer to ${firstName(offer.customer.name)} withdrawn`,
        detail: 'Their waitlist place changed', at: now,
      });
      await this.advance(tx, opening, now);
    });
  }

  // ---------------------------------------------------------------- due work

  /**
   * Handles deadlines that have passed. Safe to run at any time, any number of times and in
   * parallel: each item is re-read under the opening lock before it changes.
   */
  async processDue(onlyBusinessId?: string): Promise<number> {
    const scope = onlyBusinessId ? { businessId: onlyBusinessId } : {};
    const [offers, holds, waiting, live] = await Promise.all([
      this.db.offer.findMany({ where: { ...scope, status: 'OPEN' }, select: { openingId: true, businessId: true, expiresAt: true } }),
      this.db.hold.findMany({ where: { ...scope, status: 'ACTIVE' }, select: { openingId: true, businessId: true, expiresAt: true } }),
      this.db.opening.findMany({ where: { ...scope, status: 'WAITING', resumeAt: { not: null } }, select: { id: true, businessId: true, resumeAt: true } }),
      this.db.opening.findMany({ where: { ...scope, status: 'EXHAUSTED' }, select: { id: true, businessId: true, startsAt: true } }),
    ]);
    const pending = [
      ...offers.map((o) => ({ openingId: o.openingId, businessId: o.businessId, due: o.expiresAt })),
      ...holds.map((h) => ({ openingId: h.openingId, businessId: h.businessId, due: h.expiresAt })),
      ...waiting.map((w) => ({ openingId: w.id, businessId: w.businessId, due: w.resumeAt! })),
      ...live.map((l) => ({ openingId: l.id, businessId: l.businessId, due: l.startsAt })),
    ].sort((a, b) => a.due.getTime() - b.due.getTime());

    const times = new Map<string, Date>();
    const touched = new Set<string>();
    let handled = 0;
    for (const item of pending) {
      let now = times.get(item.businessId);
      if (!now) times.set(item.businessId, (now = await this.clock.now(item.businessId)));
      if (!isOver(item.due, now)) continue;
      try {
        if (await this.settleDue(item.openingId)) { handled++; touched.add(item.businessId); }
      } catch (error) {
        // One bad record must not stop the others. It stays due and is tried again.
        this.log.error(`Opening ${item.openingId}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    for (const businessId of touched) await this.announce(businessId);
    return handled;
  }

  private async settleDue(openingId: string): Promise<boolean> {
    return this.db.tx(async (tx) => {
      const opening = await this.lockOpening(tx, openingId);
      const now = await this.clock.now(opening.businessId, tx);
      if (opening.status === 'OFFERING') {
        const offer = await tx.offer.findFirst({ where: { openingId, status: 'OPEN' }, include: { customer: true } });
        if (!offer || !isOver(offer.expiresAt, now)) return false;
        const position = await tx.offer.count({ where: { openingId, sentAt: { lte: offer.sentAt } } });
        await tx.offer.update({ where: { id: offer.id }, data: { status: 'EXPIRED', respondedAt: now } });
        await audit(tx, SYSTEM, {
          businessId: opening.businessId, openingId, type: 'offer.expired', title: `${ORDINALS[position - 1] ?? 'Latest'} offer expired`,
          detail: `${firstName(offer.customer.name)} did not reply`, at: now,
        });
        await this.advance(tx, opening, now);
        return true;
      }
      if (opening.status === 'HELD') {
        const hold = await tx.hold.findFirst({ where: { openingId, status: 'ACTIVE' }, include: { customer: true } });
        if (!hold || !isOver(hold.expiresAt, now)) return false;
        await this.releaseHold(tx, opening, 'EXPIRED', now);
        await audit(tx, SYSTEM, {
          businessId: opening.businessId, openingId, type: 'hold.expired', title: 'Hold expired',
          detail: `${firstName(hold.customer.name)} was not confirmed in time`, at: now,
        });
        await this.advance(tx, opening, now);
        return true;
      }
      if (opening.status === 'WAITING' && opening.resumeAt && isOver(opening.resumeAt, now)) {
        await this.advance(tx, opening, now);
        return true;
      }
      if (opening.status === 'EXHAUSTED' && isOver(opening.startsAt, now)) {
        await this.shut(tx, opening, 'START_PASSED', SYSTEM, now);
        return true;
      }
      return false;
    });
  }

  /** The next instant something becomes due, so the demo clock can step through events in order. */
  async nextDue(businessId: string): Promise<Date | null> {
    const [offer, hold, opening, exhausted] = await Promise.all([
      this.db.offer.findFirst({ where: { businessId, status: 'OPEN' }, orderBy: { expiresAt: 'asc' } }),
      this.db.hold.findFirst({ where: { businessId, status: 'ACTIVE' }, orderBy: { expiresAt: 'asc' } }),
      this.db.opening.findFirst({ where: { businessId, status: 'WAITING', resumeAt: { not: null } }, orderBy: { resumeAt: 'asc' } }),
      this.db.opening.findFirst({ where: { businessId, status: 'EXHAUSTED' }, orderBy: { startsAt: 'asc' } }),
    ]);
    const times = [offer?.expiresAt, hold?.expiresAt, opening?.resumeAt, exhausted?.startsAt].filter((d): d is Date => d instanceof Date);
    return times.length ? new Date(Math.min(...times.map((d) => d.getTime()))) : null;
  }
}
