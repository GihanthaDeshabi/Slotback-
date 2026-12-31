import { randomUUID } from 'node:crypto';
import { hashPassword } from '../auth/passwords';
import type { Database, Tx } from '../core/database';
import { addMinutes, at, shiftDate } from '../core/time';
import { fillPractice, PRACTICE, startClock } from './practice';
import type { ActorType, BusinessType, Prisma } from '../generated/prisma/client';

/** Fictional people and businesses only. */
export const DEMO_SLUG = 'palm-and-pine';
export const SECOND_SLUG = 'coral-and-comb';
export const DEMO_DATE = '2026-12-30';
const ZONE = 'Asia/Colombo';
export const DEMO_START = at(DEMO_DATE, 13 * 60, ZONE);

const SERVICES = {
  haircut: { name: 'Haircut', durationMin: 45, priceMinor: 300_000, color: 'blue' },
  cut: { name: 'Cut & style', durationMin: 60, priceMinor: 400_000, color: 'sage' },
  blow: { name: 'Blow dry', durationMin: 60, priceMinor: 250_000, color: 'lilac' },
  colour: { name: 'Colour refresh', durationMin: 90, priceMinor: 850_000, color: 'lilac' },
  treat: { name: 'Hair treatment', durationMin: 60, priceMinor: 450_000, color: 'peach' },
} as const;
type ServiceKey = keyof typeof SERVICES;
const STAFF = [['Anu Silva', 'sage'], ['Kavi Dias', 'lilac'], ['Rani Deen', 'blue']] as const;
type StaffIndex = 0 | 1 | 2;

const REGULARS = [
  'Thea Jay', 'Piumi Sen', 'Tara Dias', 'Shan Lee', 'Yara Ali', 'Nela Perera', 'Thivi Deen', 'Rishi Amar', 'Ishan Cooray', 'Minoli Gomes',
  'Arjun Peiris', 'Lena Fonseka', 'Dev Mendis', 'Sana Farook', 'Omar Hadi', 'Kiri Banda', 'Leah Soysa', 'Ravin Alwis', 'Hana Musthafa', 'Tariq Nizam',
  'Uma Selvan', 'Joel Costa', 'Mira Tissera', 'Pavan Kumar',
];
const h = (hour: number, minute = 0) => hour * 60 + minute;

/** Rows are collected first and written in a few large inserts, so a replay is quick. */
class Batch {
  readonly appointments: Prisma.AppointmentCreateManyInput[] = [];
  readonly reservations: Prisma.ReservationCreateManyInput[] = [];
  readonly openings: Prisma.OpeningCreateManyInput[] = [];
  readonly entries: Prisma.WaitlistEntryCreateManyInput[] = [];
  readonly decisions: Prisma.CandidateDecisionCreateManyInput[] = [];
  readonly offers: Prisma.OfferCreateManyInput[] = [];
  readonly holds: Prisma.HoldCreateManyInput[] = [];
  readonly events: Prisma.AuditEventCreateManyInput[] = [];

  async write(tx: Tx) {
    // Originals, then the openings they caused, then the visits that filled those openings.
    await tx.appointment.createMany({ data: this.appointments.filter((a) => !a.openingId) });
    await tx.opening.createMany({ data: this.openings });
    await tx.appointment.createMany({ data: this.appointments.filter((a) => a.openingId) });
    await tx.reservation.createMany({ data: this.reservations });
    await tx.waitlistEntry.createMany({ data: this.entries });
    await tx.candidateDecision.createMany({ data: this.decisions });
    await tx.offer.createMany({ data: this.offers });
    await tx.hold.createMany({ data: this.holds });
    await tx.auditEvent.createMany({ data: this.events });
  }
}

interface Refs { businessId: string; staff: string[]; service: Record<ServiceKey, string>; customer: Map<string, string>; rows: Batch }

