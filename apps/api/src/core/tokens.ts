import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { AppConfig } from './config';

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

export function safeEqual(a: string, b: string) {
  const [left, right] = [Buffer.from(a), Buffer.from(b)];
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Customer links. A token is a 256-bit HMAC, so it cannot be guessed, and it can be
 * derived again for the demo inbox from an immutable delivery ID and expiry.
 * Only its SHA-256 hash is stored. Deriving it again never extends the expiry.
 */
@Injectable()
export class LinkTokens {
  constructor(private readonly config: AppConfig) {}

  offer(deliveryId: string, expiresAt: Date) { return this.sign(`offer|${deliveryId}|${expiresAt.getTime()}`); }
  /** Read-only: shows the result of one hold and can never act. */
  receipt(holdId: string) { return this.sign(`receipt|${holdId}`); }
  csrf(sessionId: string) { return createHmac('sha256', this.config.jwtSecret).update(`csrf|${sessionId}`).digest('base64url'); }

  private sign(value: string) { return createHmac('sha256', this.config.linkSecret).update(value).digest('base64url'); }
}
