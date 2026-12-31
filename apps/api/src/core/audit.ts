import type { ActorType } from '../generated/prisma/client';
import type { Tx } from './database';

export interface Actor { type: ActorType; name: string; userId?: string }
export const SYSTEM: Actor = { type: 'SYSTEM', name: 'SlotBack' };
export const customerActor = (name: string): Actor => ({ type: 'CUSTOMER', name });

export interface AuditInput {
  businessId: string;
  openingId?: string | null;
  appointmentId?: string | null;
  type: string;
  title: string;
  detail?: string;
  at: Date;
}

/** Always written inside the transaction that makes the change it describes. */
export async function audit(tx: Tx, actor: Actor, event: AuditInput) {
  await tx.auditEvent.create({
    data: { ...event, actorType: actor.type, actorUserId: actor.userId ?? null, actorName: actor.name },
  });
}
