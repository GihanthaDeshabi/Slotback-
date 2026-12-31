import { Harness } from '../harness';

const h = new Harness();
beforeAll(async () => { await h.start(); });
afterAll(() => h.stop());

it('catches up on overdue offers and unsent messages after a restart', async () => {
  h.channel.failures = 1;
  const { openingId } = await h.openSlot(await h.owner());
  expect((await h.db.delivery.findFirstOrThrow({ where: { openingId } })).status).toBe('PENDING');
  await h.stop();

  // While the API is down, the deadline passes. Then start it with its scheduler on.
  process.env.SCHEDULER_OFF = 'false';
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { Database } = require('../../src/core/database') as typeof import('../../src/core/database.js');
  const { AppConfig } = require('../../src/core/config') as typeof import('../../src/core/config.js');
  const db = new Database(new AppConfig());
  await db.demoClock.update({ where: { businessId: h.demoId }, data: { demoTime: new Date('2026-12-30T07:43:00Z') } });
  await db.delivery.updateMany({ where: { openingId }, data: { nextAttemptAt: new Date(0) } });
  await db.$disconnect();
  await h.start();

  const offers = await h.db.offer.findMany({ where: { openingId }, include: { customer: true }, orderBy: { sentAt: 'asc' } });
  expect(offers.map((o) => [o.customer.name, o.status])).toEqual([['Amaya Jayasuriya', 'EXPIRED'], ['Sithu Fernando', 'OPEN']]);
  await new Promise((resolve) => setTimeout(resolve, 1500));
  expect(await h.db.delivery.count({ where: { openingId, status: 'CAPTURED' } })).toBe(2);
  expect(await h.db.auditEvent.count({ where: { openingId, type: 'offer.expired' } })).toBe(1);
});
