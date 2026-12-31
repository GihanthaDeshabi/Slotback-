import { DateTime } from 'luxon';

/** Sri Lanka first, then every zone this browser knows. */
export const ZONES = [...new Set(['Asia/Colombo', ...Intl.supportedValuesOf('timeZone')])];

const inZone = (iso: string, zone: string) => DateTime.fromISO(iso, { zone }).setLocale('en');
export const time = (iso: string, zone: string) => inZone(iso, zone).toFormat('h:mm a').toLowerCase();
export const timeCaps = (iso: string, zone: string) => inZone(iso, zone).toFormat('h:mm a');
/** "4:00 – 4:45 pm", repeating am/pm only when it changes. */
export function timeRange(start: string, end: string, zone: string) {
  const [a, b] = [inZone(start, zone), inZone(end, zone)];
  return `${a.toFormat('a') === b.toFormat('a') ? a.toFormat('h:mm') : time(start, zone)} – ${time(end, zone)}`;
}
export const localDate = (iso: string, zone: string) => inZone(iso, zone).toFormat('yyyy-MM-dd');
export const minuteOfDay = (iso: string, zone: string) => { const t = inZone(iso, zone); return t.hour * 60 + t.minute + t.second / 60; };
export const day = (iso: string, zone: string) => inZone(iso, zone).toFormat('ccc d LLL');
export const dayTime = (iso: string, zone: string) => `${day(iso, zone)}, ${time(iso, zone)}`;

const plain = (date: string) => DateTime.fromISO(date, { zone: 'utc' }).setLocale('en');
export const longDate = (date: string) => plain(date).toFormat('cccc, d LLLL yyyy');
export const shortDate = (date: string) => plain(date).toFormat('d LLL');
export const weekdayDate = (date: string) => plain(date).toFormat('ccc d LLL');
export const weekday = (date: string) => plain(date).weekday;
export const shiftDate = (date: string, days: number) => plain(date).plus({ days }).toFormat('yyyy-MM-dd');
export const weekStart = (date: string) => plain(date).startOf('week').toFormat('yyyy-MM-dd');
export const minuteLabel = (minutes: number) => DateTime.fromObject({ hour: 0 }).plus({ minutes }).setLocale('en').toFormat('h:mm a').toLowerCase();
export const toInput = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
/** "00:00" as an end time means the end of the day. */
export const fromInput = (value: string, isEnd = false) => { const [h = 0, m = 0] = value.split(':').map(Number); return isEnd && h + m === 0 ? 1440 : h * 60 + m; };
export const greeting = (iso: string, zone: string) => { const { hour } = inZone(iso, zone); return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'; };
export const zoneCity = (zone: string) => (zone.split('/').pop() ?? zone).replace(/_/g, ' ');
export const zoneLabel = (zone: string) => (zone === 'Asia/Colombo' ? 'Sri Lanka time' : `${zoneCity(zone)} time`);
export function countdown(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60].map((n) => String(n).padStart(2, '0'));
  return h === '00' ? `${m}:${s}` : `${h}:${m}:${s}`;
}
