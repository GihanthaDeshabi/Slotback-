import request from 'supertest';
import { io } from 'socket.io-client';
import { Harness, PASSWORD } from '../harness';
import { AppConfig } from '../../src/core/config';
import { Database } from '../../src/core/database';
import { at } from '../../src/core/time';

type Client = Awaited<ReturnType<Harness['owner']>>;
const h = new Harness();
let owner: Client;
let receptionist: Client;
let outsider: Client;
beforeAll(async () => { await h.start(); [owner, receptionist, outsider] = await Promise.all([h.owner(), h.receptionist(), h.outsider()]); });
beforeEach(() => h.reset());
afterAll(() => h.stop());
const http = () => request(h.app.getHttpServer());

describe('sessions', () => {
  it('needs a session, and logout revokes it on the server', async () => {
    await http().get('/api/overview').expect(401);
    const visitor = await h.owner();
    await visitor.get('/overview').expect(200);
    await visitor.post('/auth/logout').expect(200);
    await visitor.get('/overview').expect(401);
  });
  it('sets an HTTP-only, same-site cookie and hides whether an email exists', async () => {
    const good = await http().post('/api/auth/login').send({ email: 'maya@palmandpine.example', password: PASSWORD }).expect(200);
    expect((good.headers['set-cookie'] as unknown as string[])[0]).toMatch(/HttpOnly.*SameSite=Lax/);
    const [wrong, unknown] = await Promise.all([
      http().post('/api/auth/login').send({ email: 'maya@palmandpine.example', password: 'nope' }), http().post('/api/auth/login').send({ email: 'nobody@x.example', password: 'nope' }),
    ]);
    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect(wrong.body).toEqual(unknown.body);
  });
  it('refuses changes without the CSRF token or from another origin', async () => {
    const body = { name: 'Casey Test' };
    expect((await http().post('/api/customers').set('Cookie', owner.cookie).send(body).expect(403)).body.code).toBe('BAD_CSRF_TOKEN');
    expect((await owner.post('/customers', body).set('Origin', 'http://evil.example').expect(403)).body.code).toBe('BAD_ORIGIN');
    await owner.post('/customers', body).set('Origin', 'http://localhost:3000').expect(201);
  });
  it('lets Swagger UI make changes in practice mode only', async () => {
    const config = h.app.get(AppConfig);
    const swagger = `http://localhost:${config.apiPort}`;
    await owner.post('/customers', { name: 'Casey Docs' }).set('Origin', swagger).expect(201);
    expect((await http().post('/api/customers').set('Cookie', owner.cookie).set('Origin', swagger).send({ name: 'Casey Docs' }).expect(403)).body.code).toBe('BAD_CSRF_TOKEN');
    jest.replaceProperty(config, 'docsOrigin', null);
    expect((await owner.post('/customers', { name: 'Casey Docs' }).set('Origin', swagger).expect(403)).body.code).toBe('BAD_ORIGIN');
    jest.restoreAllMocks();
  });
  it('changes a password only with the current one, and ends the other sessions', async () => {
    const [here, elsewhere] = await Promise.all([h.receptionist(), h.receptionist()]);
    const next = 'another-long-password';
    expect((await here.patch('/auth/me', { currentPassword: 'wrong-password', newPassword: next }).expect(400)).body.fields).toHaveProperty('currentPassword');
    await elsewhere.get('/overview').expect(200);
    await here.patch('/auth/me', { currentPassword: PASSWORD, newPassword: next }).expect(200);
    await here.get('/overview').expect(200);
    await elsewhere.get('/overview').expect(401);
    await http().post('/api/auth/login').send({ email: 'ruvi@palmandpine.example', password: PASSWORD }).expect(401);
    await here.patch('/auth/me', { currentPassword: next, newPassword: PASSWORD }).expect(200);
    receptionist = await h.receptionist();
  });
  it('reports a healthy service, and 503 when the database does not answer', async () => {
    expect((await http().get('/api/health').expect(200)).body).toMatchObject({ status: 'ok', database: 'ok' });
    const down = jest.spyOn(h.app.get(Database), '$queryRaw').mockRejectedValue(new Error('no connection'));
    expect((await http().get('/api/health').expect(503)).body.code).toBe('DATABASE_DOWN');
    down.mockRestore();
    await http().get('/api/health').expect(200);
  });
  it('registers a separate studio', async () => {
    const response = await http().post('/api/auth/register').send({ studioName: 'Tide Room', city: 'Mirissa', name: 'Noor Ode', email: 'noor@tide.example', password: 'a-long-password' }).expect(201);
    const cookie = (response.headers['set-cookie'] as unknown as string[])[0]!;
    const me = (await http().get('/api/auth/me').set('Cookie', cookie).expect(200)).body;
    expect(me).toMatchObject({ role: 'OWNER', studio: { slug: 'tide-room', isDemo: false } });
    expect((await http().get('/api/customers').set('Cookie', cookie).expect(200)).body.total).toBe(0);
  });
});

