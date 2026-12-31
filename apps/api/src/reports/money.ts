/** Pure report arithmetic. Amounts are integer minor units. */
export interface Replacement { rootOpeningId: string; status: string; paidMinor: number | null; moved: boolean }
export interface Assumptions { refillPct: number; marginPct: number; extraCostMinor: number }

export function summarise(rootOpeningIds: Iterable<string>, replacements: Replacement[]) {
  const eligible = new Set(rootOpeningIds).size;
  const distinct = (rows: Replacement[]) => new Set(rows.map((r) => r.rootOpeningId)).size;
  const genuine = replacements.filter((r) => !r.moved);
  const attended = genuine.filter((r) => r.status === 'COMPLETED');
  const attendedCount = distinct(attended);
  return {
    eligibleOpenings: eligible,
    confirmations: distinct(replacements),
    attendedReplacements: attendedCount,
    noShows: distinct(genuine.filter((r) => r.status === 'NO_SHOW')),
    movedVisits: distinct(replacements.filter((r) => r.moved)),
    /** null = nothing to divide by, which is not the same as 0%. */
    recoveryRate: eligible ? attendedCount / eligible : null,
    recoveredSalesMinor: attended.reduce((sum, r) => sum + (r.paidMinor ?? 0), 0),
  };
}

/** An estimate, not profit: some slots would have been refilled anyway, and every visit has costs. */
export function contribution(salesMinor: number, visits: number, a: Assumptions) {
  const beyondOrdinary = 1 - a.refillPct / 100;
  return Math.round(salesMinor * beyondOrdinary * (a.marginPct / 100) - visits * beyondOrdinary * a.extraCostMinor);
}
