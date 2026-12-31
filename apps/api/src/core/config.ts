import path from 'node:path';
import { Injectable } from '@nestjs/common';
import { config as loadEnv } from 'dotenv';

// Works from src/core and dist/core. Real environment variables win over .env.
loadEnv({ path: path.resolve(__dirname, '../../../../.env'), quiet: true });

const flag = (value: string | undefined) => value === 'true';

/** Single source of configuration. Fails at startup with every problem listed at once. */
@Injectable()
export class AppConfig {
  readonly databaseUrl: string;
  readonly jwtSecret: string;
  readonly linkSecret: string;
  readonly apiPort: number;
  readonly webPort: number;
  readonly webOrigins: string[];
  readonly demoMode: boolean;
  /** Practice only: lets Swagger UI, which the API serves itself, try changes. The CSRF token is still needed. */
  readonly docsOrigin: string | null;
  readonly demoPassword: string;
  readonly cookieSecure: boolean;
  /** Browsers share cookies between ports, so the practice app uses a name of its own. */
  readonly sessionCookie: string;
  readonly isTest: boolean;
  readonly rateLimitOff: boolean;
  readonly schedulerOff: boolean;

  constructor() {
    const env = process.env;
    const problems: string[] = [];
    const secret = (name: string) => {
      const value = env[name] ?? '';
      if (value.length < 32) problems.push(`${name} must be at least 32 characters`);
      return value;
    };
    const port = (name: string, fallback: number) => {
      const value = Number(env[name] || fallback);
      if (!Number.isInteger(value) || value < 1 || value > 65535) problems.push(`${name} must be a port number`);
      return value;
    };
    this.databaseUrl = env.DATABASE_URL ?? '';
    if (!/^postgres(ql)?:\/\//.test(this.databaseUrl)) problems.push('DATABASE_URL must be a postgresql:// address');
    this.jwtSecret = secret('JWT_SECRET');
    this.linkSecret = secret('OFFER_LINK_SECRET');
    if (this.jwtSecret && this.jwtSecret === this.linkSecret) problems.push('JWT_SECRET and OFFER_LINK_SECRET must differ');
    this.apiPort = port('API_PORT', 4000);
    this.webPort = port('WEB_PORT', 3000);
    this.webOrigins = [`http://localhost:${this.webPort}`, `http://127.0.0.1:${this.webPort}`];
    this.demoMode = flag(env.DEMO_MODE);
    this.docsOrigin = this.demoMode ? `http://localhost:${this.apiPort}` : null;
    this.demoPassword = env.DEMO_PASSWORD || 'SlotBack!2026';
    this.cookieSecure = flag(env.COOKIE_SECURE);
    this.sessionCookie = env.SESSION_COOKIE_NAME || 'sb_session';
    if (!/^[a-z_]{3,40}$/.test(this.sessionCookie)) problems.push('SESSION_COOKIE_NAME may use only a-z and _');
    this.isTest = env.NODE_ENV === 'test';
    this.rateLimitOff = flag(env.RATE_LIMIT_OFF);
    this.schedulerOff = flag(env.SCHEDULER_OFF);
    if ((this.rateLimitOff || this.schedulerOff) && !this.isTest) {
      problems.push('RATE_LIMIT_OFF and SCHEDULER_OFF are allowed only when NODE_ENV=test');
    }
    if (problems.length) {
      throw new Error(`Invalid configuration:\n  - ${problems.join('\n  - ')}\nRun "npm run setup" or edit .env.`);
    }
  }
}
