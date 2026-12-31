import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));
export const initials = (name: string) => name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
export const firstName = (name: string) => name.split(' ')[0] ?? name;
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;

/** Decimals of a currency: 2 for LKR, 0 for JPY, 3 for KWD. */
export const digitsOf = (currency: string) => new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
export const toMinor = (value: number, currency: string) => Math.round(value * 10 ** digitsOf(currency));
export const toMajor = (minor: number, currency: string) => minor / 10 ** digitsOf(currency);
export const amount = (minor: number, currency: string) => {
  const digits = digitsOf(currency);
  return toMajor(minor, currency).toLocaleString('en', { minimumFractionDigits: minor % 10 ** digits ? digits : 0, maximumFractionDigits: digits });
};
export const money = (minor: number, currency: string) => `${currency} ${amount(minor, currency)}`;
const TONES = ['lilac', 'sage', 'blue', 'peach'] as const;
/** The same person always gets the same avatar colour. */
export const toneFor = (text: string) => TONES[[...text].reduce((sum, c) => sum + c.charCodeAt(0), 0) % TONES.length]!;
