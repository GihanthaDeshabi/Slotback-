import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { Database, Tx } from '../core/database';
import type { DeliveryKind } from '../generated/prisma/client';
import { Realtime } from '../realtime/realtime.gateway';
import { DeliveryChannel } from './channel';

export const MAX_ATTEMPTS = 5;

export interface DeliveryIntent {
  id?: string;
  businessId: string;
  customerId: string;
  openingId: string;
  offerId?: string;
  kind: DeliveryKind;
  subject: string;
  body: string;
  /** One message per fact, however often the code runs. */
  dedupeKey: string;
  createdAt: Date;
}

@Injectable()
export class DeliveryService {
  private readonly log = new Logger('Delivery');

  constructor(private readonly db: Database, private readonly channel: DeliveryChannel, private readonly realtime: Realtime) {}

  /** Stores the intent in the caller's transaction, so a message exists exactly when its cause does. */
  async queue(tx: Tx, intent: DeliveryIntent) {
    await tx.delivery.createMany({ data: [{ ...intent, id: intent.id ?? randomUUID() }], skipDuplicates: true });
  }

  /**
   * Claims due messages and hands them to the channel. The claim itself schedules the next
   * attempt, so a crash in the middle is retried after the back-off rather than lost.
   */
  async flush(limit = 25): Promise<number> {
    const claimed = await this.db.$queryRaw<{ id: string }[]>`
      UPDATE "Delivery" SET "attempts" = "attempts" + 1,
             "nextAttemptAt" = now() + make_interval(secs => 5 * power(3, "attempts"))
      WHERE "id" IN (
        SELECT "id" FROM "Delivery"
        WHERE "status" = 'PENDING' AND "nextAttemptAt" <= now() AND "attempts" < ${MAX_ATTEMPTS}
        ORDER BY "createdAt" FOR UPDATE SKIP LOCKED LIMIT ${limit})
      RETURNING "id"`;
    if (!claimed.length) return 0;

    const messages = await this.db.delivery.findMany({ where: { id: { in: claimed.map((c) => c.id) } }, include: { offer: { include: { entry: true } } } });
    for (const message of messages) {
      try {
        const status = await this.channel.send({
          id: message.id, kind: message.kind, subject: message.subject, body: message.body,
          contact: message.offer?.entry.contact ?? 'SMS',
        });
        await this.db.delivery.update({ where: { id: message.id }, data: { status, sentAt: status === 'SENT' ? new Date() : null, lastError: null } });
      } catch (error) {
        const reason = error instanceof Error ? error.message.slice(0, 200) : 'Unknown error';
        this.log.warn(`Delivery ${message.id} attempt ${message.attempts} failed: ${reason}`);
        await this.db.delivery.update({
          where: { id: message.id },
          data: { lastError: reason, status: message.attempts >= MAX_ATTEMPTS ? 'FAILED' : 'PENDING' },
        });
      }
    }
    for (const businessId of new Set(messages.map((m) => m.businessId))) this.realtime.changed(businessId);
    return messages.length;
  }
}
