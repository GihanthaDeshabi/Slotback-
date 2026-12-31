import { contribution, Replacement, summarise } from '../../src/reports/money';

const row = (over: Partial<Replacement> = {}): Replacement => ({ rootOpeningId: 'o1', status: 'COMPLETED', paidMinor: 300_000, moved: false, ...over });

describe('recovery figures', () => {
  it('counts only paid, attended replacements as sales', () => {
    const totals = summarise(['o1', 'o2', 'o3', 'o4'], [
      row(), row({ rootOpeningId: 'o2', status: 'NO_SHOW', paidMinor: null }), row({ rootOpeningId: 'o3', paidMinor: null }), row({ rootOpeningId: 'o4', status: 'BOOKED', paidMinor: null }),
    ]);
    expect(totals).toMatchObject({ eligibleOpenings: 4, confirmations: 4, attendedReplacements: 2, noShows: 1, recoveryRate: 0.5, recoveredSalesMinor: 300_000 });
  });
  it('has no rate without eligible openings', () => expect(summarise([], []).recoveryRate).toBeNull());
  it('reports zero, not null, when openings exist but none were attended', () => expect(summarise(['o1'], []).recoveryRate).toBe(0));
  it('counts a slot once when its replacement was cancelled and filled again', () => {
    const totals = summarise(['o1', 'o1'], [row({ status: 'CANCELLED', paidMinor: null }), row()]);
    expect(totals).toMatchObject({ eligibleOpenings: 1, confirmations: 1, attendedReplacements: 1, recoveryRate: 1, recoveredSalesMinor: 300_000 });
  });
  it('leaves out visits moved from another booking', () =>
    expect(summarise(['o1'], [row({ moved: true })])).toMatchObject({ attendedReplacements: 0, movedVisits: 1, recoveredSalesMinor: 0 }));
});

describe('estimated contribution', () => {
  it('removes ordinary refills, applies the margin and subtracts extra costs', () =>
    // 1,000,000 x 70% x 60% - 2 visits x 70% x 10,000
    expect(contribution(1_000_000, 2, { refillPct: 30, marginPct: 60, extraCostMinor: 10_000 })).toBe(406_000));
  it('is zero when every slot would have been refilled anyway', () => expect(contribution(1_000_000, 2, { refillPct: 100, marginPct: 60, extraCostMinor: 500 })).toBe(0));
  it('returns whole minor units', () => expect(Number.isInteger(contribution(333_333, 1, { refillPct: 33, marginPct: 47, extraCostMinor: 0 }))).toBe(true));
});