describe('roles and tenants', () => {
  it('keeps financial reports and settings for the owner', async () => {
    const service = { name: 'X-ray', durationMin: 30, priceMinor: 1 };
    await receptionist.get('/reports?from=2026-12-30&to=2026-12-30').expect(403);
    await receptionist.patch('/studio', { offerMinutes: 1 }).expect(403);
    await receptionist.post('/services', service).expect(403);
    await receptionist.get('/auth/members').expect(403);
    await receptionist.post('/demo/reset', { confirm: 'RESET' }).expect(403);
    expect((await receptionist.get('/overview').expect(200)).body.metrics.sales).toBeNull();
    await h.openSlot(receptionist);
  });
  it('hides one studio’s records from another', async () => {
    const { id, customerId, staffId } = await h.appointment('Thea Jay');
    const { openingId } = await h.openSlot(owner);
    const entry = await h.db.waitlistEntry.findFirstOrThrow({ where: { businessId: h.demoId } });
    const tries = [
      outsider.get(`/appointments/${id}`), outsider.post(`/appointments/${id}/cancel`, { findReplacement: true }), outsider.post(`/appointments/${id}/outcome`, { outcome: 'ATTENDED' }),
      outsider.get(`/recoveries/${openingId}`), outsider.post(`/recoveries/${openingId}/confirm`), outsider.post(`/recoveries/${openingId}/conflict`, {}), outsider.post(`/recoveries/${openingId}/close`),
      outsider.get(`/customers/${customerId}`), outsider.patch(`/customers/${customerId}`, { name: 'Changed' }), outsider.post(`/waitlist/${entry.id}/status`, { action: 'LEAVE' }), outsider.del(`/staff/${staffId}`),
    ];
    for (const attempt of await Promise.all(tries)) expect(attempt.status).toBe(404);
    expect((await outsider.get('/customers').expect(200)).body.total).toBe(2);
    expect((await outsider.get('/waitlist').expect(200)).body.total).toBe(0);
  });
  it('does not let one studio book with another’s staff', async () => {
    const theirs = await h.appointment('Thea Jay');
    const mine = await h.db.customer.findFirstOrThrow({ where: { businessId: h.secondId } });
    await outsider.post('/appointments', { staffId: theirs.staffId, serviceId: theirs.serviceId, customerId: mine.id, startsAt: '2027-06-01T10:00:00+05:30' }).expect(400);
  });
  it('limits demo tools to the demo studio', async () => {
    for (const call of [outsider.get('/demo/clock'), outsider.get('/demo/inbox'), outsider.post('/demo/clock', { action: 'RUN' }), outsider.post('/demo/reset', { confirm: 'RESET' })]) {
      expect((await call).body.code).toBe('DEMO_ONLY');
    }
  });
  it('resets only the demo studio', async () => {
    await outsider.post('/customers', { name: 'Stays Here' }).expect(201);
    await owner.post('/customers', { name: 'Goes Away' }).expect(201);
    await owner.post('/demo/reset', {}).expect(400);
    await owner.post('/demo/reset', { confirm: 'RESET' }).expect(200);
    expect(await h.db.customer.count({ where: { name: 'Stays Here' } })).toBe(1);
    expect(await h.db.customer.count({ where: { name: 'Goes Away' } })).toBe(0);
  });
  it('sends live updates only to signed-in members of the studio', async () => {
    const connect = (cookie?: string) => io(h.url, { transports: ['websocket'], reconnection: false, extraHeaders: cookie ? { cookie } : {} });
    const [mine, theirs, stranger] = [connect(owner.cookie), connect(outsider.cookie), connect()];
    const heard = { mine: 0, theirs: 0 };
    mine.on('changed', () => heard.mine++);
    theirs.on('changed', () => heard.theirs++);
    const refused = new Promise((resolve) => stranger.on('disconnect', resolve));
    await Promise.all([mine, theirs].map((s) => new Promise((resolve) => s.on('ready', () => resolve(null)))));
    await refused;
    await h.openSlot(owner);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(heard.mine).toBeGreaterThan(0);
    expect(heard.theirs).toBe(0);
    [mine, theirs, stranger].forEach((s) => s.close());
  });
});

