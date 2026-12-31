import { Harness } from '../harness';

type Client = Awaited<ReturnType<Harness['owner']>>;
const h = new Harness();
let owner: Client;
beforeAll(async () => { await h.start(); owner = await h.owner(); });
beforeEach(() => h.reset());
afterAll(() => h.stop());

const detail = async (id: string) => (await owner.get(`/recoveries/${id}`).expect(200)).body;

describe('time', () => {
  it('asks everyone in order, then hands control back and allows a new search', async () => {
    const { openingId } = await h.openSlot(owner);
    await h.advance(owner, 30);
    const done = await detail(openingId);
    expect(done.status).toBe('EXHAUSTED');
    expect(done.candidates.map((c: { customerName: string; code: string }) => `${c.customerName.split(' ')[0]} ${c.code}`)).toEqual([
      'Amaya OFFERED', 'Nimal DURATION', 'Sithu OFFERED', 'Dilan OFFERED', 'Ruwani SERVICE', 'Kasun STAFF',
    ]);
    // One jump of 30 minutes still produced three offers, each ten minutes apart.
    const sent = await h.db.offer.findMany({ where: { openingId }, orderBy: { sentAt: 'asc' } });
    expect(sent.map((o) => o.sentAt.toISOString().slice(11, 16))).toEqual(['07:30', '07:40', '07:50']);
    await owner.post(`/recoveries/${openingId}/search`).expect(200);
    expect(await h.db.offer.count({ where: { openingId } })).toBe(3);
    await h.advance(owner, 150);
    expect(await detail(openingId)).toMatchObject({ status: 'CLOSED', closeReason: 'The start time passed' });
  });
  it('releases an unconfirmed hold after five minutes and asks the next person', async () => {
    const { openingId } = await h.openSlot(owner);
    const { receipt } = (await h.customer(await h.tokenFor(owner, 'Amaya Jayasuriya')).accept().expect(200)).body;
    await h.advance(owner, 5);
    expect((await h.receipt(receipt)).body.state).toBe('NOT_CONFIRMED');
    expect(await h.db.reservation.count({ where: { kind: 'HOLD', businessId: h.demoId } })).toBe(0);
    expect(await detail(openingId)).toMatchObject({ status: 'OFFERING', customerName: 'Sithu Fernando' });
  });
  it('never lets a hold be confirmed at its deadline', async () => {
    const { openingId } = await h.openSlot(owner);
    await h.customer(await h.tokenFor(owner, 'Amaya Jayasuriya')).accept().expect(200);
    const { expiresAt } = await h.db.hold.findFirstOrThrow({ where: { openingId } });
    await h.db.demoClock.update({ where: { businessId: h.demoId }, data: { demoTime: expiresAt } });
    expect((await owner.post(`/recoveries/${openingId}/confirm`).expect(410)).body.code).toBe('HOLD_EXPIRED');
  });
  it('caps offers at the start of the visit', async () => {
    await owner.patch('/studio', { minNoticeMinutes: 0 }).expect(200);
    await h.db.waitlistEntry.updateMany({ where: { businessId: h.demoId }, data: { minNoticeMinutes: 0 } });
    await h.advance(owner, 175);
    const { openingId } = await h.openSlot(owner);
    const offer = await h.db.offer.findFirstOrThrow({ where: { openingId }, include: { opening: true } });
    expect(offer.expiresAt).toEqual(offer.opening.startsAt);
  });
  it('waits for quiet hours to end before writing to anyone', async () => {
    await owner.patch('/studio', { quietStartMin: 12 * 60, quietEndMin: 14 * 60 }).expect(200);
    const { openingId } = await h.openSlot(owner);
    expect(await detail(openingId)).toMatchObject({ status: 'WAITING', resumeAt: '2026-12-30T08:30:00.000Z' });
    expect(await h.db.offer.count({ where: { openingId } })).toBe(0);
    await h.advance(owner, 61);
    expect(await detail(openingId)).toMatchObject({ status: 'OFFERING', windowStart: '2026-12-30T08:30:00.000Z' });
  });
  it('handles overlapping due runs once', async () => {
    const { openingId } = await h.openSlot(owner);
    await h.db.demoClock.update({ where: { businessId: h.demoId }, data: { demoTime: new Date('2026-12-30T07:40:00Z') } });
    await Promise.all(Array.from({ length: 5 }, () => h.recovery.processDue()));
    expect(await h.db.offer.count({ where: { openingId } })).toBe(2);
    expect(await h.db.auditEvent.count({ where: { openingId, type: 'offer.expired' } })).toBe(1);
  });
});

