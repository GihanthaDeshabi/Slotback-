'use client';
import { useState } from 'react';
import { useSession } from '@/components/shell';
import { Card, Empty, LoadError, PageHead, Skeleton } from '@/components/ui/bits';
import { Field, Input, Select } from '@/components/ui/field';
import { query } from '@/lib/api';
import { useLiveQuery, useOverview, useStaff } from '@/lib/hooks';
import { longDate, shiftDate, shortDate, weekdayDate } from '@/lib/time';
import type { Report } from '@/lib/types';
import { amount, money, plural, toMinor } from '@/lib/utils';

/** One measure, one hue. Each bar has a hover and focus label, and the table below holds every value. */
function SalesChart({ report }: { report: Report }) {
  const [active, setActive] = useState<number | null>(null);
  const { days, currency } = report;
  const top = Math.max(...days.map((d) => d.recoveredSalesMinor));
  if (!top) return <Empty title="No recovered sales in this period">Paid visits that filled a cancelled time appear here.</Empty>;
  const unit = 10 ** Math.floor(Math.log10(top));
  const ceiling = [1, 2, 2.5, 5, 10].map((m) => m * unit).find((m) => m >= top)!;
  const every = Math.ceil(days.length / 10);
  const shown = active === null ? null : days[active];
  return (
    <figure>
      <figcaption className="mb-3 flex min-h-6 flex-wrap items-baseline justify-between gap-2"><span className="font-semibold">Recovered sales by visit date</span><span aria-live="polite" className="tnum text-sm text-muted">{shown ? `${weekdayDate(shown.date)}: ${money(shown.recoveredSalesMinor, currency)}, ${plural(shown.attendedReplacements, 'visit')}` : `${currency}`}</span></figcaption>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
        <div aria-hidden className="tnum flex h-52 flex-col lg:h-[290px] justify-between text-right text-xs text-muted">{[1, 0.5, 0].map((p) => <span key={p} className="-my-2">{amount(ceiling * p, currency)}</span>)}</div>
        <div className="relative h-52 lg:h-[290px]" onMouseLeave={() => setActive(null)}>
          {[0, 50, 100].map((p) => <i key={p} aria-hidden className="absolute inset-x-0 border-t" style={{ top: `${p}%` }} />)}
          <ul className="absolute inset-0 flex items-end">{days.map((d, i) => (
            <li key={d.date} className="h-full min-w-0 flex-1"><button type="button" aria-label={`${weekdayDate(d.date)}: ${money(d.recoveredSalesMinor, currency)}`} onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)} className="flex h-full w-full items-end justify-center px-px hover:bg-tint/60"><i className="block w-full max-w-6 rounded-t-[4px] bg-(--trend-green)" style={{ height: `${(d.recoveredSalesMinor / ceiling) * 100}%` }} /></button></li>
          ))}</ul>
        </div>
        <div aria-hidden className="tnum col-start-2 mt-2 flex text-xs text-muted">{days.map((d, i) => <span key={d.date} className="flex min-w-0 flex-1 justify-center whitespace-nowrap">{i % every === 0 && <span className={(i / every) % 2 ? 'max-sm:hidden' : undefined}>{shortDate(d.date)}</span>}</span>)}</div>
      </div>
    </figure>
  );
}
const Row = ({ label, value, note }: { label: string; value: string; note?: string }) => <div className="flex items-baseline justify-between gap-4 py-2.5"><dt className="min-w-0 text-sm">{label}{note && <span className="block text-[13px] text-muted">{note}</span>}</dt><dd className="tnum text-right font-semibold whitespace-nowrap">{value}</dd></div>;

