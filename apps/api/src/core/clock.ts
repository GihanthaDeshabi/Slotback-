import { Injectable } from '@nestjs/common';
import type { ClockMode, DemoClock } from '../generated/prisma/client';
import { Database, Tx } from './database';

/**
 * The only source of business time: domain rules, the scheduler and every screen use it.
 * Sessions and delivery retries deliberately use real time instead.
 */
@Injectable()
export class Clock {
  constructor(private readonly db: Database) {}

  /** Overridden in tests. */
  real(): Date { return new Date(); }

  read(clock: Pick<DemoClock, 'mode' | 'demoTime' | 'anchoredAt'> | null): Date {
    const real = this.real();
    if (!clock) return real;
    if (clock.mode === 'PAUSED') return clock.demoTime;
    return new Date(clock.demoTime.getTime() + real.getTime() - clock.anchoredAt.getTime());
  }

  async now(businessId: string, tx: Tx = this.db): Promise<Date> {
    return this.read(await tx.demoClock.findUnique({ where: { businessId } }));
  }

  async state(businessId: string): Promise<{ now: Date; mode: ClockMode; isDemo: boolean }> {
    const clock = await this.db.demoClock.findUnique({ where: { businessId } });
    return { now: this.read(clock), mode: clock?.mode ?? 'RUNNING', isDemo: clock !== null };
  }

  async set(businessId: string, demoTime: Date, mode: ClockMode) {
    await this.db.demoClock.update({ where: { businessId }, data: { demoTime, mode, anchoredAt: this.real() } });
  }
}
