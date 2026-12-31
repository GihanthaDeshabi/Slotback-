import { Injectable } from '@nestjs/common';
import type { ContactPreference, DeliveryKind } from '../generated/prisma/client';

export interface OutgoingMessage {
  /** Stable across retries. A real provider would receive it as its idempotency key. */
  id: string;
  kind: DeliveryKind;
  contact: ContactPreference;
  subject: string;
  body: string;
}

/** The boundary a real SMS, WhatsApp or email service would implement. */
export abstract class DeliveryChannel {
  /** SENT only when a real provider accepted it. CAPTURED = kept on this computer. */
  abstract send(message: OutgoingMessage): Promise<'SENT' | 'CAPTURED'>;
}

/** Sends nothing, and says so. The stored Delivery row is what the practice inbox shows. */
@Injectable()
export class SimulatedChannel extends DeliveryChannel {
  async send(_message: OutgoingMessage) { return 'CAPTURED' as const; }
}
