import { HttpStatus, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AppConfig } from '../core/config';
import { Database, pgCode, Tx } from '../core/database';
import { AppError, conflict, invalid, notFound } from '../core/errors';
import { freeSlug, slugBase } from '../core/slug';
import { LinkTokens } from '../core/tokens';
import type { Prisma } from '../generated/prisma/client';
import type { LoginDto, MemberDto, MeView, ProfileDto, RegisterDto } from './auth.dto';
import type { Caller } from './auth.guard';
import { hashPassword, verifyPassword } from './passwords';

export const SESSION_HOURS = 12;
const SLUG_ATTEMPTS = 8;

const emailTaken = () =>
  new AppError(HttpStatus.CONFLICT, 'EMAIL_TAKEN', 'This email already has an account.', { email: 'This email already has an account.' });

@Injectable()
export class AuthService {
  /** Compared against when the email is unknown, so timing does not reveal which emails exist. */
  private readonly decoy = hashPassword('no-such-account');

  constructor(
    private readonly db: Database,
    private readonly jwt: JwtService,
    private readonly config: AppConfig,
    private readonly tokens: LinkTokens,
  ) {}

  async login(dto: LoginDto) {
    const user = await this.db.user.findUnique({
      where: { email: dto.email },
      include: { memberships: { where: { archivedAt: null }, orderBy: { createdAt: 'asc' }, take: 1 } },
    });
    const valid = await verifyPassword(dto.password, user?.passwordHash ?? (await this.decoy));
    const membership = user?.memberships[0];
    if (!user || !valid || !membership) {
      throw new AppError(HttpStatus.UNAUTHORIZED, 'BAD_CREDENTIALS', 'The email or password is not correct.');
    }
    return this.open(user.id, membership.businessId);
  }

  async register(dto: RegisterDto) {
    if (await this.db.user.findUnique({ where: { email: dto.email } })) {
      throw emailTaken();
    }
    const passwordHash = await hashPassword(dto.password);
    for (let attempt = 1; ; attempt++) {
      try {
        const { userId, businessId } = await this.createBusiness(dto, passwordHash);
        return await this.open(userId, businessId);
      } catch (error) {
        if (pgCode(error) !== '23505') throw error;
        if (await this.db.user.findUnique({ where: { email: dto.email } })) throw emailTaken();
        // Someone with the same name registered a moment earlier and took the address. Look again.
        if (attempt >= SLUG_ATTEMPTS) throw conflict('NAME_BUSY', 'Several businesses with this name are registering right now. Try again.');
      }
    }
  }

  /** The unique index on slug decides who gets an address; the lookup only picks a likely free one. */
  private createBusiness(dto: RegisterDto, passwordHash: string) {
    const base = slugBase(dto.studioName);
    return this.db.tx(async (tx) => {
      const used = await tx.business.findMany({ where: { slug: { startsWith: base } }, select: { slug: true } });
      const business = await tx.business.create({
        data: {
          slug: freeSlug(base, new Set(used.map((u) => u.slug))), name: dto.studioName, city: dto.city, type: dto.type ?? 'OTHER',
          timezone: dto.timezone ?? 'Asia/Colombo', currency: dto.currency ?? 'LKR',
        },
      });
      const user = await tx.user.create({ data: { email: dto.email, name: dto.name, passwordHash } });
      await tx.membership.create({ data: { userId: user.id, businessId: business.id, role: 'OWNER' } });
      return { userId: user.id, businessId: business.id };
    });
  }

  private async open(userId: string, businessId: string) {
    const expiresAt = new Date(Date.now() + SESSION_HOURS * 3_600_000);
    const session = await this.db.session.create({ data: { userId, businessId, expiresAt } });
    const token = await this.jwt.signAsync({ sub: userId, sid: session.id }, { secret: this.config.jwtSecret, expiresIn: `${SESSION_HOURS}h` });
    return { token, expiresAt };
  }