export function ReportsScreen() {
  const { role, studio } = useSession();
  const { data: overview } = useOverview();
  const { data: staff = [] } = useStaff();
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [staffId, setStaffId] = useState('');
  const [assume, setAssume] = useState({ refillPct: 30, marginPct: 60, extra: 0 });
  const today = overview?.today;
  const { from, to } = range ?? { from: today ? shiftDate(today, -6) : '', to: today ?? '' };
  const valid = !!from && !!to && from <= to;
  const params = query({ from, to, staffId, refillPct: assume.refillPct, marginPct: assume.marginPct, extraCostMinor: toMinor(assume.extra, studio.currency) });
  const { data: r, error, refetch } = useLiveQuery<Report>(['reports', params], `/reports${params}`, role === 'OWNER' && valid);
  if (role !== 'OWNER') return <Empty title="Only the owner can see reports">Ask the owner if you need these figures.</Empty>;
  const number = (key: keyof typeof assume, max: number) => ({ type: 'number', min: 0, max, value: assume[key], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setAssume({ ...assume, [key]: Math.min(max, Math.max(0, Math.round(Number(e.target.value) || 0))) }) });
  return (
    <>
      <PageHead title="Reports">Counts follow the date of the visit, in {studio.city} time.</PageHead>
      <div className="mb-5 grid grid-cols-2 gap-3 sm:flex sm:flex-wrap"><Field label="From" error={from && to && from > to ? 'Must be before the end date.' : undefined}><Input type="date" value={from} max={to} onChange={(e) => setRange({ from: e.target.value, to })} /></Field><Field label="To"><Input type="date" value={to} min={from} onChange={(e) => setRange({ from, to: e.target.value })} /></Field><Field label="Team member" className="col-span-2 sm:w-52"><Select value={staffId} onChange={(e) => setStaffId(e.target.value)}><option value="">Everyone</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field></div>
      {error && !r ? <Card><LoadError error={error} retry={() => void refetch()} /></Card> : !r ? <Skeleton className="h-96" /> : (
        <div className="space-y-5">
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_351px]">
            <Card className="min-w-0 px-5 py-5 md:px-6"><SalesChart report={r} /></Card>
            <Card className="px-6 py-5">
              <h2 className="text-sm font-medium text-muted">Attended recovery rate</h2>
              <p className="tnum mt-1 text-[34px] leading-tight font-semibold tracking-tight">{r.totals.recoveryRate === null ? <span className="text-xl tracking-normal">No eligible openings</span> : `${Math.round(r.totals.recoveryRate * 100)}%`}</p>
              <p className="text-[13px] text-muted">{r.totals.recoveryRate === null ? 'No cancelled time was offered in this period.' : `${plural(r.totals.attendedReplacements, 'attended replacement')} from ${plural(r.totals.eligibleOpenings, 'eligible opening')}`}</p>
              <dl className="mt-4 divide-y border-t"><Row label="Cancellations" value={String(r.totals.cancellations)} /><Row label="Eligible openings" value={String(r.totals.eligibleOpenings)} note="Offered to the waitlist, each slot once" /><Row label="Confirmed replacements" value={String(r.totals.confirmations)} /><Row label="Attended replacements" value={String(r.totals.attendedReplacements)} /><Row label="Replacement no-shows" value={String(r.totals.noShows)} />{r.totals.movedVisits > 0 && <Row label="Moved visits, not counted" value={String(r.totals.movedVisits)} note="The customer gave up another booking for it" />}</dl>
            </Card>
          </div>
          <div className="grid items-start gap-5 lg:grid-cols-2">
            <Card className="px-6 py-5"><h2 className="text-lg font-semibold">Sales</h2><p className="text-[13px] text-muted">Gross amounts that were recorded as paid.</p><dl className="mt-3 divide-y border-t"><Row label="Recovered sales" note="Paid, attended replacements only" value={money(r.totals.recoveredSalesMinor, r.currency)} /><Row label="All sales" note="Every paid visit in the period" value={money(r.totals.totalSalesMinor, r.currency)} /><Row label="All no-shows" value={String(r.totals.allNoShows)} /></dl></Card>
            <Card className="px-6 py-5">
              <h2 className="text-lg font-semibold">Estimated additional contribution</h2><p className="text-[13px] text-muted">An estimate based on your assumptions, not recorded profit. Recovered sales are not all extra income.</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-3"><Field label="Refilled anyway, %"><Input inputMode="numeric" {...number('refillPct', 100)} /></Field><Field label="Kept from a sale, %"><Input inputMode="numeric" {...number('marginPct', 100)} /></Field><Field label={`Extra cost, ${r.currency}`}><Input inputMode="numeric" {...number('extra', 1000000)} /></Field></div>
              <p className="tnum mt-4 text-2xl font-semibold tracking-tight">{money(r.estimate.contributionMinor, r.currency)}</p>
              <p className="mt-1 text-[13px] text-muted">Recovered sales, less the {r.estimate.refillPct}% of openings you would fill without SlotBack, times the {r.estimate.marginPct}% you keep, less {money(r.estimate.extraCostMinor, r.currency)} per extra visit.</p>
            </Card>
          </div>
          <Card className="overflow-hidden"><h2 className="px-6 pt-5 pb-3 text-lg font-semibold">By day</h2>
            <div role="region" aria-label="Figures by day. Scrolls sideways." tabIndex={0} className="overflow-x-auto"><table className="w-full min-w-[680px] text-sm"><thead><tr className="border-y bg-sunken text-left text-[13px] text-muted">{['Date', 'Cancellations', 'Eligible', 'Confirmed', 'Attended', 'No-shows', `Recovered sales, ${r.currency}`].map((h, i) => <th key={h} scope="col" className={i ? 'px-3 py-2.5 text-right font-medium last:pr-6' : 'py-2.5 pr-3 pl-6 font-medium'}>{h}</th>)}</tr></thead>
              <tbody className="divide-y">{r.days.map((d) => <tr key={d.date}><th scope="row" title={longDate(d.date)} className="py-2.5 pr-3 pl-6 text-left font-medium whitespace-nowrap">{weekdayDate(d.date)}</th>{[d.cancellations, d.eligibleOpenings, d.confirmations, d.attendedReplacements, d.noShows, amount(d.recoveredSalesMinor, r.currency)].map((v, i) => <td key={i} className="tnum px-3 py-2.5 text-right last:pr-6 last:font-semibold">{v}</td>)}</tr>)}</tbody></table></div>
          </Card>
        </div>
      )}
    </>
  );
}