describe('staff decisions', () => {
  const held = async () => {
    const { openingId } = await h.openSlot(owner);
    const { receipt } = (await h.customer(await h.tokenFor(owner, 'Amaya Jayasuriya')).accept().expect(200)).body as { receipt: string };
    return { openingId, receipt };
  };
  it('refuses to confirm when the diary shows a walk-in, then closes the opening', async () => {
    const { openingId, receipt } = await held();
    await owner.post('/demo/clash', { recoveryId: openingId }).expect(200);
    expect((await detail(openingId)).diary).toMatchObject({ clear: false, message: expect.stringContaining('Other work') });
    const refused = await owner.post(`/recoveries/${openingId}/confirm`).expect(409);
    expect(refused.body).toMatchObject({ code: 'DIARY_CONFLICT', message: expect.stringContaining('Anu Silva is busy') });
    expect(await h.db.appointment.count({ where: { openingId } })).toBe(0);
    await owner.post(`/recoveries/${openingId}/conflict`, {}).expect(200);
    await owner.post(`/recoveries/${openingId}/conflict`, {}).expect(200);
    expect(await detail(openingId)).toMatchObject({ status: 'CLOSED', closeReason: 'The time is no longer free' });
    expect((await h.receipt(receipt)).body.state).toBe('UNAVAILABLE');
    expect(await h.db.reservation.count({ where: { kind: 'HOLD', businessId: h.demoId } })).toBe(0);
    expect(await h.db.delivery.count({ where: { openingId, kind: 'CONFLICT' } })).toBe(1);
  });
  it('blocks a manual booking on a held time', async () => {
    await held();
    const taken = await h.appointment('Piumi Sen');
    const customer = await h.db.customer.findFirstOrThrow({ where: { name: 'Pavan Kumar', businessId: h.demoId } });
    const body = { staffId: taken.staffId, serviceId: taken.serviceId, customerId: customer.id, startsAt: '2026-12-30T16:00:00+05:30' };
    expect((await owner.post('/appointments', body).expect(409)).body.code).toBe('SLOT_HELD');
    expect((await owner.post('/appointments', { ...body, withdrawOffer: true }).expect(409)).body.code).toBe('SLOT_HELD');
  });
  it('withdraws the offer only when staff choose to book over it', async () => {
    const { openingId } = await h.openSlot(owner);
    const token = await h.tokenFor(owner, 'Amaya Jayasuriya');
    const like = await h.appointment('Piumi Sen');
    const customer = await h.db.customer.findFirstOrThrow({ where: { name: 'Pavan Kumar', businessId: h.demoId } });
    const body = { staffId: like.staffId, serviceId: like.serviceId, customerId: customer.id, startsAt: '2026-12-30T16:00:00+05:30' };
    expect((await owner.post('/appointments', body).expect(409)).body.code).toBe('OPENING_ACTIVE');
    await owner.post('/appointments', { ...body, withdrawOffer: true }).expect(201);
    expect((await h.customer(token).accept().expect(410)).body.code).toBe('OFFER_WITHDRAWN');
    expect((await detail(openingId)).closeReason).toBe('Staff booked this time directly');
  });
  it('takes back an offer when the person is paused', async () => {
    const { openingId } = await h.openSlot(owner);
    const token = await h.tokenFor(owner, 'Amaya Jayasuriya');
    const entry = await h.db.waitlistEntry.findFirstOrThrow({ where: { customer: { name: 'Amaya Jayasuriya' }, businessId: h.demoId } });
    await owner.post(`/waitlist/${entry.id}/status`, { action: 'PAUSE' }).expect(200);
    expect((await h.customer(token).view()).body.state).toBe('WITHDRAWN');
    expect((await detail(openingId)).customerName).toBe('Sithu Fernando');
  });
  it('gives one person one open offer at a time', async () => {
    await h.openSlot(owner);
    const { id } = await h.appointment('Piumi Sen');
    const other = (await owner.post(`/appointments/${id}/cancel`, { findReplacement: true }).expect(200)).body.openingId;
    const view = await detail(other);
    expect(view.customerName).toBe('Sithu Fernando');
    expect(view.candidates[0]).toMatchObject({ customerName: 'Amaya Jayasuriya', code: 'OPEN_OFFER' });
  });
});

describe('delivery', () => {
  it('retries a failed message and sends it once', async () => {
    h.channel.failures = 1;
    const { openingId } = await h.openSlot(owner);
    const pending = await h.db.delivery.findFirstOrThrow({ where: { openingId } });
    expect(pending).toMatchObject({ status: 'PENDING', attempts: 1, lastError: 'Simulated outage' });
    expect((await owner.get('/demo/inbox')).body.actionable).toBe(0);
    await h.db.delivery.update({ where: { id: pending.id }, data: { nextAttemptAt: new Date(0) } });
    await h.recovery.announce(h.demoId);
    await h.recovery.announce(h.demoId);
    expect(await h.db.delivery.findUniqueOrThrow({ where: { id: pending.id } })).toMatchObject({ status: 'CAPTURED', sentAt: null, attempts: 2 });
    expect(h.channel.sent.filter((m) => m.id === pending.id)).toHaveLength(1);
  });
  it('gives up after five attempts and says so', async () => {
    h.channel.failures = 99;
    const { openingId } = await h.openSlot(owner);
    for (let i = 0; i < 6; i++) {
      await h.db.delivery.updateMany({ where: { openingId }, data: { nextAttemptAt: new Date(0) } });
      await h.recovery.announce(h.demoId);
    }
    expect(await h.db.delivery.findFirstOrThrow({ where: { openingId } })).toMatchObject({ status: 'FAILED', attempts: 5 });
  });
});