function visit(refs: Refs, input: {
  staff: StaffIndex; service: ServiceKey; customer: string; date: string; minute: number; status: 'BOOKED' | 'COMPLETED' | 'NO_SHOW' | 'CANCELLED';
  openingId?: string; cancelledAt?: Date;
}) {
  const service = SERVICES[input.service];
  const startsAt = at(input.date, input.minute, ZONE);
  const endsAt = addMinutes(startsAt, service.durationMin);
  const id = randomUUID();
  const common = { businessId: refs.businessId, staffId: refs.staff[input.staff]!, customerId: refs.customer.get(input.customer)!, startsAt, endsAt };
  refs.rows.appointments.push({
    ...common, id, serviceId: refs.service[input.service], serviceName: service.name, durationMin: service.durationMin, priceMinor: service.priceMinor,
    status: input.status, source: input.openingId ? 'RECOVERY' : 'STAFF', openingId: input.openingId ?? null, cancelledAt: input.cancelledAt,
    ...(input.status === 'COMPLETED' ? { paidMinor: service.priceMinor, paidAt: endsAt, outcomeAt: endsAt } : {}),
    ...(input.status === 'NO_SHOW' ? { outcomeAt: endsAt } : {}),
  });
  if (input.status !== 'CANCELLED') refs.rows.reservations.push({ ...common, busyUntil: endsAt, kind: 'APPOINTMENT', appointmentId: id });
  return { id, ...common };
}

/** A complete past recovery: cancelled visit, opening, offer, hold, confirmed replacement and its trail. */
function recovered(refs: Refs, input: {
  staff: StaffIndex; service: ServiceKey; lost: string; found: string; date: string; minute: number; status: 'COMPLETED' | 'NO_SHOW';
}) {
  const service = SERVICES[input.service];
  const cancelledAt = addMinutes(at(input.date, input.minute, ZONE), -90);
  const original = visit(refs, { ...input, customer: input.lost, status: 'CANCELLED', cancelledAt });
  const openingId = randomUUID();
  const customerId = refs.customer.get(input.found)!;
  const { businessId } = refs;
  const [acceptedAt, confirmedAt] = [addMinutes(cancelledAt, 4), addMinutes(cancelledAt, 6)];
  refs.rows.openings.push({
    id: openingId, businessId, originalAppointmentId: original.id, rootOpeningId: openingId, staffId: original.staffId, serviceId: refs.service[input.service],
    startsAt: original.startsAt, endsAt: original.endsAt, serviceName: service.name, durationMin: service.durationMin, priceMinor: service.priceMinor,
    status: 'FILLED', createdAt: cancelledAt, closedAt: confirmedAt,
  });
  const joinedAt = addMinutes(cancelledAt, -3 * 24 * 60);
  const day = new Date(`${input.date}T00:00:00Z`);
  const [entryId, offerId] = [randomUUID(), randomUUID()];
  refs.rows.entries.push({
    id: entryId,
    businessId, customerId, serviceId: refs.service[input.service], durationMin: service.durationMin, dateFrom: day, dateTo: day, timeFromMin: h(9), timeToMin: h(18),
    status: 'BOOKED', consentAt: joinedAt, consentSource: 'Public waitlist form', joinedAt, closedAt: confirmedAt,
  });
  refs.rows.decisions.push({ businessId, openingId, entryId, offered: true, code: 'OFFERED', reason: 'First eligible person in the queue', decidedAt: cancelledAt });
  refs.rows.offers.push({
    id: offerId,
    businessId, openingId, entryId, customerId, status: 'ACCEPTED', tokenHash: `seed:${randomUUID()}`, sentAt: cancelledAt,
    expiresAt: addMinutes(cancelledAt, 10), respondedAt: acceptedAt,
  });
  refs.rows.holds.push({
    businessId, openingId, offerId, customerId, status: 'CONFIRMED', receiptHash: `seed:${randomUUID()}`, createdAt: acceptedAt,
    expiresAt: addMinutes(acceptedAt, 5), resolvedAt: confirmedAt,
  });
  const replacement = visit(refs, { ...input, customer: input.found, openingId });
  const name = input.found.split(' ')[0]!;
  const events: [string, string, string, Date, string, ActorType][] = [
    ['appointment.cancelled', 'Appointment cancelled', input.lost, cancelledAt, 'Maya Perera', 'USER'],
    ['offer.sent', `Offer made to ${name}`, 'First eligible person in the queue', cancelledAt, 'SlotBack', 'SYSTEM'],
    ['hold.placed', `${name} accepted`, 'Held for staff to confirm', acceptedAt, input.found, 'CUSTOMER'],
    ['booking.confirmed', 'Booking confirmed', input.found, confirmedAt, 'Maya Perera', 'USER'],
    input.status === 'COMPLETED'
      ? ['visit.attended', 'Attended and paid', input.found, original.endsAt, 'Maya Perera', 'USER']
      : ['visit.no_show', 'No-show', input.found, original.endsAt, 'Maya Perera', 'USER'],
  ];
  for (const [type, title, detail, time, actorName, actorType] of events) {
    refs.rows.events.push({ businessId, openingId, appointmentId: replacement.id, type, title, detail, at: time, actorName, actorType });
  }
}

