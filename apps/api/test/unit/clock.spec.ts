import { Clock } from '../../src/core/clock';
import type { Database } from '../../src/core/database';

const real = new Date('2027-01-05T10:00:00Z');
const demo = new Date('2026-12-30T07:30:00Z');
const clock = new Clock({} as Database);
clock.real = () => real;

describe('business clock', () => {
  it('uses real time without a demo clock', () => expect(clock.read(null)).toEqual(real));
  it('stands still while paused', () => expect(clock.read({ mode: 'PAUSED', demoTime: demo, anchoredAt: new Date(0) })).toEqual(demo));
  it('moves at normal speed while running', () =>
    expect(clock.read({ mode: 'RUNNING', demoTime: demo, anchoredAt: new Date(real.getTime() - 90_000) })).toEqual(new Date(demo.getTime() + 90_000)));
});
