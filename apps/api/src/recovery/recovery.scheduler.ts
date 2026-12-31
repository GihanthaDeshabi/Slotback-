import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { AppConfig } from '../core/config';
import { DeliveryService } from '../delivery/delivery.service';
import { RecoveryService } from './recovery.service';

/** Deadlines live in PostgreSQL. This job only notices them, so a restart loses nothing. */
@Injectable()
export class RecoveryScheduler implements OnApplicationBootstrap {
  private readonly log = new Logger('Scheduler');
  private running = false;

  constructor(private readonly recovery: RecoveryService, private readonly deliveries: DeliveryService, private readonly config: AppConfig) {}

  async onApplicationBootstrap() {
    if (this.config.schedulerOff) return;
    const caughtUp = await this.recovery.processDue().catch((error: unknown) => { this.log.error(error); return 0; });
    if (caughtUp) this.log.log(`Caught up on ${caughtUp} overdue item(s) after start`);
  }

  @Interval(1000)
  async tick() {
    if (this.running || this.config.schedulerOff) return;
    this.running = true;
    try {
      await this.recovery.processDue();
      await this.deliveries.flush();
    } catch (error) {
      this.log.error(error instanceof Error ? error.message : String(error));
    } finally {
      this.running = false;
    }
  }
}