describe('bookings', () => {
  const booking = async (startsAt: string, customerName = 'Pavan Kumar') => {
    const like = await h.appointment('Piumi Sen'); // Anu, 45-minute haircut, 3:00 pm
    const customer = await h.db.customer.findFirstOrThrow({ where: { name: customerName, businessId: h.demoId } });
    return { staffId: like.staffId, serviceId: like.serviceId, customerId: customer.id, startsAt };
  };
  it('allows back-to-back visits and refuses an overlap of one minute', async () => {
    expect((await owner.post('/appointments', await booking('2026-12-30T14:16:00+05:30')).expect(409)).body.code).toBe('SLOT_TAKEN');
    await owner.del(`/customers/${(await booking('x')).customerId}`).expect(200);
    await owner.post('/appointments', await booking('2026-12-31T11:00:00+05:30', 'Mira Tissera')).expect(201); // after Omar, 10 to 11
    await owner.post('/appointments', await booking('2026-12-31T09:15:00+05:30', 'Joel Costa')).expect(201); // ends at 10 exactly
  });
  it('checks hours, the past, the customer’s own diary and blocked time', async () => {
    expect((await owner.post('/appointments', await booking('2026-12-31T17:30:00+05:30')).expect(409)).body.code).toBe('OUTSIDE_HOURS');
    expect((await owner.post('/appointments', await booking('2026-12-30T12:00:00+05:30')).expect(400)).body.fields.startsAt).toBeDefined();
    expect((await owner.post('/appointments', await booking('2026-12-31T14:00:00+05:30', 'Leah Soysa')).expect(409)).body.code).toBe('CUSTOMER_BUSY');
    const { staffId } = await booking('x');
    await owner.post('/availability/blocks', { staffId, startsAt: '2026-12-31T15:00:00+05:30', minutes: 60, label: 'Training' }).expect(201);
    expect((await owner.post('/appointments', await booking('2026-12-31T15:30:00+05:30')).expect(409)).body.message).toContain('Training');
  });
  it('turns a double submit into one booking', async () => {
    const body = await booking('2026-12-31T13:00:00+05:30');
    const both = await Promise.all([1, 2, 3].map(() => owner.post('/appointments', body).set('Idempotency-Key', 'form-1')));
    expect(both.map((r) => r.status)).toEqual([201, 201, 201]);
    expect(new Set(both.map((r) => r.body.id)).size).toBe(1);
  });
  it('moves a visit, keeps its price and rejects a stale edit', async () => {
    const { id, version } = await h.appointment('Piumi Sen');
    const service = await h.db.service.findFirstOrThrow({ where: { name: 'Haircut', businessId: h.demoId } });
    await owner.patch(`/services/${service.id}`, { name: 'Haircut', durationMin: 45, priceMinor: 999_900 }).expect(200);
    const moved = (await owner.patch(`/appointments/${id}`, { version, startsAt: '2026-12-31T12:00:00+05:30' }).expect(200)).body;
    expect(moved).toMatchObject({ startsAt: '2026-12-31T06:30:00.000Z', priceMinor: 300_000 });
    expect((await owner.patch(`/appointments/${id}`, { version, notes: 'late' }).expect(409)).body.code).toBe('STALE');
  });
  it('offers only times that would pass', async () => {
    const { staffId, serviceId } = await booking('x');
    const { times } = (await owner.get(`/availability?staffId=${staffId}&serviceId=${serviceId}&date=2026-12-30`).expect(200)).body;
    expect(times).toEqual([]); // Anu's afternoon has no 45-minute gap on the quarter hour
    const tomorrow = (await owner.get(`/availability?staffId=${staffId}&serviceId=${serviceId}&date=2026-12-31`).expect(200)).body.times;
    expect(tomorrow[0].startsAt).toBe('2026-12-31T03:30:00.000Z');
    expect(tomorrow.map((t: { startsAt: string }) => t.startsAt)).not.toContain('2026-12-31T04:30:00.000Z');
  });
});

