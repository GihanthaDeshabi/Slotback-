import fs from 'node:fs';
import path from 'node:path';
import { Harness } from '../harness';

const h = new Harness();
const results: Record<string, unknown> = {};
let owner: Awaited<ReturnType<Harness['owner']>>;
beforeAll(async () => { await h.start(); owner = await h.owner(); });
beforeEach(() => h.reset());
afterAll(async () => {
  const file = path.resolve(__dirname, '../../../../docs/evidence/race-results.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify({ measuredAt: new Date().toISOString(), node: process.version, note: 'One computer, real HTTP over loopback, real PostgreSQL, rate limiter off.', results }, null, 2)}\n`);
  await h.stop();
});

/** Sends every request at once over HTTP and records what really came back. */
async function storm(name: string, requests: (() => Promise<Response>)[]) {
  const began = performance.now();
  const answers = await Promise.all(requests.map(async (send) => {
    const start = performance.now();
    const response = await send();
    const body = (await response.json()) as { code?: string; receipt?: string; id?: string; appointmentId?: string };
    return { status: response.status, body, ms: performance.now() - start };
  }));
  const times = answers.map((a) => a.ms).sort((a, b) => a - b);
  const statuses: Record<string, number> = {};
  for (const a of answers) {
    const key = a.body.code ? `${a.status} ${a.body.code}` : String(a.status);
    statuses[key] = (statuses[key] ?? 0) + 1;
  }
  results[name] = {
    requests: answers.length, statuses, elapsedMs: Math.round(performance.now() - began),
    p50Ms: Math.round(times[Math.floor(times.length / 2)]!), p95Ms: Math.round(times[Math.ceil(times.length * 0.95) - 1]!),
  };
  console.log(name, JSON.stringify(results[name]));
  return answers;
}
const accept = (token: string, key: string) => () =>
  fetch(`${h.url}/api/public/offer/accept`, { method: 'POST', headers: { 'x-offer-token': token, 'idempotency-key': key } });
const staffPost = (route: string, body: object = {}) => () =>
  fetch(`${h.url}/api${route}`, { method: 'POST', headers: { cookie: owner.cookie, 'x-csrf-token': owner.csrf, 'content-type': 'application/json' }, body: JSON.stringify(body) });
const rows = async (openingId: string) => ({
  holds: await h.db.hold.count({ where: { openingId } }), reservations: await h.db.reservation.count({ where: { hold: { openingId } } }),
  replacements: await h.db.appointment.count({ where: { openingId } }),
  accepted: await h.db.auditEvent.count({ where: { openingId, type: 'hold.placed' } }), confirmed: await h.db.auditEvent.count({ where: { openingId, type: 'booking.confirmed' } }),
  heldMessages: await h.db.delivery.count({ where: { openingId, kind: 'HOLD_PLACED' } }), confirmedMessages: await h.db.delivery.count({ where: { openingId, kind: 'CONFIRMED' } }),
});

it('100 different attempts on one offer create one hold and one booking', async () => {
  const { openingId } = await h.openSlot(owner);
  const token = await h.tokenFor(owner, 'Amaya Jayasuriya');
  const answers = await storm('100 accepts, different attempts', Array.from({ length: 100 }, (_, i) => accept(token, `attempt-${i}`)));
  expect(answers.filter((a) => a.status === 200)).toHaveLength(1);
  expect(answers.filter((a) => a.status === 409 && a.body.code === 'OFFER_USED')).toHaveLength(99);
  expect(await rows(openingId)).toEqual({ holds: 1, reservations: 1, replacements: 0, accepted: 1, confirmed: 0, heldMessages: 1, confirmedMessages: 0 });

  const confirms = await storm('20 confirms of one hold', Array.from({ length: 20 }, () => staffPost(`/recoveries/${openingId}/confirm`)));
  expect(new Set(confirms.map((c) => c.body.appointmentId)).size).toBe(1);
  expect(await rows(openingId)).toEqual({ holds: 1, reservations: 1, replacements: 1, accepted: 1, confirmed: 1, heldMessages: 1, confirmedMessages: 1 });

  await owner.post('/demo/clock', { action: 'VISIT_END' }).expect(200);
  await storm('20 "attended and paid" submits', Array.from({ length: 20 }, () => staffPost(`/appointments/${confirms[0]!.body.appointmentId}/outcome`, { outcome: 'ATTENDED', paid: true })));
  expect((await owner.get('/overview')).body.metrics.sales.valueMinor).toBe(1_050_000);
  expect(await h.db.auditEvent.count({ where: { openingId, type: 'visit.attended' } })).toBe(1);
});

it('100 repeats of the same attempt return one receipt and add no rows', async () => {
  const { openingId } = await h.openSlot(owner);
  const token = await h.tokenFor(owner, 'Amaya Jayasuriya');
  const answers = await storm('100 accepts, same attempt repeated', Array.from({ length: 100 }, () => accept(token, 'one-single-tap')));
  expect(answers.every((a) => a.status === 200)).toBe(true);
  expect(new Set(answers.map((a) => a.body.receipt)).size).toBe(1);
  expect(await rows(openingId)).toMatchObject({ holds: 1, reservations: 1, accepted: 1, heldMessages: 1 });
});

it('a manual booking and a customer’s accept never both win', async () => {
  const wins: Record<string, number> = { hold: 0, booking: 0 };
  for (let round = 0; round < 8; round++) {
    await h.reset();
    const { openingId } = await h.openSlot(owner);
    const token = await h.tokenFor(owner, 'Amaya Jayasuriya');
    const like = await h.appointment('Piumi Sen');
    const customer = await h.db.customer.findFirstOrThrow({ where: { name: 'Pavan Kumar', businessId: h.demoId } });
    const book = staffPost('/appointments', { staffId: like.staffId, serviceId: like.serviceId, customerId: customer.id, startsAt: '2026-12-30T16:00:00+05:30', withdrawOffer: true });
    // An accept does less work before its lock, so later rounds hold it back a little. Both orders must be safe.
    const delay = round * 8;
    const late = async () => { await new Promise((resolve) => setTimeout(resolve, delay)); return accept(token, `race-round-${round}`)(); };
    const answers = await storm(`round ${round + 1}: accept ${delay} ms after 3 bookings`, [book, book, book, late]);
    expect(answers.filter((a) => a.status < 300)).toHaveLength(1);
    // Every loser must lose to the race itself, never to a malformed request.
    expect(answers.every((a) => [200, 201, 409, 410].includes(a.status))).toBe(true);
    const overlapping = await h.db.reservation.findMany({ where: { businessId: h.demoId, staffId: like.staffId, startsAt: { lt: new Date('2026-12-30T11:15:00Z') }, endsAt: { gt: new Date('2026-12-30T10:30:00Z') } } });
    expect(overlapping).toHaveLength(1);
    wins[overlapping[0]!.kind === 'HOLD' ? 'hold' : 'booking']!++;
    const { status } = await h.db.opening.findUniqueOrThrow({ where: { id: openingId } });
    expect(status).toBe(overlapping[0]!.kind === 'HOLD' ? 'HELD' : 'CLOSED');
  }
  results['winners over 8 rounds'] = wins;
  console.log('winners', JSON.stringify(wins));
});

it('a blocked time and a booking never both win', async () => {
  const like = await h.appointment('Piumi Sen');
  const customer = await h.db.customer.findFirstOrThrow({ where: { name: 'Pavan Kumar', businessId: h.demoId } });
  const wins: Record<string, number> = { block: 0, booking: 0 };
  for (let round = 0; round < 8; round++) {
    const startsAt = `2027-01-0${5 + (round % 2)}T${String(10 + Math.floor(round / 2)).padStart(2, '0')}:00:00+05:30`;
    const answers = await storm(`round ${round + 1}: 1 booking and 1 blocked time`, [
      staffPost('/appointments', { staffId: like.staffId, serviceId: like.serviceId, customerId: customer.id, startsAt }),
      staffPost('/availability/blocks', { staffId: like.staffId, startsAt, minutes: 45, label: 'Supplier visit' }),
    ]);
    expect(answers.map((a) => a.status).sort()).toEqual([201, 409]);
    wins[answers[0]!.status === 201 ? 'booking' : 'block']!++;
  }
  results['block or booking over 8 rounds'] = wins;
});

it('two openings released together never offer one person two times', async () => {
  const [first, second] = [await h.appointment('Ishan Cooray'), await h.appointment('Piumi Sen')];
  const answers = await storm('2 cancellations at once', [first, second].map((a) => staffPost(`/appointments/${a.id}/cancel`, { findReplacement: true })));
  expect(answers.map((a) => a.status)).toEqual([200, 200]);
  const open = await h.db.offer.findMany({ where: { businessId: h.demoId, status: 'OPEN' } });
  expect(open).toHaveLength(2);
  expect(new Set(open.map((o) => o.customerId)).size).toBe(2);
});

it('30 repeats of one booking form, spread over its commit, return one booking', async () => {
  const like = await h.appointment('Piumi Sen');
  const customer = await h.db.customer.findFirstOrThrow({ where: { name: 'Pavan Kumar', businessId: h.demoId } });
  const body = JSON.stringify({ staffId: like.staffId, serviceId: like.serviceId, customerId: customer.id, startsAt: '2026-12-31T13:00:00+05:30' });
  // Some repeats arrive before the winner commits, some just after. All must see the winner's booking.
  const send = (i: number) => async () => {
    await new Promise((resolve) => setTimeout(resolve, i * 3));
    return fetch(`${h.url}/api/appointments`, { method: 'POST', body, headers: { cookie: owner.cookie, 'x-csrf-token': owner.csrf, 'content-type': 'application/json', 'idempotency-key': 'one-booking-form' } });
  };
  const answers = await storm('30 repeats of one booking form', Array.from({ length: 30 }, (_, i) => send(i)));
  expect(answers.every((a) => a.status === 201)).toBe(true);
  expect(new Set(answers.map((a) => a.body.id)).size).toBe(1);
  expect(await h.db.appointment.count({ where: { businessId: h.demoId, idempotencyKey: 'one-booking-form' } })).toBe(1);
});
