import { byQueueOrder, Candidate, evaluate, isOver, quietUntil, Slot, StudioRules } from '../../src/recovery/matching';
import { at, minuteOfDay, localDate, inQuietHours, dayRange } from '../../src/core/time';

const ZONE = 'Asia/Colombo';
const rules: StudioRules = { timezone: ZONE, minNoticeMinutes: 30, quietStartMin: 21 * 60, quietEndMin: 7 * 60 };
const slot: Slot = { serviceId: 'cut', staffId: 'anu', staffName: 'Anu Silva', startsAt: at('2026-12-30', 16 * 60, ZONE), durationMin: 45 };
const person = (over: Partial<Candidate> = {}): Candidate => ({
  id: 'a', customerId: 'c1', serviceId: 'cut', serviceName: 'Haircut', staffId: null, staffName: null, durationMin: 45,
  dateFrom: new Date('2026-12-30T00:00:00Z'), dateTo: new Date('2026-12-30T00:00:00Z'), timeFromMin: 0, timeToMin: 1440, minNoticeMinutes: 60,
  status: 'ACTIVE', consentAt: new Date(0), joinedAt: new Date(0), optedOut: false, ...over,
});
const at1pm = { now: at('2026-12-30', 13 * 60, ZONE), busyCustomers: new Set<string>(), customersWithOpenOffer: new Set<string>() };
const verdict = (over: Partial<Candidate>, situation = at1pm, s = slot) => {
  const v = evaluate(s, rules, person(over), situation);
  return v.eligible ? 'OK' : v.code;
};

describe('eligibility', () => {
  it('accepts a person who fits', () => expect(verdict({})).toBe('OK'));
  it.each([
    ['PAUSED status', { status: 'PAUSED' }, 'NOT_ACTIVE'],
    ['no consent', { consentAt: null }, 'NO_CONSENT'],
    ['an opt-out', { optedOut: true }, 'OPTED_OUT'],
    ['another service', { serviceId: 'colour' }, 'SERVICE'],
    ['a longer visit than the opening', { durationMin: 90 }, 'DURATION'],
    ['a different preferred provider', { staffId: 'kavi' }, 'STAFF'],
    ['a window that starts later', { dateFrom: new Date('2026-12-31T00:00:00Z'), dateTo: new Date('2026-12-31T00:00:00Z') }, 'DATE'],
    ['a window that already ended', { dateFrom: new Date('2026-12-28T00:00:00Z'), dateTo: new Date('2026-12-29T00:00:00Z') }, 'DATE'],
    ['a time window that ends mid-visit', { timeToMin: 16 * 60 + 44 }, 'TIME'],
    ['a time window that starts after the visit', { timeFromMin: 16 * 60 + 1 }, 'TIME'],
  ] as const)('rejects %s', (_name, over, code) => expect(verdict(over as Partial<Candidate>)).toBe(code));

  it('accepts exact fits: same length, same provider, window edges', () =>
    expect(verdict({ durationMin: 45, staffId: 'anu', timeFromMin: 16 * 60, timeToMin: 16 * 60 + 45 })).toBe('OK'));
  it('explains a duration mismatch in plain words', () =>
    expect(evaluate(slot, rules, person({ durationMin: 90 }), at1pm)).toMatchObject({ reason: 'Needs 90 minutes; this opening is 45' }));

  it('applies the stricter of studio and personal notice, inclusive at the boundary', () => {
    const now = (minute: number) => ({ ...at1pm, now: at('2026-12-30', minute, ZONE) });
    expect(verdict({ minNoticeMinutes: 60 }, now(15 * 60))).toBe('OK');
    expect(verdict({ minNoticeMinutes: 60 }, now(15 * 60 + 1))).toBe('NOTICE');
    expect(verdict({ minNoticeMinutes: 0 }, now(15 * 60 + 30))).toBe('OK');
    expect(verdict({ minNoticeMinutes: 0 }, now(15 * 60 + 31))).toBe('NOTICE');
  });
  it('skips people who are busy or already considering an offer', () => {
    expect(verdict({}, { ...at1pm, busyCustomers: new Set(['c1']) })).toBe('BUSY');
    expect(verdict({}, { ...at1pm, customersWithOpenOffer: new Set(['c1']) })).toBe('OPEN_OFFER');
  });
  it('uses the studio date, not the UTC date, just after local midnight', () => {
    // 00:30 on 31 December in Colombo is still 30 December in UTC.
    const night = { ...slot, startsAt: at('2026-12-31', 30, ZONE) };
    expect(night.startsAt.toISOString()).toBe('2026-12-30T19:00:00.000Z');
    expect(verdict({}, at1pm, night)).toBe('DATE');
    expect(verdict({ dateTo: new Date('2026-12-31T00:00:00Z') }, at1pm, night)).toBe('OK');
  });
  it('does not treat a visit that crosses midnight as an early one', () => {
    const late = { ...slot, startsAt: at('2026-12-30', 23 * 60 + 30, ZONE) };
    expect(verdict({ timeToMin: 1440 }, at1pm, late)).toBe('TIME');
  });
});