describe('waitlist', () => {
  const form = async () => ({
    serviceId: (await h.db.service.findFirstOrThrow({ where: { name: 'Haircut', businessId: h.demoId } })).id, dateFrom: '2026-12-30', dateTo: '2027-01-02',
    timeFromMin: 540, timeToMin: 1080, minNoticeMinutes: 60, contact: 'SMS', name: 'Gia Holm', phone: '+94 70 000 9999', consent: true,
  });
  it('accepts the public form once and needs consent', async () => {
    const path = '/api/public/studios/palm-and-pine/waitlist';
    const refused = await http().post(path).send({ ...(await form()), consent: false }).expect(400);
    expect(refused.body.fields.consent).toBeDefined();
    const [first, second] = [await http().post(path).send(await form()).expect(201), await http().post(path).send(await form()).expect(201)];
    expect(first.body).toEqual(second.body);
    const list = (await owner.get('/waitlist?status=ACTIVE&q=gia').expect(200)).body;
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({ position: 7, consentSource: 'Public waitlist form' });
  });
  it('validates dates and times', async () => {
    const path = '/api/public/studios/palm-and-pine/waitlist';
    const send = async (over: object) => (await http().post(path).send({ ...(await form()), ...over }).expect(400)).body.fields;
    expect(await send({ dateTo: '2026-12-29' })).toHaveProperty('dateTo');
    expect(await send({ timeFromMin: 1050 })).toHaveProperty('timeToMin');
    expect(await send({ phone: 'abc' })).toHaveProperty('phone');
    await http().post('/api/public/studios/nowhere/waitlist').send(await form()).expect(404);
  });
  it('the public studio page shows no customers', async () => {
    const body = JSON.stringify((await http().get('/api/public/studios/palm-and-pine').expect(200)).body);
    expect(body).not.toContain('Amaya');
    expect(body).not.toContain('@');
  });
});

