'use client';
import { CalendarCheck, ChevronRight, CircleSlash, Hourglass, Moon, Send } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Countdown } from '@/components/recovery-panel';
import { useSession } from '@/components/shell';
import { Card, Empty, LoadError, PageHead, Pager, Segments, Skeleton, Tag } from '@/components/ui/bits';
import { useBusinessNow, useLiveQuery, useOverview } from '@/lib/hooks';
import { dayTime } from '@/lib/time';
import type { OpeningStatus, Page, RecoverySummary } from '@/lib/types';
import { money } from '@/lib/utils';

const TAG = {
  HELD: ['warn', Hourglass, 'Confirm the hold'], OFFERING: ['warn', Send, 'On offer'], WAITING: ['plain', Moon, 'Quiet hours'], EXHAUSTED: ['bad', CircleSlash, 'No one else to ask'], FILLED: ['good', CalendarCheck, 'Filled'], CLOSED: ['plain', CircleSlash, 'Closed'],
} as const;
export function OpeningTag({ status }: { status: OpeningStatus }) { const [tone, icon, label] = TAG[status]; return <Tag tone={tone} icon={icon}>{label}</Tag>; }

type View = 'all' | 'live' | 'filled' | 'exhausted' | 'closed';
export function RecoveriesScreen() {
  const { studio } = useSession();
  const overview = useOverview();
  const now = useBusinessNow(overview.data?.now, overview.data?.clockRunning ?? false, overview.dataUpdatedAt);
  const [view, setView] = useState<View>('all');
  const [page, setPage] = useState(1);
  const { data, error, refetch } = useLiveQuery<Page<RecoverySummary> & { counts: Partial<Record<OpeningStatus, number>> }>(['recoveries', view, page], `/recoveries?view=${view}&page=${page}&pageSize=15`);
  const n = (...s: OpeningStatus[]) => s.reduce((sum, k) => sum + (data?.counts[k] ?? 0), 0);
  return (
    <>
      <PageHead title="Recoveries">Every cancelled time that was offered to the waitlist, with who was asked and why others were skipped.</PageHead>
      <Segments className="mb-4" label="Show" value={view} onChange={(v) => { setView(v); setPage(1); }} options={[
        { value: 'all', label: 'All', count: n('HELD', 'OFFERING', 'WAITING', 'EXHAUSTED', 'FILLED', 'CLOSED') }, { value: 'live', label: 'Active', count: n('HELD', 'OFFERING', 'WAITING') }, { value: 'filled', label: 'Filled', count: n('FILLED') }, { value: 'exhausted', label: 'No one left', count: n('EXHAUSTED') }, { value: 'closed', label: 'Closed', count: n('CLOSED') },
      ]} />
      <Card className="overflow-hidden">
        {error && !data ? <LoadError error={error} retry={() => void refetch()} /> : !data ? <div className="space-y-3 p-5"><Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="h-14" /></div> : !data.items.length ? <Empty title="Nothing here">{view === 'all' ? 'Cancel a booking and choose to find a replacement. It appears here.' : 'No recovery has this status now.'}</Empty> : (
          <ul className="divide-y">{data.items.map((r) => (
            <li key={r.id}><Link href={`/recoveries/${r.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 px-4 py-4 hover:bg-sunken md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_170px_20px] md:px-5">
              <span className="min-w-0"><span className="block font-semibold">{dayTime(r.startsAt, studio.timezone)}</span><span className="block truncate text-[13px] text-muted">{r.serviceName} with {r.staffName}, {money(r.priceMinor, studio.currency)}</span></span>
              <span className="min-w-0 text-sm max-md:order-3 max-md:col-span-2"><span className="block truncate">{r.customerName ?? r.closeReason ?? (r.status === 'EXHAUSTED' ? 'Waiting for your decision' : '')}</span>{r.deadline && <Countdown record={r} now={now} />}</span>
              <span className="justify-self-end md:justify-self-start"><OpeningTag status={r.status} /></span><ChevronRight aria-hidden className="size-4 text-muted max-md:hidden" />
            </Link></li>
          ))}</ul>
        )}
        {data && <Pager {...data} onPage={setPage} />}
      </Card>
    </>
  );
}