async function catalogue(tx: Tx, businessId: string, names: readonly (readonly [string, string])[], customers: string[]): Promise<Refs> {
  const service = {} as Record<ServiceKey, string>;
  for (const [key, data] of Object.entries(SERVICES) as [ServiceKey, (typeof SERVICES)[ServiceKey]][]) {
    service[key] = (await tx.service.create({ data: { ...data, businessId } })).id;
  }
  const staff: string[] = [];
  for (const [index, [name, color]] of names.entries()) {
    const { id } = await tx.staff.create({ data: { businessId, name, color, sortOrder: index } });
    staff.push(id);
    await tx.staffService.createMany({ data: Object.values(service).map((serviceId) => ({ businessId, staffId: id, serviceId })) });
    await tx.staffHours.createMany({ data: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ businessId, staffId: id, weekday, startMin: h(9), endMin: h(18) })) });
  }
  const ids = new Map(customers.map((name) => [name, randomUUID()]));
  await tx.customer.createMany({
    data: customers.map((name, i) => ({
      id: ids.get(name)!, businessId, name, phone: `+9470000${String(1000 + i)}`, email: `${name.toLowerCase().replace(' ', '.')}@customers.example`,
    })),
  });
  return { businessId, staff, service, customer: ids, rows: new Batch() };
}

const WAITING = [
  { name: 'Amaya Jayasuriya', service: 'haircut', joined: [-4, h(9, 10)] },
  { name: 'Nimal Rathnayake', service: 'haircut', joined: [-4, h(15, 40)], durationMin: 90 },
  { name: 'Sithu Fernando', service: 'haircut', joined: [-3, h(10, 5)] },
  { name: 'Dilan Weerasinghe', service: 'haircut', joined: [-2, h(11, 30)] },
  { name: 'Ruwani Senanayake', service: 'colour', joined: [-1, h(9, 45)] },
  { name: 'Kasun Bandara', service: 'haircut', joined: [-1, h(16, 20)], staff: 1 },
] as const;

/** Six earlier days. Each row: staff, service, start. Times never overlap for one provider. */
const DAY_PATTERN: [StaffIndex, ServiceKey, number][] = [
  [0, 'cut', h(9)], [1, 'treat', h(9)], [2, 'colour', h(9)], [0, 'haircut', h(10, 30)], [1, 'cut', h(11)], [2, 'haircut', h(11)],
  [0, 'blow', h(13)], [1, 'colour', h(13)], [2, 'cut', h(13, 30)], [0, 'treat', h(14, 30)], [2, 'haircut', h(15)],
];
const HISTORY = [
  { visits: 7, recovered: 1, noShow: false }, { visits: 9, recovered: 2, noShow: false }, { visits: 8, recovered: 1, noShow: true },
  { visits: 11, recovered: 2, noShow: false }, { visits: 9, recovered: 2, noShow: true }, { visits: 8, recovered: 1, noShow: false },
];
const RECOVERY_SLOTS: [StaffIndex, ServiceKey, number][] = [[1, 'haircut', h(15, 30)], [0, 'cut', h(16)]];