describe('reports', () => {
  const report = async (query: string) => (await owner.get(`/reports?${query}`).expect(200)).body;
  it('adds up by day and by staff, and matches the overview', async () => {
    const week = await report('from=2026-12-24&to=2026-12-30');
    const sum = (key: string) => week.days.reduce((total: number, day: Record<string, number>) => total + day[key]!, 0);
    for (const key of ['cancellations', 'eligibleOpenings', 'confirmations', 'attendedReplacements', 'noShows', 'recoveredSalesMinor']) expect(sum(key)).toBe(week.totals[key]);
    const today = (await owner.get('/overview').expect(200)).body.metrics;
    expect(week.days.at(-1)).toMatchObject({ attendedReplacements: today.recovered.value, recoveredSalesMinor: today.sales.valueMinor });
    const { staff } = (await owner.get('/calendar?from=2026-12-30&to=2026-12-30')).body;
    const each = await Promise.all(staff.map((s: { id: string }) => report(`from=2026-12-24&to=2026-12-30&staffId=${s.id}`)));
    expect(each.reduce((total, r) => total + r.totals.recoveredSalesMinor, 0)).toBe(week.totals.recoveredSalesMinor);
  });
  it('has no rate on a day without openings', async () => {
    expect((await report('from=2027-01-10&to=2027-01-10')).totals).toMatchObject({ eligibleOpenings: 0, recoveryRate: null, recoveredSalesMinor: 0 });
  });
  it('does not count a customer’s own moved visit as recovered', async () => {
    const { openingId } = await h.openSlot(owner);
    const amaya = await h.db.customer.findFirstOrThrow({ where: { name: 'Amaya Jayasuriya', businessId: h.demoId } });
    const like = await h.appointment('Piumi Sen');
    const later = (await owner.post('/appointments', { staffId: like.staffId, serviceId: like.serviceId, customerId: amaya.id, startsAt: '2027-01-02T10:00:00+05:30' }).expect(201)).body;
    await h.customer(await h.tokenFor(owner, 'Amaya Jayasuriya')).accept().expect(200);
    const { appointmentId } = (await owner.post(`/recoveries/${openingId}/confirm`).expect(200)).body;
    await owner.post(`/appointments/${later.id}/cancel`, { findReplacement: false }).expect(200);
    await owner.post('/demo/clock', { action: 'VISIT_END' }).expect(200);
    await owner.post(`/appointments/${appointmentId}/outcome`, { outcome: 'ATTENDED', paid: true }).expect(200);
    expect((await report('from=2026-12-30&to=2026-12-30')).totals).toMatchObject({ movedVisits: 1, attendedReplacements: 2, recoveredSalesMinor: 750_000 });
  });
});

describe('database guards', () => {
  it('refuses an overlap even when application checks are bypassed', async () => {
    const taken = await h.db.reservation.findFirstOrThrow({ where: { businessId: h.demoId }, include: { appointment: true } });
    const other = await h.db.appointment.findFirstOrThrow({ where: { businessId: h.demoId, status: 'CANCELLED', reservation: null } });
    await expect(h.db.reservation.create({
      data: { businessId: taken.businessId, staffId: taken.staffId, customerId: other.customerId, kind: 'APPOINTMENT', appointmentId: other.id, startsAt: taken.startsAt, endsAt: taken.endsAt, busyUntil: taken.busyUntil },
    })).rejects.toThrow(/reservation_no_staff_overlap/);
  });
  it('refuses money on a visit that did not happen', async () => {
    const { id } = await h.appointment('Thea Jay');
    await expect(h.db.appointment.update({ where: { id }, data: { paidMinor: 1 } })).rejects.toThrow(/appointment_paid_only_when_attended/);
  });
  it('stores real instants, whatever time zone the server prefers', async () => {
    const [{ name }] = await h.db.$queryRaw<[{ name: string }]>`SELECT current_database()::text AS "name"`;
    await h.db.$executeRawUnsafe(`ALTER DATABASE "${name}" SET timezone TO 'America/New_York'`);
    // Only connections opened after the change see the new default.
    const later = new Database(new AppConfig());
    try {
      const { id } = await h.appointment('Piumi Sen');
      const startsAt = at('2026-12-30', 15 * 60, 'Asia/Colombo');
      const [row] = await later.$queryRaw<[{ seconds: number }]>`SELECT extract(epoch FROM "startsAt")::float8 AS "seconds" FROM "Appointment" WHERE "id" = ${id}::uuid`;
      expect(row.seconds * 1000).toBe(startsAt.getTime());
      expect((await later.appointment.findUniqueOrThrow({ where: { id } })).startsAt).toEqual(startsAt);
      const written = await later.diaryBlock.create({ data: { businessId: h.demoId, staffId: (await h.appointment('Piumi Sen')).staffId, startsAt, endsAt: at('2026-12-30', 16 * 60, 'Asia/Colombo'), label: 'Zone check' } });
      const [block] = await later.$queryRaw<[{ seconds: number }]>`SELECT extract(epoch FROM "startsAt")::float8 AS "seconds" FROM "DiaryBlock" WHERE "id" = ${written.id}::uuid`;
      expect(block.seconds * 1000).toBe(startsAt.getTime());
    } finally {
      await later.$disconnect();
      await h.db.$executeRawUnsafe(`ALTER DATABASE "${name}" RESET timezone`);
    }
  });
});
