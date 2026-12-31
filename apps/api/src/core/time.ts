import { DateTime } from 'luxon';

export const MINUTE = 60_000;
export const addMinutes = (date: Date, minutes: number) => new Date(date.getTime() + minutes * MINUTE);
/** Until when the provider is busy: the visit plus its clean-up time. */
export const busyUntil = (visit: { endsAt: Date; bufferMin: number }) => addMinutes(visit.endsAt, visit.bufferMin);
export const earliest = (a: Date, b: Date) => (a < b ? a : b);

export const local = (date: Date, zone: string) => DateTime.fromJSDate(date, { zone });
export const localDate = (date: Date, zone: string) => local(date, zone).toFormat('yyyy-MM-dd');
export const minuteOfDay = (date: Date, zone: string) => {
  const at = local(date, zone);
  return at.hour * 60 + at.minute;
};
export const timeLabel = (date: Date, zone: string) => local(date, zone).setLocale('en').toFormat('h:mm a').toLowerCase();
export const dayLabel = (date: Date, zone: string) => local(date, zone).setLocale('en').toFormat('ccc d LLL');
export const minuteLabel = (minutes: number) =>
  DateTime.fromObject({ hour: 0 }).plus({ minutes }).setLocale('en').toFormat('h:mm a').toLowerCase();

/** The instants covering local calendar days, both ends included. End is exclusive. */
export function dayRange(from: string, to: string, zone: string) {
  return {
    start: DateTime.fromISO(from, { zone }).startOf('day').toJSDate(),
    end: DateTime.fromISO(to, { zone }).startOf('day').plus({ days: 1 }).toJSDate(),
  };
}
export const at = (date: string, minutes: number, zone: string) =>
  DateTime.fromISO(date, { zone }).startOf('day').set({ hour: Math.floor(minutes / 60), minute: minutes % 60 }).toJSDate();
export const shiftDate = (date: string, days: number) => DateTime.fromISO(date, { zone: 'utc' }).plus({ days }).toFormat('yyyy-MM-dd');
export const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && DateTime.fromISO(value).isValid;
/** A `date` column arrives as midnight UTC. */
export const dateColumn = (value: Date) => value.toISOString().slice(0, 10);

/** Quiet hours may cross midnight (21:00 to 07:00). Equal ends mean there are none. */
export function inQuietHours(minute: number, start: number, end: number) {
  if (start === end) return false;
  return start < end ? minute >= start && minute < end : minute >= start || minute < end;
}

/** The next instant quiet hours end, assuming `now` is inside them. */
export function quietHoursEnd(now: Date, end: number, zone: string) {
  const today = at(localDate(now, zone), end, zone);
  return today > now ? today : at(shiftDate(localDate(now, zone), 1), end, zone);
}
