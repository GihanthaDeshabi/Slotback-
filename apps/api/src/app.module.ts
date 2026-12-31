import { Controller, Get, HttpStatus, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ApiTags } from '@nestjs/swagger';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthGuard, Public } from './auth/auth.guard';
import { AuthModule } from './auth/auth.module';
import { AppConfig } from './core/config';
import { CoreModule } from './core/core.module';
import { Database } from './core/database';
import { AppError, ErrorFilter } from './core/errors';
import { CURRENCIES } from './core/money';
import { BusinessType } from './generated/prisma/enums';
import { DemoModule } from './demo/demo.module';
import { RealtimeModule } from './realtime/realtime.module';
import { OperationsModule } from './recovery/operations.module';
import { ReportsModule } from './reports/reports.module';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly db: Database, private readonly config: AppConfig) {}
  @Public() @Get()
  async health() {
    try {
      await this.db.$queryRaw`SELECT 1`;
    } catch {
      throw new AppError(HttpStatus.SERVICE_UNAVAILABLE, 'DATABASE_DOWN', 'The database is not reachable.');
    }
    return { status: 'ok', database: 'ok', demoMode: this.config.demoMode };
  }

  /** What the registration form may offer. */
  @Public() @Get('options')
  options() { return { businessTypes: Object.values(BusinessType), currencies: Object.entries(CURRENCIES).map(([code, digits]) => ({ code, digits })) }; }

  /** Fictional sign-in names for the login page. Empty unless practice tools are on. Never a password. */
  @Public() @Get('practice')
  async practice() {
    if (!this.config.demoMode) return [];
    const rows = await this.db.business.findMany({
      where: { isDemo: true }, orderBy: { createdAt: 'asc' },
      select: { name: true, type: true, memberships: { where: { archivedAt: null }, orderBy: { createdAt: 'asc' }, select: { role: true, user: { select: { email: true } } } } },
    });
    const email = (row: (typeof rows)[number], role: string) => row.memberships.find((m) => m.role === role && m.user.email.endsWith('.example'))?.user.email ?? null;
    return rows.map((row) => ({ name: row.name, type: row.type, owner: email(row, 'OWNER'), staff: email(row, 'STAFF') }));
  }
}

@Module({
  imports: [
    CoreModule, AuthModule, RealtimeModule, ScheduleModule.forRoot(),
    ThrottlerModule.forRootAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) => ({ throttlers: [{ name: 'default', limit: 600, ttl: 60_000 }], skipIf: () => config.rateLimitOff }),
    }),
    OperationsModule, ReportsModule, DemoModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: ErrorFilter },
  ],
})
export class AppModule {}
