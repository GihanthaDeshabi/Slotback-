import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';

const target = new URL(process.env.DATABASE_URL ?? 'postgresql://missing/missing');
if (!target.pathname.includes('test')) throw new Error('Run these tests with "npm run test:integration" or "npm run test:race".');
target.pathname += `_w${process.env.JEST_WORKER_ID ?? '1'}`;
process.env.DATABASE_URL = target.toString();

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { Database } from '../src/core/database';
import { DeliveryChannel, OutgoingMessage } from '../src/delivery/channel';
import { DEMO_SLUG, resetDemo, SECOND_SLUG, seedIfMissing } from '../src/demo/seed';
import { RecoveryService } from '../src/recovery/recovery.service';

export const PASSWORD = 'SlotBack!2026';
type Method = 'get' | 'post' | 'patch' | 'delete';

/** Records messages and can be told to fail. */
export class TestChannel extends DeliveryChannel {
  sent: OutgoingMessage[] = [];
  failures = 0;
  async send(message: OutgoingMessage) {
    if (this.failures > 0) { this.failures--; throw new Error('Simulated outage'); }
    this.sent.push(message);
    return 'CAPTURED' as const;
  }
}

export class Harness {
  app: NestExpressApplication;
  db: Database;
  recovery: RecoveryService;
  channel = new TestChannel();
  demoId: string;
  secondId: string;
  url: string;

  async start() {
    const module = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(DeliveryChannel).useValue(this.channel).compile();
    this.app = module.createNestApplication<NestExpressApplication>({ logger: false });
    configureApp(this.app);
    await this.app.listen(0, '127.0.0.1');
    this.url = await this.app.getUrl();
    this.db = this.app.get(Database);
    this.recovery = this.app.get(RecoveryService);
    if (!this.demoId) {
      await this.db.$executeRaw`TRUNCATE "Business", "User" CASCADE`;
      await seedIfMissing(this.db, PASSWORD);
      this.demoId = (await this.db.business.findUniqueOrThrow({ where: { slug: DEMO_SLUG } })).id;
      this.secondId = (await this.db.business.findUniqueOrThrow({ where: { slug: SECOND_SLUG } })).id;
    }
    return this;
  }
  async stop() { await this.app.close(); }
  async reset() { this.channel.sent = []; this.channel.failures = 0; await resetDemo(this.db, this.demoId); }

  async login(email: string) {
    const signedIn = await request(this.app.getHttpServer()).post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);
    const cookie = (signedIn.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;
    const me = await request(this.app.getHttpServer()).get('/api/auth/me').set('Cookie', cookie).expect(200);
    const csrf = (me.body as { csrfToken: string }).csrfToken;
    const send = (method: Method) => (path: string, body?: object) =>
      request(this.app.getHttpServer())[method](`/api${path}`).set('Cookie', cookie).set('x-csrf-token', csrf).send(body);
    return { cookie, csrf, get: send('get'), post: send('post'), patch: send('patch'), del: send('delete') };
  }
  owner() { return this.login('maya@palmandpine.example'); }
  receptionist() { return this.login('ruvi@palmandpine.example'); }
  outsider() { return this.login('inaya@coralandcomb.example'); }

  /** A customer: no cookie, only the token from their link. */
  customer(token: string) {
    const http = () => request(this.app.getHttpServer());
    return {
      view: () => http().get('/api/public/offer').set('x-offer-token', token),
      accept: (key = 'first-tap-key') => http().post('/api/public/offer/accept').set('x-offer-token', token).set('idempotency-key', key),
      decline: () => http().post('/api/public/offer/decline').set('x-offer-token', token),
      optOut: () => http().post('/api/public/offer/opt-out').set('x-offer-token', token),
    };
  }
  receipt(token: string) { return request(this.app.getHttpServer()).get('/api/public/receipt').set('x-receipt-token', token); }

  appointment(customerName: string) {
    return this.db.appointment.findFirstOrThrow({ where: { businessId: this.demoId, customer: { name: customerName }, status: 'BOOKED' }, orderBy: { startsAt: 'asc' } });
  }
  /** The token in the newest offer to this person, taken from the demo inbox as a presenter would. */
  async tokenFor(owner: Awaited<ReturnType<Harness['owner']>>, customerName: string) {
    const inbox = (await owner.get('/demo/inbox').expect(200)).body as { messages: { id: string; kind: string; customerName: string }[] };
    const message = inbox.messages.find((m) => m.kind === 'OFFER' && m.customerName === customerName);
    if (!message) throw new Error(`No offer for ${customerName}`);
    const { url } = (await owner.post(`/demo/inbox/${message.id}/link`).expect(200)).body as { url: string };
    return url.split('#')[1]!;
  }
  /** Cancels the 4 pm haircut, which offers the time to Amaya. */
  async openSlot(owner: Awaited<ReturnType<Harness['owner']>>) {
    const { id } = await this.appointment('Ishan Cooray');
    const { openingId } = (await owner.post(`/appointments/${id}/cancel`, { findReplacement: true }).expect(200)).body as { openingId: string };
    return { appointmentId: id, openingId };
  }
  advance(owner: Awaited<ReturnType<Harness['owner']>>, minutes: number) { return owner.post('/demo/clock', { action: 'ADVANCE', minutes }).expect(200); }
}
