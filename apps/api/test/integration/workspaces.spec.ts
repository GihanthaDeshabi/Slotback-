import { createHash } from 'node:crypto';
import { DateTime } from 'luxon';
import { io } from 'socket.io-client';
import request from 'supertest';
import { LinkTokens } from '../../src/core/tokens';
import { PRACTICE } from '../../src/demo/practice';
import { seedIfMissing } from '../../src/demo/seed';
import { Harness, PASSWORD } from '../harness';

type Client = Awaited<ReturnType<Harness['owner']>>;
interface Workspace { slug: string; id: string; owner: Client; staff: Client; person: string }

/** One recovery per practice business. `offers` lists who is asked, in order; the last one accepts. */
const JOURNEYS = [
  { slug: 'palm-and-pine', owner: 'maya@palmandpine.example', staff: 'ruvi@palmandpine.example', cancel: 'Ishan Cooray', offers: ['Amaya Jayasuriya', 'Sithu Fernando'], answer: 'expire', skipped: { 'Nimal Rathnayake': 'DURATION' }, before: 750_000, price: 300_000 },
  { slug: 'coast-movement', owner: 'isla@coastmovement.example', staff: 'remy@coastmovement.example', cancel: 'Owen Hale', offers: ['Sanjay Brook'], answer: 'accept', skipped: { 'Elin Moreau': 'TIME', 'Kaveh Lindo': 'STAFF' }, before: 0, price: 450_000 },
  { slug: 'bright-path', owner: 'nadia@brightpath.example', staff: 'eli@brightpath.example', cancel: 'Hugo Penn', offers: ['Theo Ahlgren'], answer: 'accept', skipped: { 'Noor Castell': 'STAFF' }, before: 0, price: 250_000 },
  { slug: 'harbour-auto', owner: 'gwen@harbourauto.example', staff: 'caleb@harbourauto.example', cancel: 'Silas Brandt', offers: ['Freya Nolan'], answer: 'accept', skipped: { 'Marek Doyle': 'SERVICE' }, before: 0, price: 500_000 },
  { slug: 'bay-dental', owner: 'orla@baydental.example', staff: 'tomas@baydental.example', cancel: 'Greta Voss', offers: ['Zadie Holt', 'Lina Farrow'], answer: 'decline', skipped: { 'Emil Thorne': 'NOTICE' }, before: 0, price: 350_000 },
] as const;

const h = new Harness();
const http = () => request(h.app.getHttpServer());
const spaces: Workspace[] = [];
const space = (slug: string) => spaces.find((s) => s.slug === slug)!;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const sales = async (c: Client) => (await c.get('/overview').expect(200)).body.metrics.sales.valueMinor as number;
const register = (studioName: string, email: string, extra: object = {}) =>
  http().post('/api/auth/register').send({ studioName, type: 'OTHER', city: 'Testville', name: 'Test Owner', email, password: PASSWORD, ...extra });
const refused = async (work: Promise<unknown>) => work.then(() => 'accepted', (e: Error) => (/foreign key|violates|P2003/i.test(e.message) ? 'refused' : `other: ${e.message}`));

const TABLES = ['Staff', 'Service', 'StaffHours', 'StaffService', 'DiaryBlock', 'Customer', 'Appointment', 'Reservation', 'WaitlistEntry', 'Opening', 'CandidateDecision', 'Offer', 'Hold', 'Delivery', 'AuditEvent', 'Membership'];
/** One hash over every row a business owns. Any change by anyone changes it. */
async function fingerprint(businessId: string) {
  const parts: unknown[] = [await h.db.business.findUnique({ where: { id: businessId } }), await h.db.demoClock.findUnique({ where: { businessId } })];
  for (const table of TABLES) {
    parts.push(await h.db.$queryRawUnsafe(`SELECT md5(coalesce(string_agg(to_jsonb(t)::text, '|' ORDER BY to_jsonb(t)::text), '')) AS h FROM "${table}" t WHERE "businessId" = $1::uuid`, businessId));
  }
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}

