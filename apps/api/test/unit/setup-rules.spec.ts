import { CURRENCIES } from '../../src/core/money';
import { freeSlug, slugBase } from '../../src/core/slug';
import { checkHours } from '../../src/studio/studio.controller';

describe('currencies', () => {
  it.each(Object.entries(CURRENCIES))('%s has the number of decimals that browsers use to show it', (currency, digits) => {
    expect(new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits).toBe(digits);
  });
});

describe('public addresses', () => {
  it('makes a readable address from any name', () => {
    expect(slugBase('Opal & Co.')).toBe('opal-co');
    expect(slugBase('Café Élan')).toMatch(/^[a-z0-9-]+$/);
    expect(slugBase('සැලෝන්')).toBe('business');
  });
  it('takes the first free number', () => {
    expect(freeSlug('opal', new Set())).toBe('opal');
    expect(freeSlug('opal', new Set(['opal-2']))).toBe('opal');
    expect(freeSlug('opal', new Set(['opal', 'opal-2', 'opal-4']))).toBe('opal-3');
  });
});

describe('working hours', () => {
  const day = (startMin: number, endMin: number, weekday = 1) => ({ weekday, startMin, endMin });
  it('sorts a split shift', () => expect(checkHours([day(780, 1020), day(480, 720)])).toEqual([day(480, 720), day(780, 1020)]));
  it.each([
    ['closing before opening', [day(600, 540)]], ['overlapping periods', [day(480, 720), day(700, 900)]],
    ['periods that touch', [day(480, 720), day(720, 900)]], ['five periods', [0, 1, 2, 3, 4].map((i) => day(i * 120, i * 120 + 60))],
  ])('refuses %s', (_name, hours) => expect(() => checkHours(hours)).toThrow());
  it('compares periods only within one weekday', () => expect(checkHours([day(480, 720, 1), day(500, 720, 2)])).toHaveLength(2));
});
