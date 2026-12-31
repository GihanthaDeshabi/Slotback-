import { Harness } from '../harness';

type Client = Awaited<ReturnType<Harness['owner']>>;
const h = new Harness();
let owner: Client;
beforeAll(async () => { await h.start(); owner = await h.owner(); });
beforeEach(() => h.reset());
afterAll(() => h.stop());

const overview = async () => (await owner.get('/overview').expect(200)).body;
const detail = async (id: string) => (await owner.get(`/recoveries/${id}`).expect(200)).body;
const counts = async (openingId: string) => ({
  offers: await h.db.offer.count({ where: { openingId } }), holds: await h.db.hold.count({ where: { openingId } }),
  deliveries: await h.db.delivery.count({ where: { openingId } }), audit: await h.db.auditEvent.count({ where: { openingId } }),
});

describe('the demo journey', () => {
  it('matches the reference state at 1:12 pm, then recovers exactly LKR 3,000', async () => {
    const { openingId } = await h.openSlot(owner);
    expect((await detail(openingId)).customerName).toBe('Amaya Jayasuriya');
    await h.advance(owner, 10);
    const afterSkip = await detail(openingId);
    expect(afterSkip.customerName).toBe('Sithu Fernando');
    expect(afterSkip.candidates.map((c: { customerName: string; code: string }) => [c.customerName, c.code])).toEqual([
      ['Amaya Jayasuriya', 'OFFERED'], ['Nimal Rathnayake', 'DURATION'], ['Sithu Fernando', 'OFFERED'],
    ]);
    await h.advance(owner, 2);

    const view = await overview();
    expect(view.metrics.appointments).toMatchObject({ value: 13, completed: 5 });
    expect(view.metrics.waitlist).toMatchObject({ value: 6, openOffers: 1 });
    expect(view.metrics.recovered).toMatchObject({ value: 2, cancellations: 3 });
    expect(view.metrics.sales.valueMinor).toBe(750_000);
    expect(view.metrics.sales.trend).toHaveLength(7);
    expect(new Date(view.lead.deadline).getTime() - new Date(view.now).getTime()).toBe(8 * 60_000);

    // Amaya's link is dead, Sithu's works.
    const amaya = h.customer(await h.tokenFor(owner, 'Amaya Jayasuriya'));
    expect((await amaya.view().expect(200)).body.state).toBe('EXPIRED');
    expect((await amaya.accept().expect(410)).body.code).toBe('OFFER_EXPIRED');
    const { receipt } = (await h.customer(await h.tokenFor(owner, 'Sithu Fernando')).accept().expect(200)).body;
    expect((await h.receipt(receipt).expect(200)).body.state).toBe('PENDING');
    expect(await detail(openingId)).toMatchObject({ status: 'HELD', diary: { clear: true } });

    const { appointmentId } = (await owner.post(`/recoveries/${openingId}/confirm`).expect(200)).body;
    expect((await h.receipt(receipt).expect(200)).body.state).toBe('CONFIRMED');
    expect((await owner.post(`/recoveries/${openingId}/confirm`).expect(200)).body.appointmentId).toBe(appointmentId);

    await owner.post(`/appointments/${appointmentId}/outcome`, { outcome: 'ATTENDED', paid: true }).expect(409);
    const clock = (await owner.post('/demo/clock', { action: 'VISIT_END' }).expect(200)).body;
    expect(clock.now).toBe('2026-12-30T11:15:00.000Z'); // 4:45 pm in Colombo
    for (let i = 0; i < 3; i++) await owner.post(`/appointments/${appointmentId}/outcome`, { outcome: 'ATTENDED', paid: true }).expect(200);
    expect((await overview()).metrics).toMatchObject({ recovered: { value: 3 }, sales: { valueMinor: 1_050_000 }, waitlist: { value: 5 } });
    expect((await owner.post(`/appointments/${appointmentId}/outcome`, { outcome: 'NO_SHOW' }).expect(409)).body.code).toBe('OUTCOME_RECORDED');
  });

  it('earns nothing from a no-show', async () => {
    const { openingId } = await h.openSlot(owner);
    await h.customer(await h.tokenFor(owner, 'Amaya Jayasuriya')).accept().expect(200);
    const { appointmentId } = (await owner.post(`/recoveries/${openingId}/confirm`).expect(200)).body;
    await owner.post('/demo/clock', { action: 'VISIT_END' }).expect(200);
    await owner.post(`/appointments/${appointmentId}/outcome`, { outcome: 'NO_SHOW', paid: true }).expect(400);
    await owner.post(`/appointments/${appointmentId}/outcome`, { outcome: 'NO_SHOW' }).expect(200);
    expect((await overview()).metrics).toMatchObject({ recovered: { value: 2 }, sales: { valueMinor: 750_000 } });
  });
});