beforeAll(async () => {
  await h.start();
  await seedIfMissing(h.db, PASSWORD, true);
  for (const j of JOURNEYS) {
    const { id } = await h.db.business.findUniqueOrThrow({ where: { slug: j.slug } });
    spaces.push({ slug: j.slug, id, owner: await h.login(j.owner), staff: await h.login(j.staff), person: j.cancel });
  }
});
afterAll(() => h.stop());

describe('five practice businesses', () => {
  it.each(JOURNEYS)('$slug recovers a cancelled visit, and nothing changes anywhere else', async (j) => {
    const { id: businessId, owner, staff } = space(j.slug);
    const others = spaces.filter((s) => s.slug !== j.slug);
    const before = await Promise.all(others.map((s) => fingerprint(s.id)));
    expect(await sales(owner)).toBe(j.before);

    const visit = await h.db.appointment.findFirstOrThrow({ where: { businessId, customer: { name: j.cancel }, status: 'BOOKED' }, orderBy: { startsAt: 'asc' } });
    const { openingId } = (await staff.post(`/appointments/${visit.id}/cancel`, { findReplacement: true }).expect(200)).body as { openingId: string };
    for (const name of j.offers.slice(0, -1)) {
      const token = await h.tokenFor(staff, name);
      if (j.answer === 'decline') await h.customer(token).decline().expect(200);
      else await staff.post('/demo/clock', { action: 'ADVANCE', minutes: 10 }).expect(200);
      expect((await h.customer(token).view()).body.state).toBe(j.answer === 'decline' ? 'DECLINED' : 'EXPIRED');
    }
    const token = await h.tokenFor(staff, j.offers.at(-1)!);
    const { receipt } = (await h.customer(token).accept().expect(200)).body as { receipt: string };
    expect((await h.receipt(receipt)).body.state).toBe('PENDING');

    const detail = (await owner.get(`/recoveries/${openingId}`).expect(200)).body as { candidates: { customerName: string; offered: boolean; code: string }[] };
    expect(detail.candidates.filter((c) => c.offered).map((c) => c.customerName)).toEqual([...j.offers]);
    for (const [name, code] of Object.entries(j.skipped)) expect(detail.candidates).toContainEqual(expect.objectContaining({ customerName: name, offered: false, code }));

    const { appointmentId } = (await staff.post(`/recoveries/${openingId}/confirm`).expect(200)).body as { appointmentId: string };
    expect(await sales(owner)).toBe(j.before);
    await staff.post('/demo/clock', { action: 'VISIT_END' }).expect(200);
    for (let i = 0; i < 2; i++) await staff.post(`/appointments/${appointmentId}/outcome`, { outcome: 'ATTENDED', paid: true }).expect(200);
    expect(await sales(owner)).toBe(j.before + j.price);

    // Local capture is never reported as a real delivery.
    const deliveries = await h.db.delivery.findMany({ where: { businessId, openingId } });
    expect(new Set(deliveries.map((d) => `${d.status} ${d.sentAt}`))).toEqual(new Set(['CAPTURED null']));
    expect(await Promise.all(others.map((s) => fingerprint(s.id)))).toEqual(before);
  });

  it('replays one workspace without touching the other four', async () => {
    const others = spaces.filter((s) => s.slug !== 'bay-dental');
    const before = await Promise.all(others.map((s) => fingerprint(s.id)));
    await space('bay-dental').staff.post('/demo/reset', { confirm: 'RESET' }).expect(403);
    await space('bay-dental').owner.post('/demo/reset', { confirm: 'RESET' }).expect(200);
    expect(await sales(space('bay-dental').owner)).toBe(0);
    expect(await h.db.appointment.count({ where: { businessId: space('bay-dental').id, status: 'BOOKED' } })).toBe(PRACTICE.at(-1)!.visits.length);
    expect(await Promise.all(others.map((s) => fingerprint(s.id)))).toEqual(before);
    // Running the setup again adds nothing and keeps everything.
    expect(await seedIfMissing(h.db, PASSWORD, true)).toEqual([]);
  });

  it('books the same instant, service name and phone number in all five', async () => {
    for (const { owner, slug } of spaces) {
      const services = (await owner.post('/services', { name: 'Consultation', durationMin: 30, priceMinor: 100_000 }).expect(201)).body as { id: string; name: string }[];
      const serviceId = services.find((s) => s.name === 'Consultation')!.id;
      const hours = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, startMin: 540, endMin: 1080 }));
      const staff = (await owner.post('/staff', { name: 'Extra Provider', serviceIds: [serviceId], hours }).expect(201)).body as { id: string; name: string }[];
      const customer = (await owner.post('/customers', { name: 'Shared Contact', phone: '+94711111111' }).expect(201)).body as { id: string };
      await owner.post('/appointments', { staffId: staff.find((s) => s.name === 'Extra Provider')!.id, serviceId, customerId: customer.id, startsAt: '2027-01-02T10:00:00+05:30' }).expect(201);
      await http().post(`/api/public/studios/${slug}/waitlist`).send({ serviceId, dateFrom: '2027-01-02', dateTo: '2027-01-04', timeFromMin: 540, timeToMin: 1080, minNoticeMinutes: 60, contact: 'SMS', name: 'Shared Contact', phone: '+94711111111', consent: true }).expect(201);
    }
    // Opting out of one business leaves the other four alone.
    const rows = await h.db.waitlistEntry.findMany({ where: { customer: { phone: '+94711111111' } } });
    expect(rows).toHaveLength(5);
    const mine = rows.find((r) => r.businessId === spaces[0]!.id)!;
    await spaces[0]!.staff.post(`/waitlist/${mine.id}/status`, { action: 'LEAVE' }).expect(200);
    expect(await h.db.waitlistEntry.count({ where: { customer: { phone: '+94711111111' }, status: 'ACTIVE' } })).toBe(4);
  });
});