export async function fillDemoStudio(tx: Tx, businessId: string) {
  const refs = await catalogue(tx, businessId, STAFF, [...REGULARS, ...WAITING.map((w) => w.name)]);

  for (const [index, day] of HISTORY.entries()) {
    const date = shiftDate(DEMO_DATE, index - HISTORY.length);
    const person = (offset: number) => REGULARS[(index * 5 + offset) % REGULARS.length]!;
    for (const [i, [staff, service, minute]] of DAY_PATTERN.slice(0, day.visits).entries()) {
      visit(refs, { staff, service, customer: person(i), date, minute, status: 'COMPLETED' });
    }
    for (let i = 0; i < day.recovered; i++) {
      const [staff, service, minute] = RECOVERY_SLOTS[i]!;
      recovered(refs, { staff, service, lost: person(12 + i), found: person(15 + i), date, minute, status: day.noShow && i === day.recovered - 1 ? 'NO_SHOW' : 'COMPLETED' });
    }
  }

  // Today until 1 pm: five completed visits, two of them recovered (LKR 3,000 + LKR 4,500).
  const today = DEMO_DATE;
  recovered(refs, { staff: 0, service: 'haircut', lost: 'Joel Costa', found: 'Minoli Gomes', date: today, minute: h(10), status: 'COMPLETED' });
  recovered(refs, { staff: 1, service: 'treat', lost: 'Uma Selvan', found: 'Arjun Peiris', date: today, minute: h(9, 30), status: 'COMPLETED' });
  const done: [StaffIndex, ServiceKey, string, number][] = [[0, 'cut', 'Lena Fonseka', h(11)], [1, 'blow', 'Dev Mendis', h(11)], [2, 'colour', 'Sana Farook', h(10)]];
  for (const [staff, service, customer, minute] of done) visit(refs, { staff, service, customer, date: today, minute, status: 'COMPLETED' });

  const upcoming: [StaffIndex, ServiceKey, string, string, number][] = [
    [0, 'cut', 'Thea Jay', today, h(13, 30)], [0, 'haircut', 'Piumi Sen', today, h(15)], [0, 'haircut', 'Ishan Cooray', today, h(16)], [0, 'blow', 'Tara Dias', today, h(17)],
    [1, 'colour', 'Shan Lee', today, h(13, 15)], [1, 'treat', 'Yara Ali', today, h(15, 30)], [1, 'cut', 'Nela Perera', today, h(16, 45)],
    [2, 'treat', 'Thivi Deen', today, h(14)], [2, 'colour', 'Rishi Amar', today, h(15, 15)],
    [0, 'cut', 'Omar Hadi', shiftDate(today, 1), h(10)], [1, 'colour', 'Kiri Banda', shiftDate(today, 1), h(11)], [2, 'haircut', 'Leah Soysa', shiftDate(today, 1), h(14)],
    [0, 'treat', 'Ravin Alwis', shiftDate(today, 2), h(11)], [2, 'blow', 'Hana Musthafa', shiftDate(today, 2), h(15)], [1, 'haircut', 'Tariq Nizam', shiftDate(today, 3), h(13)],
  ];
  for (const [staff, service, customer, date, minute] of upcoming) visit(refs, { staff, service, customer, date, minute, status: 'BOOKED' });

  for (const w of WAITING) {
    const joinedAt = at(shiftDate(today, w.joined[0]), w.joined[1], ZONE);
    refs.rows.entries.push({
      businessId, customerId: refs.customer.get(w.name)!, serviceId: refs.service[w.service], staffId: 'staff' in w ? refs.staff[w.staff]! : null,
      durationMin: 'durationMin' in w ? w.durationMin : SERVICES[w.service].durationMin, dateFrom: new Date(`${today}T00:00:00Z`),
      dateTo: new Date(`${shiftDate(today, 3)}T00:00:00Z`), timeFromMin: h(12), timeToMin: h(18), minNoticeMinutes: 60, joinedAt, consentAt: joinedAt,
      consentSource: 'Public waitlist form',
    });
  }
  await refs.rows.write(tx);
  await startClock(tx, businessId, DEMO_START);
}

const RULES = { timezone: ZONE, currency: 'LKR', offerMinutes: 10, holdMinutes: 5, minNoticeMinutes: 30, quietStartMin: h(21), quietEndMin: h(7) };
interface Workspace { settings: typeof RULES & { name: string; city: string; type: BusinessType }; people: [string, string, 'OWNER' | 'STAFF'][]; fill: (tx: Tx, businessId: string) => Promise<void> }

