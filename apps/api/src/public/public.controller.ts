import { Body, Controller, Get, Headers, HttpCode, Injectable, Param, Post } from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../auth/auth.guard';
import { Clock } from '../core/clock';
import { Database } from '../core/database';
import { invalid, notFound } from '../core/errors';
import { sha256 } from '../core/tokens';
import type { Business, BusinessType, Opening, Staff } from '../generated/prisma/client';
import { isOver } from '../recovery/matching';
import { RecoveryService } from '../recovery/recovery.service';
import { PublicEntryDto } from '../waitlist/waitlist.dto';
import { WaitlistService } from '../waitlist/waitlist.service';

export class PublicVisit {
  studioName: string;
  type: BusinessType;
  city: string;
  timezone: string;
  currency: string;
 
  /** Only the first name of the person the link belongs to. */
  firstName: string;
  serviceName: string;
  staffName: string;
  startsAt: Date;
  endsAt: Date;
  durationMin: number;
  priceMinor: number;
  now: Date;
  /** false while the demo clock is paused */
  clockRunning: boolean;
}
export class PublicOffer extends PublicVisit {
  state: 'OPEN' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED' | 'WITHDRAWN';
  sentAt: Date;
  expiresAt: Date;
}
export class PublicReceipt extends PublicVisit {
  state: 'PENDING' | 'CONFIRMED' | 'NOT_CONFIRMED' | 'UNAVAILABLE' | 'CANCELLED';
  heldAt: Date;
  /** When staff must answer. */
  expiresAt: Date;
}

@Injectable()
export class PublicQueries {
  constructor(private readonly db: Database, private readonly clock: Clock) {}

  private async visit(row: { business: Business; opening: Opening & { staff: Staff }; customer: { name: string } }): Promise<PublicVisit> {
    const { business, opening } = row;
    const clock = await this.clock.state(business.id);
    return {
      studioName: business.name, type: business.type, city: business.city, timezone: business.timezone, currency: business.currency,
      firstName: row.customer.name.split(' ')[0] ?? '', serviceName: opening.serviceName, staffName: opening.staff.name,
      startsAt: opening.startsAt, endsAt: opening.endsAt, durationMin: opening.durationMin, priceMinor: opening.priceMinor,
      now: clock.now, clockRunning: clock.mode === 'RUNNING',
    };
  }

  /** Reading never changes anything, so a link preview cannot accept or use up an offer. */
  async offer(token: string): Promise<PublicOffer> {
    const offer = await this.db.offer.findUnique({
      where: { tokenHash: sha256(token) }, include: { business: true, customer: true, opening: { include: { staff: true } } },
    });
    if (!offer) throw notFound('This offer');
    const visit = await this.visit(offer);
    const state = offer.status === 'OPEN' && isOver(offer.expiresAt, visit.now) ? 'EXPIRED' : offer.status;
    return { ...visit, state, sentAt: offer.sentAt, expiresAt: offer.expiresAt };
  }

  async receipt(token: string): Promise<PublicReceipt> {
    const hold = await this.db.hold.findUnique({
      where: { receiptHash: sha256(token) }, include: { business: true, customer: true, opening: { include: { staff: true } }, reservation: { include: { appointment: true } } },
    });
    if (!hold) throw notFound('This page');
    const visit = await this.visit(hold);
    const appointment = hold.reservation?.appointment;
    const state = hold.status === 'ACTIVE' ? (isOver(hold.expiresAt, visit.now) ? 'NOT_CONFIRMED' : 'PENDING')
      // A cancelled visit releases its reservation.
      : hold.status === 'CONFIRMED' ? (appointment ? 'CONFIRMED' : 'CANCELLED')
        : hold.status === 'EXPIRED' ? 'NOT_CONFIRMED' : 'UNAVAILABLE';
    // If staff moved the visit, show the current time rather than the original one.
    const current = appointment ? { startsAt: appointment.startsAt, endsAt: appointment.endsAt, serviceName: appointment.serviceName, durationMin: appointment.durationMin, priceMinor: appointment.priceMinor } : {};
    return { ...visit, ...current, state, heldAt: hold.createdAt, expiresAt: hold.expiresAt };
  }
}

/** Tokens travel in a header, never in the URL, so they stay out of access logs and referrers. */
const token = (value: string | undefined) => {
  if (!value || !/^[A-Za-z0-9_-]{43}$/.test(value)) throw notFound('This link');
  return value;
};

@ApiTags('Customer')
@Public()
@Throttle({ default: { limit: 120, ttl: 60_000 } })
@Controller('public')
export class PublicController {
  constructor(private readonly queries: PublicQueries, private readonly recovery: RecoveryService, private readonly waitlist: WaitlistService) {}

  @Get('studios/:slug') studio(@Param('slug') slug: string) { return this.waitlist.publicStudio(slug); }
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('studios/:slug/waitlist') join(@Param('slug') slug: string, @Body() dto: PublicEntryDto) { return this.waitlist.join(slug, dto); }

  @ApiHeader({ name: 'x-offer-token', required: true })
  @Get('offer') offer(@Headers('x-offer-token') value?: string): Promise<PublicOffer> { return this.queries.offer(token(value)); }

  @ApiHeader({ name: 'x-offer-token', required: true })
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'One value per customer tap' })
  @HttpCode(200) @Post('offer/accept')
  accept(@Headers('x-offer-token') value?: string, @Headers('idempotency-key') key?: string) {
    if (!key || key.length < 8 || key.length > 100) throw invalid('Idempotency-Key', 'An idempotency key is required.');
    return this.recovery.accept(token(value), key);
  }
  @ApiHeader({ name: 'x-offer-token', required: true })
  @HttpCode(200) @Post('offer/decline') decline(@Headers('x-offer-token') value?: string) { return this.recovery.decline(token(value)); }
  @ApiHeader({ name: 'x-offer-token', required: true })
  @HttpCode(200) @Post('offer/opt-out') optOut(@Headers('x-offer-token') value?: string) { return this.recovery.optOut(token(value)); }

  @ApiHeader({ name: 'x-receipt-token', required: true })
  @Get('receipt') receipt(@Headers('x-receipt-token') value?: string): Promise<PublicReceipt> { return this.queries.receipt(token(value)); }
}