describe('isolation between businesses', () => {
  it('refuses every route that takes an ID of another business, and changes nothing', async () => {
    const ids = await Promise.all(spaces.map(async (s) => ({
      ...s,
      appointment: (await h.db.appointment.findFirstOrThrow({ where: { businessId: s.id, status: 'BOOKED' } })).id,
      opening: (await h.db.opening.findFirst({ where: { businessId: s.id } }))?.id ?? s.id,
      message: (await h.db.delivery.findFirst({ where: { businessId: s.id } }))?.id ?? s.id,
      customer: (await h.db.customer.findFirstOrThrow({ where: { businessId: s.id } })).id,
      entry: (await h.db.waitlistEntry.findFirstOrThrow({ where: { businessId: s.id, status: 'ACTIVE' } })).id,
      provider: (await h.db.staff.findFirstOrThrow({ where: { businessId: s.id } })).id,
      service: (await h.db.service.findFirstOrThrow({ where: { businessId: s.id } })).id,
      member: (await h.db.membership.findFirstOrThrow({ where: { businessId: s.id, role: 'STAFF' } })).id,
    })));
    const before = await Promise.all(spaces.map((s) => fingerprint(s.id)));
    const wrong: string[] = [];
    let attempts = 0;
    for (const a of ids) for (const v of ids) {
      if (a === v) continue;
      const c = a.owner;
      const mine = { staffId: a.provider, serviceId: a.service, customerId: a.customer, startsAt: '2027-01-03T10:00:00+05:30' };
      const wish = { serviceId: a.service, customerId: a.customer, dateFrom: '2027-01-02', dateTo: '2027-01-04', timeFromMin: 540, timeToMin: 1080, minNoticeMinutes: 60, contact: 'SMS', consent: true };
      const tries: [string, () => ReturnType<Client['get']>][] = [
        ['read booking', () => c.get(`/appointments/${v.appointment}`)], ['edit booking', () => c.patch(`/appointments/${v.appointment}`, { version: 1, notes: 'x' })],
        ['cancel booking', () => c.post(`/appointments/${v.appointment}/cancel`, { findReplacement: true })], ['outcome', () => c.post(`/appointments/${v.appointment}/outcome`, { outcome: 'ATTENDED', paid: true })],
        ['read recovery', () => c.get(`/recoveries/${v.opening}`)], ...['confirm', 'conflict', 'search', 'close'].map((x): [string, () => ReturnType<Client['get']>] => [x, () => c.post(`/recoveries/${v.opening}/${x}`, {})]),
        ['open message', () => c.post(`/demo/inbox/${v.message}/link`)], ['practice clash', () => c.post('/demo/clash', { recoveryId: v.opening })],
        ['read customer', () => c.get(`/customers/${v.customer}`)], ['edit customer', () => c.patch(`/customers/${v.customer}`, { name: 'Taken' })], ['delete customer', () => c.del(`/customers/${v.customer}`)],
        ['edit waitlist', () => c.patch(`/waitlist/${v.entry}`, { minNoticeMinutes: 5 })], ['waitlist status', () => c.post(`/waitlist/${v.entry}/status`, { action: 'LEAVE' })],
        ['edit provider', () => c.patch(`/staff/${v.provider}`, { name: 'Taken', serviceIds: [], hours: [] })], ['archive provider', () => c.del(`/staff/${v.provider}`)],
        ['edit service', () => c.patch(`/services/${v.service}`, { name: 'Taken', durationMin: 30, priceMinor: 1 })], ['archive service', () => c.del(`/services/${v.service}`)],
        ['remove member', () => c.del(`/auth/members/${v.member}`)],
        ['book their provider', () => c.post('/appointments', { ...mine, staffId: v.provider })], ['book their service', () => c.post('/appointments', { ...mine, serviceId: v.service })], ['book their customer', () => c.post('/appointments', { ...mine, customerId: v.customer })],
        ['wait as their customer', () => c.post('/waitlist', { ...wish, customerId: v.customer })], ['wait for their service', () => c.post('/waitlist', { ...wish, serviceId: v.service })],
        ['block their provider', () => c.post('/availability/blocks', { staffId: v.provider, startsAt: mine.startsAt, minutes: 30, label: 'x' })],
        ['business in the body', () => c.post('/customers', { name: 'Injected', businessId: v.id })],
      ];
      for (const [name, send] of tries) {
        const { status } = await send();
        attempts++;
        if (status < 400 || status >= 500) wrong.push(`${a.slug} -> ${v.slug}: ${name} gave ${status}`);
      }
    }
    console.log(`cross-business attempts: ${attempts}`);
    expect(wrong).toEqual([]);
    expect(await Promise.all(spaces.map((s) => fingerprint(s.id)))).toEqual(before);
  });

  it('PostgreSQL itself refuses a link between two businesses', async () => {
    const [a, b] = [space('palm-and-pine'), space('coast-movement')];
    const mine = await h.db.opening.findFirstOrThrow({ where: { businessId: a.id, status: 'FILLED', deliveries: { some: {} } } });
    const theirs = { opening: await h.db.opening.findFirstOrThrow({ where: { businessId: b.id } }), entry: await h.db.waitlistEntry.findFirstOrThrow({ where: { businessId: b.id } }), visit: await h.db.appointment.findFirstOrThrow({ where: { businessId: b.id } }), customer: await h.db.customer.findFirstOrThrow({ where: { businessId: b.id } }) };
    const offer = await h.db.offer.findFirstOrThrow({ where: { openingId: mine.id } });
    const visit = await h.db.appointment.findFirstOrThrow({ where: { openingId: mine.id } });
    const event = await h.db.auditEvent.findFirstOrThrow({ where: { openingId: mine.id } });
    const message = await h.db.delivery.findFirstOrThrow({ where: { openingId: mine.id } });
    const decision = await h.db.candidateDecision.findFirstOrThrow({ where: { openingId: mine.id } });
    const set = (table: string, column: string, value: string, id: string) => h.db.$executeRawUnsafe(`UPDATE "${table}" SET "${column}" = $1::uuid WHERE "id" = $2::uuid`, value, id);
    const results = {
      'opening -> booking': await refused(set('Opening', 'originalAppointmentId', theirs.visit.id, mine.id)),
      'offer -> waitlist entry': await refused(set('Offer', 'entryId', theirs.entry.id, offer.id)),
      'booking -> opening': await refused(set('Appointment', 'openingId', theirs.opening.id, visit.id)),
      'booking -> customer': await refused(set('Appointment', 'customerId', theirs.customer.id, visit.id)),
      'message -> opening': await refused(set('Delivery', 'openingId', theirs.opening.id, message.id)),
      'decision -> waitlist entry': await refused(set('CandidateDecision', 'entryId', theirs.entry.id, decision.id)),
      'audit event -> opening': await refused(set('AuditEvent', 'openingId', theirs.opening.id, event.id)),
    };
    expect(new Set(Object.values(results))).toEqual(new Set(['refused']));
  });

  it('sends live updates to one business only, and stops them at sign-out', async () => {
    const connect = (c: Client) => io(h.url, { transports: ['websocket'], reconnection: false, extraHeaders: { cookie: c.cookie } });
    const visitor = await h.login('tomas@baydental.example');
    const sockets = [...spaces.map((s) => connect(s.owner)), connect(visitor)];
    const heard = sockets.map(() => 0);
    sockets.forEach((s, i) => s.on('changed', () => heard[i]!++));
    await Promise.all(sockets.map((s) => new Promise((resolve) => s.on('ready', () => resolve(null)))));

    await space('bay-dental').owner.post('/customers', { name: 'Quiet Person' }).expect(201);
    await wait(250);
    expect(heard.map((n) => n > 0)).toEqual([false, false, false, false, true, true]);

    const closed = new Promise((resolve) => sockets[5]!.on('disconnect', resolve));
    await visitor.post('/auth/logout').expect((r) => { if (r.status >= 300) throw new Error(String(r.status)); });
    await closed;
    const last = heard[5];
    await space('bay-dental').owner.post('/customers', { name: 'After Sign-out' }).expect(201);
    await wait(250);
    expect(heard[5]).toBe(last);
    expect(sockets[4]!.connected).toBe(true);
    sockets.forEach((s) => s.close());
  });
});