describe('queue order', () => {
  it('is first come, first served, then by ID', () => {
    const rows = [
      { id: 'c', joinedAt: new Date(2) }, { id: 'b', joinedAt: new Date(1) }, { id: 'a', joinedAt: new Date(2) },
    ];
    expect(rows.sort(byQueueOrder).map((r) => r.id)).toEqual(['b', 'a', 'c']);
  });
});

describe('deadlines', () => {
  const deadline = new Date('2026-12-30T07:40:00.000Z');
  it('is open one millisecond before', () => expect(isOver(deadline, new Date(deadline.getTime() - 1))).toBe(false));
  it('is over at the exact instant', () => expect(isOver(deadline, deadline)).toBe(true));
  it('is over after', () => expect(isOver(deadline, new Date(deadline.getTime() + 1))).toBe(true));
});

describe('quiet hours', () => {
  it('covers midnight, start included and end excluded', () => {
    expect([20 * 60 + 59, 21 * 60, 0, 6 * 60 + 59, 7 * 60].map((m) => inQuietHours(m, 21 * 60, 7 * 60))).toEqual([false, true, true, true, false]);
  });
  it('supports a range inside one day and none at all', () => {
    expect(inQuietHours(13 * 60, 12 * 60, 14 * 60)).toBe(true);
    expect(inQuietHours(13 * 60, 8 * 60, 8 * 60)).toBe(false);
  });
  it('resumes tomorrow morning when it is late evening, and today when it is early', () => {
    expect(quietUntil(at('2026-12-30', 22 * 60, ZONE), rules)).toEqual(at('2026-12-31', 7 * 60, ZONE));
    expect(quietUntil(at('2026-12-30', 5 * 60, ZONE), rules)).toEqual(at('2026-12-30', 7 * 60, ZONE));
    expect(quietUntil(at('2026-12-30', 12 * 60, ZONE), rules)).toBeNull();
  });
});

describe('local days', () => {
  it('maps a Colombo day to its UTC range', () => {
    const { start, end } = dayRange('2026-12-30', '2026-12-30', ZONE);
    expect([start.toISOString(), end.toISOString()]).toEqual(['2026-12-29T18:30:00.000Z', '2026-12-30T18:30:00.000Z']);
  });
  it('handles a 23-hour day in a zone with daylight saving', () => {
    const { start, end } = dayRange('2026-03-29', '2026-03-29', 'Europe/London');
    expect((end.getTime() - start.getTime()) / 3_600_000).toBe(23);
    expect(minuteOfDay(at('2026-03-29', 15 * 60, 'Europe/London'), 'Europe/London')).toBe(15 * 60);
    expect(localDate(start, 'Europe/London')).toBe('2026-03-29');
  });
});
