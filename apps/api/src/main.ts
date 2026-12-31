import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';

async function main() {
  const app = await NestFactory.create(AppModule, { logger: ['log', 'warn', 'error'] });
  const config = configureApp(app);
  const document = SwaggerModule.createDocument(app, new DocumentBuilder()
    .setTitle('SlotBack API')
    .setDescription('Staff routes use the HTTP-only session cookie. Changes also need the x-csrf-token header from GET /api/auth/me. '
      + 'Customer routes use the token from the offer link in a header. Errors are { code, message, fields? }.')
    .setVersion('1.0').addCookieAuth('sb_session')
    .addApiKey({ type: 'apiKey', in: 'header', name: 'x-csrf-token', description: 'csrfToken from GET /api/auth/me' }, 'csrf')
    .addSecurityRequirements('csrf').build());
  SwaggerModule.setup('api/docs', app, document);
  // Loopback only: this release is for one computer.
  await app.listen(config.apiPort, 'localhost');
  new Logger('SlotBack').log(`API ready on http://localhost:${config.apiPort}/api`);
}
main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