describe('a new business', () => {
  it('starts empty and is not a practice workspace', async () => {
    await register('Fresh Start', 'owner@fresh.example', { type: 'TUTORING' }).expect(201);
    const c = await h.login('owner@fresh.example');
    expect((await c.get('/auth/me')).body.studio).toMatchObject({ type: 'TUTORING', isDemo: false });
    for (const path of ['/customers', '/waitlist', '/recoveries']) expect((await c.get(path).expect(200)).body.total).toBe(0);
    expect(await sales(c)).toBe(0);
    expect((await c.get('/demo/inbox')).status).toBe(403);
    expect((await c.post('/demo/clock', { action: 'RUN' })).status).toBe(403);
  });

  it('gets a free public address, also when names collide at the same moment', async () => {
    await register('Opal 2', 'a@opal.example').expect(201);
    await register('Opal', 'b@opal.example').expect(201);
    await register('Opal', 'c@opal.example').expect(201);
    const twins = await Promise.all([1, 2, 3, 4, 5].map((n) => register('Twin Rooms', `t${n}@twin.example`)));
    expect(twins.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
    const slugs = async (start: string) => (await h.db.business.findMany({ where: { slug: { startsWith: start } }, orderBy: { slug: 'asc' } })).map((b) => b.slug);
    expect(await slugs('opal')).toEqual(['opal', 'opal-2', 'opal-3']);
    expect(await slugs('twin')).toEqual(['twin-rooms', 'twin-rooms-2', 'twin-rooms-3', 'twin-rooms-4', 'twin-rooms-5']);
    // Renaming keeps the link people already have.
    const c = await h.login('b@opal.example');
    expect((await c.patch('/studio', { name: 'Opal Rooms' }).expect(200)).body.slug).toBe('opal');
  });

  it('keeps prices in the smallest unit of its currency, in its own time zone', async () => {
    await register('Tokyo Desk', 'owner@tokyo.example', { currency: 'JPY', timezone: 'Asia/Tokyo' }).expect(201);
    const c = await h.login('owner@tokyo.example');
    await c.patch('/studio', { currency: 'KWD' }).expect(200);
    await c.patch('/studio', { currency: 'JPY' }).expect(200);
    await c.post('/services', { name: 'Session', durationMin: 60, priceMinor: 8000 }).expect(201);
    expect((await c.patch('/studio', { currency: 'LKR' }).expect(400)).body.fields.currency).toMatch(/cannot change/);
    expect((await register('Odd Money', 'owner@odd.example', { currency: 'XAU' }).expect(400)).body.fields.currency).toMatch(/supported/i);
    // 23:30 UTC on the 2nd is already the morning of the 3rd in Tokyo.
    const serviceId = ((await c.get('/services')).body as { id: string }[])[0]!.id;
    const staff = (await c.post('/staff', { name: 'Desk', serviceIds: [serviceId], hours: [{ weekday: 7, startMin: 480, endMin: 600 }] }).expect(201)).body as { id: string }[];
    const { times } = (await c.get(`/availability?staffId=${staff[0]!.id}&serviceId=${serviceId}&date=2027-01-03`).expect(200)).body as { times: { startsAt: string }[] };
    expect(times.map((t) => t.startsAt)).toEqual(['2027-01-02T23:00:00.000Z', '2027-01-02T23:15:00.000Z', '2027-01-02T23:30:00.000Z', '2027-01-02T23:45:00.000Z', '2027-01-03T00:00:00.000Z']);
  });
});

describe('breaks and buffers', () => {
  const DAY = '2026-12-30';
  const local = (time: string) => `${DAY}T${time}:00+05:30`;
  let c: Client; let staffId: string; let serviceId: string; let customers: string[]; let businessId: string;
  beforeAll(async () => {
    c = space('coast-movement').owner;
    businessId = space('coast-movement').id;
    await c.post('/demo/reset', { confirm: 'RESET' }).expect(200);
    staffId = (await h.db.staff.findFirstOrThrow({ where: { businessId, name: 'Tarin Vale' } })).id;
    serviceId = (await h.db.service.findFirstOrThrow({ where: { businessId, name: 'Physiotherapy appointment' } })).id;
    customers = (await h.db.customer.findMany({ where: { businessId, name: { in: ['Dana Whitlow', 'Jonas Reed'] } }, orderBy: { name: 'asc' } })).map((x) => x.id);
  });
  const book = (time: string, n = 0) => c.post('/appointments', { staffId, serviceId, customerId: customers[n], startsAt: local(time) });

  it('offers only times where the visit and its buffer fit', async () => {
    // 9:30-10:30 is booked and needs 15 minutes; lunch starts at noon; 2:00-3:15 is booked.
    const { times } = (await c.get(`/availability?staffId=${staffId}&serviceId=${serviceId}&date=${DAY}`).expect(200)).body as { times: { startsAt: string }[] };
    expect(times.map((t) => DateTime.fromISO(t.startsAt, { zone: 'Asia/Colombo' }).toFormat('HH:mm'))).toEqual(['10:45', '15:15', '15:30', '15:45']);
  });
  it('refuses a visit inside the buffer, across lunch, or whose own buffer hits the next visit', async () => {
    expect((await book('10:30').expect(409)).body).toMatchObject({ code: 'SLOT_TAKEN', message: expect.stringMatching(/15 minutes to prepare/) });
    expect((await book('11:00').expect(409)).body).toMatchObject({ code: 'OUTSIDE_HOURS', message: expect.stringMatching(/needs 15 minutes afterwards/) });
    expect((await book('13:00').expect(409)).body.code).toBe('SLOT_TAKEN');
    await book('10:45').expect(201);
  });
  it('keeps the buffer when a visit moves, and in the database itself', async () => {
    const visit = await h.db.appointment.findFirstOrThrow({ where: { businessId, startsAt: new Date(local('10:45')) } });
    await c.patch(`/appointments/${visit.id}`, { version: visit.version, startsAt: local('15:00') }).expect(409);
    await c.patch(`/appointments/${visit.id}`, { version: visit.version, startsAt: local('15:15') }).expect(200);
    const row = await h.db.reservation.findFirstOrThrow({ where: { appointmentId: visit.id } });
    expect([row.endsAt, row.busyUntil]).toEqual([new Date(local('16:15')), new Date(local('16:30'))]);
    await expect(h.db.reservation.update({ where: { id: row.id }, data: { startsAt: new Date(local('15:10')) } })).rejects.toThrow(/reservation_no_staff_overlap/);
  });
  it('carries the buffer through an opening, a hold and the confirmed booking', async () => {
    const visit = await h.db.appointment.findFirstOrThrow({ where: { businessId, customer: { name: 'Owen Hale' } } });
    const { openingId } = (await c.post(`/appointments/${visit.id}/cancel`, { findReplacement: true }).expect(200)).body as { openingId: string };
    await h.customer(await h.tokenFor(c, 'Sanjay Brook')).accept().expect(200);
    const until = () => h.db.reservation.findFirstOrThrow({ where: { businessId, startsAt: new Date(local('14:00')) } });
    expect(await until()).toMatchObject({ kind: 'HOLD', busyUntil: new Date(local('15:15')) });
    await c.post(`/recoveries/${openingId}/confirm`).expect(200);
    expect(await until()).toMatchObject({ kind: 'APPOINTMENT', busyUntil: new Date(local('15:15')) });
  });
});

describe('the real clock', () => {
  it('ends an unanswered offer after real seconds, before any job has run', async () => {
    const c = await h.login('owner@fresh.example');
    const me = (await c.get('/auth/me')).body as { studio: { id: string } };
    await c.patch('/studio', { offerMinutes: 1, minNoticeMinutes: 0, quietStartMin: 0, quietEndMin: 0 }).expect(200);
    const services = (await c.post('/services', { name: 'Lesson', durationMin: 30, priceMinor: 1000 }).expect(201)).body as { id: string }[];
    const hours = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, startMin: 0, endMin: 1440 }));
    const staff = (await c.post('/staff', { name: 'Tutor', serviceIds: [services[0]!.id], hours }).expect(201)).body as { id: string }[];
    const [first, second] = [(await c.post('/customers', { name: 'First Person' })).body.id, (await c.post('/customers', { name: 'Second Person' })).body.id];
    const today = DateTime.now().setZone('Asia/Colombo');
    // Offers never outlive the start of the visit, so a visit three seconds away gives a three-second offer.
    const startsAt = new Date(Date.now() + 3000);
    const visit = (await c.post('/appointments', { staffId: staff[0]!.id, serviceId: services[0]!.id, customerId: first, startsAt: startsAt.toISOString() }).expect(201)).body as { id: string };
    await c.post('/waitlist', { serviceId: services[0]!.id, customerId: second, dateFrom: today.toISODate(), dateTo: today.plus({ days: 1 }).toISODate(), timeFromMin: 0, timeToMin: 1440, minNoticeMinutes: 0, contact: 'SMS', consent: true }).expect(201);
    const { openingId } = (await c.post(`/appointments/${visit.id}/cancel`, { findReplacement: true }).expect(200)).body as { openingId: string };
    const offer = await h.db.offer.findFirstOrThrow({ where: { openingId }, include: { delivery: true } });
    expect(offer.expiresAt).toEqual(startsAt);
    const token = h.app.get(LinkTokens).offer(offer.delivery!.id, offer.expiresAt);
    expect((await h.customer(token).view().expect(200)).body.state).toBe('OPEN');
    await wait(startsAt.getTime() - Date.now() + 20);
    expect((await h.customer(token).accept().expect(410)).body.code).toBe('OFFER_EXPIRED');
    expect(await h.recovery.processDue(me.studio.id)).toBe(1);
    expect(await h.recovery.processDue(me.studio.id)).toBe(0);
    expect((await h.db.offer.findUniqueOrThrow({ where: { id: offer.id } })).status).toBe('EXPIRED');
    expect(await h.db.reservation.count({ where: { businessId: me.studio.id } })).toBe(0);
  });
});
