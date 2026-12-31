import { Body, Controller, Get, HttpCode, Injectable, Module, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Equals, IsIn, IsInt, IsUUID, Max, Min, ValidateIf } from 'class-validator';
import { type Caller, DemoOnly, Me, OwnerOnly } from '../auth/auth.guard';
import { Clock } from '../core/clock';
import { AppConfig } from '../core/config';
import { Database } from '../core/database';
import { conflict, notFound } from '../core/errors';
import { addMinutes } from '../core/time';
import { LinkTokens } from '../core/tokens';
import { isOver } from '../recovery/matching';
import { OperationsModule } from '../recovery/operations.module';
import { RecoveryService } from '../recovery/recovery.service';
import { resetDemo } from './seed';

class ClockDto {
  @IsIn(['ADVANCE', 'PAUSE', 'RUN', 'VISIT_END']) action: 'ADVANCE' | 'PAUSE' | 'RUN' | 'VISIT_END';
  /** For ADVANCE */
  @ValidateIf((o: ClockDto) => o.action === 'ADVANCE') @IsInt() @Min(1) @Max(1440) minutes?: number;
}
class ResetDto {
  @Equals('RESET', { message: 'Confirm the reset.' }) confirm: string;
}
class ClashDto {
  @IsUUID() recoveryId: string;
}

@Injectable()
export class DemoService {
  constructor(
    private readonly db: Database, private readonly clock: Clock, private readonly recovery: RecoveryService,
    private readonly tokens: LinkTokens, private readonly config: AppConfig,
  ) {}

  /** Where "jump to visit end" goes: the recovered visit if one is booked, otherwise the next visit. */
  private async nextVisitEnd(businessId: string, now: Date) {
    const where = { businessId, status: 'BOOKED' as const, endsAt: { gt: now } };
    const next = (await this.db.appointment.findFirst({ where: { ...where, source: 'RECOVERY' }, orderBy: { endsAt: 'asc' } }))
      ?? (await this.db.appointment.findFirst({ where, orderBy: { endsAt: 'asc' } }));
    return next?.endsAt ?? null;
  }

  async clockState(businessId: string) {
    const { now, mode } = await this.clock.state(businessId);
    return { now, mode, visitEnd: await this.nextVisitEnd(businessId, now) };
  }

  async setClock(businessId: string, dto: ClockDto) {
    const { now, mode } = await this.clock.state(businessId);
    if (dto.action === 'PAUSE' || dto.action === 'RUN') await this.clock.set(businessId, now, dto.action === 'RUN' ? 'RUNNING' : 'PAUSED');
    else {
      const target = dto.action === 'VISIT_END' ? await this.nextVisitEnd(businessId, now) : addMinutes(now, dto.minutes ?? 0);
      if (!target) throw conflict('NO_VISIT', 'There is no upcoming visit to jump to.');
      // Stop at every deadline on the way, so events happen in order and at their real times.
      for (let step = 0; step < 500; step++) {
        const due = await this.recovery.nextDue(businessId);
        if (!due || due > target) break;
        await this.clock.set(businessId, due > now ? due : now, 'PAUSED');
        if (!(await this.recovery.processDue(businessId))) break;
      }
      await this.clock.set(businessId, target, mode);
    }
    await this.recovery.processDue(businessId);
    await this.recovery.announce(businessId);
    return this.clockState(businessId);
  }

  async inbox(businessId: string) {
    const now = await this.clock.now(businessId);
    const rows = await this.db.delivery.findMany({ where: { businessId }, include: { customer: true, offer: true }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 100 });
    const messages = rows.map((m) => {
      const state = !m.offer ? null : m.offer.status === 'OPEN' && isOver(m.offer.expiresAt, now) ? 'EXPIRED' : m.offer.status;
      return {
        id: m.id, kind: m.kind, customerName: m.customer.name, subject: m.subject, body: m.body, createdAt: m.createdAt, status: m.status, attempts: m.attempts,
        recoveryId: m.openingId, offerState: state, expiresAt: m.offer?.expiresAt ?? null, actionable: state === 'OPEN' && m.status === 'CAPTURED',
      };
    });
    return { now, actionable: messages.filter((m) => m.actionable).length, messages };
  }

  /** Derives the link again from stored facts. It never creates a token or moves an expiry. */
  async link(businessId: string, id: string) {
    const message = await this.db.delivery.findFirst({ where: { id, businessId }, include: { offer: true } });
    if (!message) throw notFound('That message');
    const base = `http://localhost:${this.config.webPort}`;
    if (message.offer) return { url: `${base}/offer#${this.tokens.offer(message.id, message.offer.expiresAt)}` };
    const hold = message.openingId
      ? await this.db.hold.findFirst({ where: { openingId: message.openingId, customerId: message.customerId }, orderBy: { createdAt: 'desc' } }) : null;
    if (!hold) throw conflict('NO_LINK', 'This message has no page to open.');
    return { url: `${base}/receipt#${this.tokens.receipt(hold.id)}` };
  }

  /** Marks a held time as busy, to show a refused confirmation. */
  async clash(businessId: string, recoveryId: string) {
    const opening = await this.db.opening.findFirst({ where: { id: recoveryId, businessId, status: 'HELD' } });
    if (!opening) throw conflict('NO_HOLD', 'Accept an offer first, then add the clash while the time is held.');
    const { staffId, startsAt, endsAt } = opening;
    if (!(await this.db.diaryBlock.count({ where: { businessId, staffId, startsAt, endsAt } }))) {
      await this.db.diaryBlock.create({ data: { businessId, staffId, startsAt, endsAt, label: 'Other work written in the paper diary' } });
    }
    await this.recovery.announce(businessId);
    return { ok: true };
  }

  async reset(businessId: string) {
    await resetDemo(this.db, businessId);
    await this.recovery.announce(businessId);
    return this.clockState(businessId);
  }
}

@ApiTags('Practice tools')
@DemoOnly()
@Controller('demo')
export class DemoController {
  constructor(private readonly demo: DemoService) {}
  @Get('clock') clock(@Me() me: Caller) { return this.demo.clockState(me.businessId); }
  @HttpCode(200) @Post('clock') setClock(@Me() me: Caller, @Body() dto: ClockDto) { return this.demo.setClock(me.businessId, dto); }
  @Get('inbox') inbox(@Me() me: Caller) { return this.demo.inbox(me.businessId); }
  @HttpCode(200) @Post('inbox/:id/link') link(@Me() me: Caller, @Param('id', ParseUUIDPipe) id: string) { return this.demo.link(me.businessId, id); }
  @HttpCode(200) @Post('clash') clash(@Me() me: Caller, @Body() dto: ClashDto) { return this.demo.clash(me.businessId, dto.recoveryId); }
  /** Deletes and rebuilds this practice workspace. Other businesses are never touched. */
  @OwnerOnly() @HttpCode(200) @Post('reset') reset(@Me() me: Caller, @Body() _dto: ResetDto) { return this.demo.reset(me.businessId); }
}

@Module({ imports: [OperationsModule], controllers: [DemoController], providers: [DemoService] })
export class DemoModule {}