  /** The signature proves we issued it; the rows prove it is still allowed. */
  async verify(token: string): Promise<Caller | null> {
    let sid: string;
    try {
      ({ sid } = await this.jwt.verifyAsync<{ sid: string }>(token, { secret: this.config.jwtSecret, algorithms: ['HS256'] }));
    } catch {
      return null;
    }
    const session = await this.db.session.findUnique({ where: { id: sid }, include: { user: true, business: true } });
    if (!session || session.revokedAt || session.expiresAt <= new Date()) return null;
    const membership = await this.db.membership.findUnique({
      where: { userId_businessId: { userId: session.userId, businessId: session.businessId } },
    });
    if (!membership || membership.archivedAt) return null;
    return {
      sessionId: session.id, userId: session.userId, name: session.user.name, businessId: session.businessId,
      role: membership.role, isDemo: session.business.isDemo, timezone: session.business.timezone, expiresAt: session.expiresAt,
    };
  }

  /** Returns the ended sessions, so their live connections can be closed too. */
  async logout(caller: Caller) {
    await this.db.session.update({ where: { id: caller.sessionId }, data: { revokedAt: new Date() } });
    return [caller.sessionId];
  }

  private async revoke(tx: Tx, where: Prisma.SessionWhereInput) {
    const open = { ...where, revokedAt: null };
    const rows = await tx.session.findMany({ where: open, select: { id: true } });
    await tx.session.updateMany({ where: open, data: { revokedAt: new Date() } });
    return rows.map((r) => r.id);
  }

  async me(caller: Caller): Promise<MeView> {
    const [user, business] = await Promise.all([
      this.db.user.findUniqueOrThrow({ where: { id: caller.userId } }),
      this.db.business.findUniqueOrThrow({ where: { id: caller.businessId } }),
    ]);
    const { id, slug, name, type, city, timezone, currency } = business;
    return {
      user: { id: user.id, name: user.name, email: user.email },
      role: caller.role,
      studio: { id, slug, name, type, city, timezone, currency, isDemo: business.isDemo && this.config.demoMode },
      csrfToken: this.tokens.csrf(caller.sessionId),
    };
  }

  async updateProfile(caller: Caller, dto: ProfileDto) {
    const user = await this.db.user.findUniqueOrThrow({ where: { id: caller.userId } });
    let passwordHash: string | undefined;
    if (dto.newPassword) {
      if (!(await verifyPassword(dto.currentPassword ?? '', user.passwordHash))) {
        throw invalid('currentPassword', 'The current password is not correct.');
      }
      passwordHash = await hashPassword(dto.newPassword);
    }
    return this.db.tx(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { name: dto.name, passwordHash } });
      // A new password signs out every other device.
      return passwordHash ? this.revoke(tx, { userId: user.id, id: { not: caller.sessionId } }) : [];
    });
  }

  async members(businessId: string) {
    const rows = await this.db.membership.findMany({ where: { businessId, archivedAt: null }, include: { user: true }, orderBy: { createdAt: 'asc' } });
    return rows.map((m) => ({ id: m.id, userId: m.userId, name: m.user.name, email: m.user.email, role: m.role }));
  }

  async addMember(businessId: string, dto: MemberDto) {
    if (await this.db.user.findUnique({ where: { email: dto.email } })) {
      throw emailTaken();
    }
    const passwordHash = await hashPassword(dto.password);
    await this.db.tx(async (tx) => {
      const user = await tx.user.create({ data: { email: dto.email, name: dto.name, passwordHash } });
      await tx.membership.create({ data: { userId: user.id, businessId, role: dto.role } });
    });
    return this.members(businessId);
  }

  async removeMember(caller: Caller, id: string) {
    const membership = await this.db.membership.findFirst({ where: { id, businessId: caller.businessId, archivedAt: null } });
    if (!membership) throw notFound('That account');
    if (membership.userId === caller.userId) throw conflict('CANNOT_REMOVE_SELF', 'You cannot remove your own account.');
    return this.db.tx(async (tx) => {
      await tx.membership.update({ where: { id }, data: { archivedAt: new Date() } });
      return this.revoke(tx, { userId: membership.userId, businessId: caller.businessId });
    });
  }
}
