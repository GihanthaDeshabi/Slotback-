import { minuteLabel, shortDate } from './time';
export const dateWindow = (from: string, to: string) => (from === to ? shortDate(from) : `${shortDate(from)} to ${shortDate(to)}`);
export const timeWindow = (from: number, to: number) => (from === 0 && to === 1440 ? 'any time' : `${minuteLabel(from)} to ${minuteLabel(to)}`);
export const notice = (minutes: number) => (minutes === 0 ? 'none' : minutes % 60 === 0 ? `${minutes / 60} h` : `${minutes} min`);
