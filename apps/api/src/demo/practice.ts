import { randomUUID } from 'node:crypto';
import type { Tx } from '../core/database';
import { addMinutes, at, shiftDate } from '../core/time';
import type { BusinessType } from '../generated/prisma/client';

/** Four small workspaces for hands-on practice, next to the original salon. Every name is made up. */
export const PRACTICE_DATE = '2026-12-30';
export const PRACTICE_ZONE = 'Asia/Colombo';
const START_MINUTE = 9 * 60;
export const PRACTICE_START = at(PRACTICE_DATE, START_MINUTE, PRACTICE_ZONE);
const h = (hour: number, minute = 0) => hour * 60 + minute;
type Period = readonly [startMin: number, endMin: number];

interface Waiting { name: string; service: number; staff?: number; durationMin?: number; from?: number; to?: number; notice?: number; firstDay?: number }
export interface Fixture {
  slug: string; name: string; type: BusinessType; city: string;
  owner: readonly [name: string, email: string];
  staffAccount: readonly [name: string, email: string];
  services: readonly { name: string; durationMin: number; bufferMin: number; priceMinor: number; color: string }[];
  staff: readonly { name: string; color: string; services: readonly number[]; periods: readonly Period[] }[];
  visits: readonly { customer: string; staff: number; service: number; day: number; minute: number }[];
  blocks: readonly { staff: number; minute: number; minutes: number; label: string }[];
  /** In queue order. */
  waiting: readonly Waiting[];
}

export const PRACTICE: readonly Fixture[] = [
  {
    slug: 'coast-movement', name: 'Coast Movement', type: 'PHYSIOTHERAPY', city: 'Galle',
    owner: ['Isla Fernand', 'isla@coastmovement.example'], staffAccount: ['Remy Dale', 'remy@coastmovement.example'],
    services: [
      { name: 'Physiotherapy appointment', durationMin: 60, bufferMin: 15, priceMinor: 450_000, color: 'sage' },
      { name: 'Follow-up appointment', durationMin: 30, bufferMin: 10, priceMinor: 250_000, color: 'blue' },
    ],
    // A lunch break makes two periods.
    staff: [
      { name: 'Tarin Vale', color: 'sage', services: [0, 1], periods: [[h(8), h(12)], [h(13), h(17)]] },
      { name: 'Mina Ortiz', color: 'lilac', services: [0, 1], periods: [[h(8), h(12)], [h(13), h(17)]] },
    ],
    visits: [
      { customer: 'Petra Lund', staff: 0, service: 0, day: 0, minute: h(9, 30) }, { customer: 'Owen Hale', staff: 0, service: 0, day: 0, minute: h(14) },
      { customer: 'Bram Kessel', staff: 1, service: 0, day: 0, minute: h(10) }, { customer: 'Lotte Arden', staff: 1, service: 1, day: 0, minute: h(15) },
      { customer: 'Petra Lund', staff: 0, service: 1, day: 1, minute: h(10) },
    ],
    blocks: [],
    waiting: [
      { name: 'Elin Moreau', service: 0, from: h(8), to: h(12) }, { name: 'Kaveh Lindo', service: 0, staff: 1 },
      { name: 'Sanjay Brook', service: 0 }, { name: 'Dana Whitlow', service: 0 }, { name: 'Jonas Reed', service: 0, durationMin: 90 },
    ],
  },
  {
    slug: 'bright-path', name: 'Bright Path', type: 'TUTORING', city: 'Kandy',
    owner: ['Nadia Croft', 'nadia@brightpath.example'], staffAccount: ['Eli Moss', 'eli@brightpath.example'],
    services: [
      { name: 'English lesson', durationMin: 45, bufferMin: 0, priceMinor: 250_000, color: 'blue' },
      { name: 'Exam practice', durationMin: 90, bufferMin: 0, priceMinor: 450_000, color: 'peach' },
    ],
    staff: [
      { name: 'Leona Marsh', color: 'peach', services: [0, 1], periods: [[h(9), h(19)]] },
      { name: 'Imran Vale', color: 'blue', services: [0, 1], periods: [[h(9), h(19)]] },
    ],
    visits: [
      { customer: 'Hugo Penn', staff: 1, service: 0, day: 0, minute: h(16) }, { customer: 'Ada Rowe', staff: 1, service: 0, day: 0, minute: h(17) },
      { customer: 'Milo Grant', staff: 0, service: 1, day: 0, minute: h(10) }, { customer: 'Ada Rowe', staff: 0, service: 0, day: 1, minute: h(11) },
    ],
    // The preferred tutor is away exactly when the other tutor's time opens up.
    blocks: [{ staff: 0, minute: h(15), minutes: 180, label: 'Training afternoon' }],
    waiting: [
      { name: 'Noor Castell', service: 0, staff: 0 }, { name: 'Theo Ahlgren', service: 0 }, { name: 'Cleo Varga', service: 0, from: h(9), to: h(12) },
      { name: 'Rafe Lindholm', service: 0 },
    ],
  },
  {
    slug: 'harbour-auto', name: 'Harbour Auto', type: 'VEHICLE_SERVICE', city: 'Trincomalee',
    owner: ['Gwen Tully', 'gwen@harbourauto.example'], staffAccount: ['Caleb Finn', 'caleb@harbourauto.example'],
    services: [
      { name: 'Vehicle inspection', durationMin: 60, bufferMin: 0, priceMinor: 500_000, color: 'peach' },
      { name: 'Oil and filter change', durationMin: 45, bufferMin: 0, priceMinor: 350_000, color: 'sage' },
    ],
    staff: [
      { name: 'Ravi Stone', color: 'peach', services: [0, 1], periods: [[h(8), h(17)]] },
      { name: 'Jude Marlow', color: 'sage', services: [0, 1], periods: [[h(8), h(17)]] },
    ],
    visits: [
      { customer: 'Silas Brandt', staff: 0, service: 0, day: 0, minute: h(14) }, { customer: 'Wren Abbott', staff: 0, service: 1, day: 0, minute: h(11) },
      { customer: 'Tessa Quayle', staff: 1, service: 0, day: 0, minute: h(14) }, { customer: 'Wren Abbott', staff: 1, service: 0, day: 1, minute: h(9) },
    ],
    blocks: [],
    waiting: [
      { name: 'Marek Doyle', service: 1 }, { name: 'Freya Nolan', service: 0 }, { name: 'Idris Cole', service: 0 }, { name: 'Pia Sutter', service: 0, staff: 1 },
    ],
  },
  {
    slug: 'bay-dental', name: 'Bay Dental', type: 'DENTAL', city: 'Negombo',
    owner: ['Orla Pike', 'orla@baydental.example'], staffAccount: ['Tomas Beck', 'tomas@baydental.example'],
    services: [{ name: 'Dental appointment', durationMin: 30, bufferMin: 0, priceMinor: 350_000, color: 'blue' }],
    // One provider, so every appointment competes for the same time.
    staff: [{ name: 'Dr Ana Quill', color: 'blue', services: [0], periods: [[h(9), h(17)]] }],
    visits: [
      { customer: 'Felix Harrow', staff: 0, service: 0, day: 0, minute: h(11) }, { customer: 'Greta Voss', staff: 0, service: 0, day: 0, minute: h(11, 30) },
      { customer: 'Nico Sable', staff: 0, service: 0, day: 0, minute: h(15) }, { customer: 'Felix Harrow', staff: 0, service: 0, day: 1, minute: h(10) },
    ],
    blocks: [],
    waiting: [
      { name: 'Zadie Holt', service: 0 }, { name: 'Emil Thorne', service: 0, notice: 1440 }, { name: 'Lina Farrow', service: 0 }, { name: 'Oscar Bell', service: 0, firstDay: 2 },
    ],
  },
];

