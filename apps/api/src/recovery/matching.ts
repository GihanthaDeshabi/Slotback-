import { dateColumn, inQuietHours, localDate, minuteLabel, minuteOfDay, MINUTE, quietHoursEnd } from '../core/time';

/** Pure matching rules. No database and no clock, so every rule can be tested alone. */
export interface Slot {
  serviceId: string;
  staffId: string;
  staffName: string;
  startsAt: Date;
  durationMin: number;
}
export interface StudioRules { timezone: string; minNoticeMinutes: number; quietStartMin: number; quietEndMin: number }
export interface Candidate {
  id: string;
  customerId: string;
  serviceId: string;
  serviceName: string;
  staffId: string | null;
  staffName: string | null;
  durationMin: number;
  dateFrom: Date;
  dateTo: Date;
  timeFromMin: number;
  timeToMin: number;
  minNoticeMinutes: number;
  status: string;
  consentAt: Date | null;
  joinedAt: Date;
  optedOut: boolean;
}
export interface Situation {
  now: Date;
  /** Customers who already have a visit or hold overlapping the slot. */
  busyCustomers: ReadonlySet<string>;
  /** Customers who already have another offer open. */
  customersWithOpenOffer: ReadonlySet<string>;
}
export type Verdict = { eligible: true } | { eligible: false; code: string; reason: string };
const skip = (code: string, reason: string): Verdict => ({ eligible: false, code, reason });

export function evaluate(slot: Slot, rules: StudioRules, person: Candidate, situation: Situation): Verdict {
  if (person.status !== 'ACTIVE') return skip('NOT_ACTIVE', 'Not active on the waitlist');
  if (!person.consentAt) return skip('NO_CONSENT', 'Has not agreed to receive offers');
  if (person.optedOut) return skip('OPTED_OUT', 'Opted out of offers');
  if (person.serviceId !== slot.serviceId) return skip('SERVICE', `Is waiting for ${person.serviceName}`);
  if (person.durationMin > slot.durationMin) {
    return skip('DURATION', `Needs ${person.durationMin} minutes; this opening is ${slot.durationMin}`);
  }
  if (person.staffId && person.staffId !== slot.staffId) return skip('STAFF', `Only wants ${person.staffName ?? 'another provider'}`);

  const date = localDate(slot.startsAt, rules.timezone);
  if (date < dateColumn(person.dateFrom) || date > dateColumn(person.dateTo)) return skip('DATE', 'Is not available on this date');
  const start = minuteOfDay(slot.startsAt, rules.timezone);
  // Measured from the start day, so a slot that crosses midnight does not look early.
  if (start < person.timeFromMin || start + slot.durationMin > person.timeToMin) {
    return skip('TIME', `Is available ${minuteLabel(person.timeFromMin)} to ${minuteLabel(person.timeToMin)}`);
  }
  const notice = Math.max(person.minNoticeMinutes, rules.minNoticeMinutes);
  if (slot.startsAt.getTime() - situation.now.getTime() < notice * MINUTE) return skip('NOTICE', `Needs ${notice} minutes’ notice`);
  if (situation.busyCustomers.has(person.customerId)) return skip('BUSY', 'Already has a visit at this time');
  if (situation.customersWithOpenOffer.has(person.customerId)) return skip('OPEN_OFFER', 'Is already considering another offer');
  return { eligible: true };
}

/** First come, first served. The ID settles identical join times. */
export const byQueueOrder = (a: Pick<Candidate, 'joinedAt' | 'id'>, b: Pick<Candidate, 'joinedAt' | 'id'>) =>
  a.joinedAt.getTime() - b.joinedAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** null = offers may go out now; otherwise the instant they may resume. */
export function quietUntil(now: Date, rules: StudioRules): Date | null {
  const minute = minuteOfDay(now, rules.timezone);
  return inQuietHours(minute, rules.quietStartMin, rules.quietEndMin) ? quietHoursEnd(now, rules.quietEndMin, rules.timezone) : null;
}

/** A deadline is exclusive: at the exact instant, the offer or hold is already over. */
export const isOver = (deadline: Date, now: Date) => now.getTime() >= deadline.getTime();
