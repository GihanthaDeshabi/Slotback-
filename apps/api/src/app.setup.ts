import { HttpStatus, INestApplication, ValidationError, ValidationPipe } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { ServerOptions } from 'socket.io';
import { AppConfig } from './core/config';
import { AppError } from './core/errors';

function flatten(errors: ValidationError[], prefix = ''): Record<string, string> {
  return Object.assign({}, ...errors.map((e) => {
    const name = `${prefix}${e.property}`;
    const message = Object.values(e.constraints ?? {}).at(-1);
    return { ...(message ? { [name]: message } : {}), ...flatten(e.children ?? [], `${name}.`) };
  })) as Record<string, string>;
}

class LocalSockets extends IoAdapter {
  constructor(app: INestApplication, private readonly origins: string[]) { super(app); }
  override createIOServer(port: number, options?: ServerOptions): unknown {
    return super.createIOServer(port, { ...options, cors: { origin: this.origins, credentials: true } } as ServerOptions);
  }
}

/** Shared by the server and the integration tests, so both run the same pipeline. */
export function configureApp(app: INestApplication) {
  const config = app.get(AppConfig);
  app.setGlobalPrefix('api');
  app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } } }));
  app.use(cookieParser());
  app.enableCors({ origin: config.webOrigins, credentials: true, allowedHeaders: ['content-type', 'x-csrf-token', 'idempotency-key', 'x-offer-token', 'x-receipt-token'] });
  app.useWebSocketAdapter(new LocalSockets(app, config.webOrigins));
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true, forbidNonWhitelisted: true, transform: true,
    exceptionFactory: (errors) => new AppError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Check the highlighted fields.', flatten(errors)),
  }));
  app.enableShutdownHooks();
  return config;
}