/** Every workspace that may be replayed, by its public address. Nothing else can ever be emptied. */
const WORKSPACES = new Map<string, Workspace>([
  [DEMO_SLUG, {
    settings: { ...RULES, name: 'Palm & Pine', city: 'Matara', type: 'SALON' },
    people: [['Maya Perera', 'maya@palmandpine.example', 'OWNER'], ['Ruvi Nathan', 'ruvi@palmandpine.example', 'STAFF']],
    fill: fillDemoStudio,
  }],
  ...PRACTICE.map((f): [string, Workspace] => [f.slug, {
    settings: { ...RULES, name: f.name, city: f.city, type: f.type },
    people: [[...f.owner, 'OWNER'], [...f.staffAccount, 'STAFF']],
    fill: (tx, businessId) => fillPractice(tx, businessId, f),
  }]),
]);
/** Empties one workspace. Refuses anything that is not a labelled practice fixture. */
export async function clearDemoStudio(tx: Tx, businessId: string) {
  const business = await tx.business.findUniqueOrThrow({ where: { id: businessId } });
  const workspace = WORKSPACES.get(business.slug);
  if (!business.isDemo || !workspace) throw new Error('Only a practice workspace can be reset.');
  const where = { businessId };
  await tx.auditEvent.deleteMany({ where });
  await tx.delivery.deleteMany({ where });
  await tx.reservation.deleteMany({ where });
  await tx.hold.deleteMany({ where });
  await tx.offer.deleteMany({ where });
  await tx.candidateDecision.deleteMany({ where });
  // Openings and appointments point at each other: detach replacements first.
  await tx.appointment.updateMany({ where: { ...where, openingId: { not: null } }, data: { openingId: null, source: 'STAFF' } });
  await tx.opening.deleteMany({ where });
  await tx.appointment.deleteMany({ where });
  await tx.waitlistEntry.deleteMany({ where });
  await tx.diaryBlock.deleteMany({ where });
  await tx.staffHours.deleteMany({ where });
  await tx.staffService.deleteMany({ where });
  await tx.staff.deleteMany({ where });
  await tx.service.deleteMany({ where });
  await tx.customer.deleteMany({ where });
  await tx.business.update({ where: { id: businessId }, data: workspace.settings });
  return workspace;
}

const LONG = { maxWait: 20_000, timeout: 60_000 };

export async function resetDemo(db: Database, businessId: string) {
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Business" WHERE "id" = ${businessId}::uuid FOR UPDATE`;
    const workspace = await clearDemoStudio(tx, businessId);
    await workspace.fill(tx, businessId);
  }, LONG);
}

/**
 * Creates workspaces only when they are missing, so running setup again keeps your edits.
 * `all` adds the four other industries; without it you get the salon and a second, empty-calendar business.
 */
export async function seedIfMissing(db: Database, password: string, all = false): Promise<string[]> {
  const created: string[] = [];
  const passwordHash = await hashPassword(password);
  const people = async (tx: Tx, businessId: string, rows: [string, string, 'OWNER' | 'STAFF'][]) => {
    for (const [name, email, role] of rows) {
      const user = await tx.user.upsert({ where: { email }, update: {}, create: { name, email, passwordHash } });
      await tx.membership.create({ data: { userId: user.id, businessId, role } });
    }
  };
  for (const [slug, workspace] of WORKSPACES) {
    if (slug !== DEMO_SLUG && !all) continue;
    if (await db.business.findUnique({ where: { slug } })) continue;
    await db.$transaction(async (tx) => {
      const business = await tx.business.create({ data: { ...workspace.settings, slug, isDemo: true } });
      await people(tx, business.id, workspace.people);
      await workspace.fill(tx, business.id);
    }, LONG);
    created.push(workspace.settings.name);
  }
  if (!all && !(await db.business.findUnique({ where: { slug: SECOND_SLUG } }))) {
    await db.$transaction(async (tx) => {
      const business = await tx.business.create({ data: { ...RULES, name: 'Coral & Comb', city: 'Galle', type: 'SALON', slug: SECOND_SLUG } });
      await people(tx, business.id, [['Inaya Rauf', 'inaya@coralandcomb.example', 'OWNER']]);
      await catalogue(tx, business.id, [['Zara Moon', 'peach']], ['Bela Quick', 'Finn Marsh']);
    }, LONG);
    created.push('Coral & Comb');
  }
  return created;
}
