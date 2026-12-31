import { CanActivate, createParamDecorator, ExecutionContext, HttpStatus, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { Actor } from '../core/audit';
import { AppConfig } from '../core/config';
import { AppError } from '../core/errors';
import { LinkTokens, safeEqual } from '../core/tokens';
import type { Role } from '../generated/prisma/client';
import { AuthService } from './auth.service';

/** Who is calling, taken from the session and membership rows, never from the request body. */
export interface Caller {
  sessionId: string;
  userId: string;
  name: string;
  businessId: string;
  role: Role;
  isDemo: boolean;
  timezone: string;
  expiresAt: Date;
}
export const actorOf = (caller: Caller): Actor => ({ type: 'USER', name: caller.name, userId: caller.userId });

export const Public = () => SetMetadata('public', true);
export const OwnerOnly = () => SetMetadata('ownerOnly', true);
export const DemoOnly = () => SetMetadata('demoOnly', true);

type AuthedRequest = Request & { caller?: Caller };
export const Me = createParamDecorator((_: unknown, context: ExecutionContext) =>
  context.switchToHttp().getRequest<AuthedRequest>().caller);

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
    private readonly config: AppConfig,
    private readonly tokens: LinkTokens,
  ) {}

  async canActivate(context: ExecutionContext) {
    if (context.getType() !== 'http') return true;
    const has = (key: string) => this.reflector.getAllAndOverride<boolean>(key, [context.getHandler(), context.getClass()]) === true;
    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const changes = !SAFE.has(request.method);

    const origin = request.headers.origin;
    if (changes && origin && !this.config.webOrigins.includes(origin) && origin !== this.config.docsOrigin) {
      throw new AppError(HttpStatus.FORBIDDEN, 'BAD_ORIGIN', 'This request did not come from SlotBack.');
    }
    if (has('public')) return true;

    const cookie = (request.cookies as Record<string, string> | undefined)?.[this.config.sessionCookie];
    const caller = cookie ? await this.auth.verify(cookie) : null;
    if (!caller) throw new AppError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Sign in to continue.');
    if (changes && !safeEqual(String(request.headers['x-csrf-token'] ?? ''), this.tokens.csrf(caller.sessionId))) {
      throw new AppError(HttpStatus.FORBIDDEN, 'BAD_CSRF_TOKEN', 'Your session changed. Reload the page and try again.');
    }
    if (has('ownerOnly') && caller.role !== 'OWNER') {
      throw new AppError(HttpStatus.FORBIDDEN, 'OWNER_ONLY', 'Only the business owner can do this.');
    }
    if (has('demoOnly') && !(this.config.demoMode && caller.isDemo)) {
      throw new AppError(HttpStatus.FORBIDDEN, 'DEMO_ONLY', 'This tool works only in a local practice workspace.');
    }
    request.caller = caller;
    return true;
  }
}
