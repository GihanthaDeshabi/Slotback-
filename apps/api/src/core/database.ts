import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '../generated/prisma/client';
import { AppConfig } from './config';

export type Tx = Prisma.TransactionClient;

/** Finds a value inside Prisma's nested driver errors. */
function dig(error: unknown, pick: (node: Record<string, unknown>) => string | undefined, depth = 0): string | undefined {
  if (!error || typeof error !== 'object' || depth > 6) return undefined;
  const node = error as Record<string, unknown>;
  const found = pick(node);
  if (found) return found;
  for (const key of ['meta', 'driverAdapterError', 'cause']) {
    const inner = dig(node[key], pick, depth + 1);
    if (inner) return inner;
  }
  return undefined;
}

const PRISMA_TO_PG: Record<string, string> = { P2002: '23505', P2034: '40001' };

export function pgCode(error: unknown): string | undefined {
  return dig(error, (node) => {
    for (const key of ['originalCode', 'code']) {
      const value = node[key];
      if (typeof value !== 'string') continue;
      if (PRISMA_TO_PG[value]) return PRISMA_TO_PG[value];
      if (/^[0-9A-Z]{5}$/.test(value) && !value.startsWith('P2') && !value.startsWith('P1')) return value;
    }
    return undefined;
  });
}

const GUARDS = [
  'reservation_no_staff_overlap', 'reservation_no_customer_overlap', 'offer_one_open_per_customer', 'offer_one_open_per_opening',
  'hold_one_active_per_opening', 'appointment_one_live_replacement', 'waitlist_one_place',
] as const;

export function constraintName(error: unknown): (typeof GUARDS)[number] | undefined {
  const text = dig(error, (node) => {
    const values = [node.originalMessage, node.message, JSON.stringify(node.constraint ?? '')].join(' ');
    return GUARDS.find((name) => values.includes(name));
  });
  return text as (typeof GUARDS)[number] | undefined;
}

/** Serialization failure, deadlock, or two openings choosing the same person at once. */
const retryable = (error: unknown) => {
  const code = pgCode(error);
  return code === '40001' || code === '40P01' || constraintName(error) === 'offer_one_open_per_customer';
};

@Injectable()
export class Database extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor(config: AppConfig) {
    super({
      // The adapter sends and reads times without their offset, so the session must be in UTC. Otherwise
      // every stored instant would shift by the server's own time zone.
      adapter: new PrismaPg({ connectionString: config.databaseUrl, max: 12, options: '-c timezone=UTC' }),
      // Waiting for a pooled connection is normal under contention; holding a transaction open is not.
      transactionOptions: { maxWait: 20_000, timeout: 15_000 },
    });
  }

  async onModuleInit() { await this.$connect(); }
  async onModuleDestroy() { await this.$disconnect(); }

  /** Runs a short transaction, retrying a bounded number of times when PostgreSQL asks for it. */
  async tx<T>(work: (tx: Tx) => Promise<T>, attempts = 4): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.$transaction(work);
      } catch (error) {
        if (attempt >= attempts || !retryable(error)) throw error;
        await new Promise((resolve) => setTimeout(resolve, 15 * attempt + Math.random() * 25));
      }
    }
  }
}