describe('cancellation', () => {
  it('is idempotent, also when repeated at the same moment', async () => {
    const { id } = await h.appointment('Ishan Cooray');
    const answers = await Promise.all(Array.from({ length: 8 }, () => owner.post(`/appointments/${id}/cancel`, { findReplacement: true })));
    expect(answers.map((a) => a.status)).toEqual(Array(8).fill(200));
    expect(new Set(answers.map((a) => a.body.openingId)).size).toBe(1);
    expect(await h.db.opening.count({ where: { originalAppointmentId: id } })).toBe(1);
    expect(await counts(answers[0]!.body.openingId)).toMatchObject({ offers: 1, deliveries: 1 });
  });
  it('can skip the search', async () => {
    const { id } = await h.appointment('Ishan Cooray');
    expect((await owner.post(`/appointments/${id}/cancel`, { findReplacement: false }).expect(200)).body.openingId).toBeNull();
  });
  it('starts no search inside the studio’s minimum notice and says so', async () => {
    const { id } = await h.appointment('Ishan Cooray');
    await h.advance(owner, 155);
    const { body } = await owner.post(`/appointments/${id}/cancel`, { findReplacement: true }).expect(200);
    expect(body).toMatchObject({ openingId: null, notice: expect.stringContaining('30 minutes') });
  });
  it('refuses a visit that has started', async () => {
    const { id } = await h.appointment('Ishan Cooray');
    await h.advance(owner, 180);
    expect((await owner.post(`/appointments/${id}/cancel`, { findReplacement: true }).expect(409)).body.code).toBe('ALREADY_STARTED');
  });
  it('keeps the lineage when a replacement cancels, so one slot counts once', async () => {
    const { openingId } = await h.openSlot(owner);
    await h.customer(await h.tokenFor(owner, 'Amaya Jayasuriya')).accept().expect(200);
    const { appointmentId } = (await owner.post(`/recoveries/${openingId}/confirm`).expect(200)).body;
    const second = (await owner.post(`/appointments/${appointmentId}/cancel`, { findReplacement: true }).expect(200)).body.openingId;
    expect(await h.db.opening.findUniqueOrThrow({ where: { id: second } })).toMatchObject({ rootOpeningId: openingId, status: 'OFFERING' });
    // Amaya was already asked about this slot.
    expect((await detail(second)).customerName).toBe('Sithu Fernando');
    const report = (await owner.get('/reports?from=2026-12-30&to=2026-12-30').expect(200)).body;
    expect(report.totals).toMatchObject({ eligibleOpenings: 3, attendedReplacements: 2, confirmations: 3 });
  });
});