export async function fillPractice(tx: Tx, businessId: string, fixture: Fixture) {
  const service: string[] = [];
  for (const data of fixture.services) service.push((await tx.service.create({ data: { ...data, businessId } })).id);
  const staff: string[] = [];
  for (const [sortOrder, person] of fixture.staff.entries()) {
    const { id } = await tx.staff.create({ data: { businessId, name: person.name, color: person.color, sortOrder } });
    staff.push(id);
    await tx.staffService.createMany({ data: person.services.map((s) => ({ businessId, staffId: id, serviceId: service[s]! })) });
    await tx.staffHours.createMany({
      data: [1, 2, 3, 4, 5, 6, 7].flatMap((weekday) => person.periods.map(([startMin, endMin]) => ({ businessId, staffId: id, weekday, startMin, endMin }))),
    });
  }
  const names = [...new Set([...fixture.visits.map((v) => v.customer), ...fixture.waiting.map((w) => w.name)])];
  const customer = new Map(names.map((name) => [name, randomUUID()]));
  await tx.customer.createMany({
    data: names.map((name, i) => ({
      id: customer.get(name)!, businessId, name, phone: `+9470000${2000 + i}`, email: `${name.toLowerCase().replace(' ', '.')}@customers.example`,
    })),
  });
  for (const v of fixture.visits) {
    const s = fixture.services[v.service]!;
    const startsAt = at(shiftDate(PRACTICE_DATE, v.day), v.minute, PRACTICE_ZONE);
    const slot = { businessId, staffId: staff[v.staff]!, customerId: customer.get(v.customer)!, startsAt, endsAt: addMinutes(startsAt, s.durationMin) };
    const { id } = await tx.appointment.create({
      data: { ...slot, serviceId: service[v.service]!, serviceName: s.name, durationMin: s.durationMin, bufferMin: s.bufferMin, priceMinor: s.priceMinor },
    });
    await tx.reservation.create({ data: { ...slot, busyUntil: addMinutes(slot.endsAt, s.bufferMin), kind: 'APPOINTMENT', appointmentId: id } });
  }
  await tx.diaryBlock.createMany({
    data: fixture.blocks.map((b) => {
      const startsAt = at(PRACTICE_DATE, b.minute, PRACTICE_ZONE);
      return { businessId, staffId: staff[b.staff]!, startsAt, endsAt: addMinutes(startsAt, b.minutes), label: b.label };
    }),
  });
  const day = (offset: number) => new Date(`${shiftDate(PRACTICE_DATE, offset)}T00:00:00Z`);
  await tx.waitlistEntry.createMany({
    data: fixture.waiting.map((w, i) => {
      const joinedAt = at(shiftDate(PRACTICE_DATE, i - fixture.waiting.length), h(10), PRACTICE_ZONE);
      return {
        businessId, customerId: customer.get(w.name)!, serviceId: service[w.service]!, staffId: w.staff === undefined ? null : staff[w.staff]!,
        durationMin: w.durationMin ?? fixture.services[w.service]!.durationMin, dateFrom: day(w.firstDay ?? 0), dateTo: day(5),
        timeFromMin: w.from ?? h(8), timeToMin: w.to ?? h(19), minNoticeMinutes: w.notice ?? 60, joinedAt, consentAt: joinedAt, consentSource: 'Public waitlist form',
      };
    }),
  });
  await startClock(tx, businessId, PRACTICE_START);
}

export async function startClock(tx: Tx, businessId: string, demoTime: Date) {
  const clock = { mode: 'PAUSED' as const, demoTime, anchoredAt: new Date() };
  await tx.demoClock.upsert({ where: { businessId }, update: clock, create: { businessId, ...clock } });
}