describe('customer answers', () => {
  it('moves to the next person after a decline, and repeating it changes nothing', async () => {
    const { openingId } = await h.openSlot(owner);
    const amaya = h.customer(await h.tokenFor(owner, 'Amaya Jayasuriya'));
    await amaya.decline().expect(200);
    const before = await counts(openingId);
    await amaya.decline().expect(200);
    expect(await counts(openingId)).toEqual(before);
    expect((await amaya.accept().expect(410)).body.code).toBe('OFFER_DECLINED');
    expect((await detail(openingId)).customerName).toBe('Sithu Fernando');
  });
  it('gives the same receipt for the same tap and refuses any other use', async () => {
    const { openingId } = await h.openSlot(owner);
    const amaya = h.customer(await h.tokenFor(owner, 'Amaya Jayasuriya'));
    const first = (await amaya.accept('tap-number-1').expect(200)).body.receipt;
    const before = await counts(openingId);
    expect((await amaya.accept('tap-number-1').expect(200)).body.receipt).toBe(first);
    expect((await amaya.accept('tap-number-2').expect(409)).body.code).toBe('OFFER_USED');
    await amaya.decline().expect(409);
    await amaya.optOut().expect(409);
    expect(await counts(openingId)).toEqual(before);
  });
  it('is refused at the exact deadline even though the scheduler has not run', async () => {
    const { openingId } = await h.openSlot(owner);
    const amaya = h.customer(await h.tokenFor(owner, 'Amaya Jayasuriya'));
    const { expiresAt } = await h.db.offer.findFirstOrThrow({ where: { openingId } });
    await h.db.demoClock.update({ where: { businessId: h.demoId }, data: { demoTime: new Date(expiresAt.getTime() - 1) } });
    expect((await amaya.view()).body.state).toBe('OPEN');
    await h.db.demoClock.update({ where: { businessId: h.demoId }, data: { demoTime: expiresAt } });
    expect((await h.db.offer.findFirstOrThrow({ where: { openingId } })).status).toBe('OPEN');
    expect((await amaya.accept().expect(410)).body.code).toBe('OFFER_EXPIRED');
    expect(await h.db.hold.count({ where: { openingId } })).toBe(0);
  });
  it('opting out stops all offers until the person agrees again', async () => {
    const { openingId } = await h.openSlot(owner);
    await h.customer(await h.tokenFor(owner, 'Amaya Jayasuriya')).optOut().expect(200);
    const customer = await h.db.customer.findFirstOrThrow({ where: { name: 'Amaya Jayasuriya', businessId: h.demoId }, include: { waitlist: true } });
    expect(customer.optedOutAt).not.toBeNull();
    expect(customer.waitlist.map((w) => w.status)).toEqual(['LEFT']);
    expect((await detail(openingId)).customerName).toBe('Sithu Fernando');
    await owner.post(`/waitlist/${customer.waitlist[0]!.id}/status`, { action: 'REJOIN' }).expect(400);
    await owner.post(`/waitlist/${customer.waitlist[0]!.id}/status`, { action: 'REJOIN', consent: true }).expect(200);
    const list = (await owner.get('/waitlist?status=ACTIVE').expect(200)).body.items;
    expect(list.at(-1).customerName).toBe('Amaya Jayasuriya');
  });
  it('shows a customer nothing about anyone else', async () => {
    await h.openSlot(owner);
    const body = JSON.stringify((await h.customer(await h.tokenFor(owner, 'Amaya Jayasuriya')).view().expect(200)).body);
    expect(body).toContain('Amaya');
    for (const other of ['Ishan', 'Cooray', 'Sithu', 'Nimal', 'Jayasuriya', '+94', 'customers.example']) expect(body).not.toContain(other);
  });
  it('reading an offer changes nothing', async () => {
    const { openingId } = await h.openSlot(owner);
    const token = await h.tokenFor(owner, 'Amaya Jayasuriya');
    const before = [await h.db.offer.findFirst({ where: { openingId } }), await counts(openingId)];
    for (let i = 0; i < 3; i++) await h.customer(token).view().expect(200);
    expect([await h.db.offer.findFirst({ where: { openingId } }), await counts(openingId)]).toEqual(before);
  });
  it('rejects unknown and malformed tokens the same way', async () => {
    for (const bad of ['x', 'A'.repeat(43)]) expect((await h.customer(bad).view().expect(404)).body.code).toBe('NOT_FOUND');
  });
  it('stores no usable token', async () => {
    const { openingId } = await h.openSlot(owner);
    const token = await h.tokenFor(owner, 'Amaya Jayasuriya');
    const rows = JSON.stringify([
      await h.db.offer.findMany({ where: { openingId } }), await h.db.delivery.findMany({ where: { openingId } }),
      (await h.db.auditEvent.findMany({ where: { openingId } })).map((e) => ({ ...e, seq: 0 })),
    ]);
    expect(rows).not.toContain(token);
  });
});
