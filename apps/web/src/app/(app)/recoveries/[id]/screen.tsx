'use client';
import { ArrowLeft, CircleCheck, SkipForward } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { AppointmentDrawer, StatusTag } from '@/components/appointment-drawer';
import { Contours } from '@/components/logo';
import { SIMULATED, Countdown, Progress, RecoveryActions, Timeline } from '@/components/recovery-panel';
import { useSession } from '@/components/shell';
import { Avatar, Card, LoadError, Skeleton } from '@/components/ui/bits';
import { Button } from '@/components/ui/button';
import { useBusinessNow, useLiveQuery, useOverview } from '@/lib/hooks';
import { day, time, timeRange } from '@/lib/time';
import type { RecoveryDetail } from '@/lib/types';
import { money } from '@/lib/utils';
import { OpeningTag } from '../screen';

export function RecordScreen({ id }: { id: string }) {
  const { studio } = useSession();
  const zone = studio.timezone;
  const overview = useOverview();
  const now = useBusinessNow(overview.data?.now, overview.data?.clockRunning ?? false, overview.dataUpdatedAt);
  const { data: r, error, refetch } = useLiveQuery<RecoveryDetail>(['recovery', id], `/recoveries/${id}`);
  const [open, setOpen] = useState<string | null>(null);
  if (!r) return error ? <LoadError error={error} retry={() => void refetch()} /> : <div aria-busy="true" className="space-y-5"><Skeleton className="h-10 w-60" /><Skeleton className="h-64" /></div>;
  const facts: [string, string][] = [['With', r.staffName], ['Length', `${r.durationMin} min`], ['Price', money(r.priceMinor, studio.currency)], ['Original customer', r.originalCustomerName], ['Opened', `${day(r.createdAt, zone)}, ${time(r.createdAt, zone)}`]];
  const live = ['HELD', 'OFFERING', 'WAITING', 'EXHAUSTED'].includes(r.status);
  return (
    <>
      <Link href="/recoveries" className="mb-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-link underline-offset-4 hover:underline"><ArrowLeft aria-hidden className="size-4" />All recoveries</Link>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_351px]">
        <div className="min-w-0 space-y-5">
          <Card className="overflow-hidden">
            <div className="on-dark relative bg-forest px-6 py-6 text-on-forest"><Contours className="top-0 right-0 h-full w-[170px]" /><div className="relative"><p className="eyebrow text-lime">{day(r.startsAt, zone)}</p><h1 className="display mt-2 text-[34px] leading-tight md:text-[40px]">{timeRange(r.startsAt, r.endsAt, zone)}</h1><p className="mt-1 text-on-forest-muted">{r.serviceName}</p></div></div>
            <div className="space-y-5 p-6">
              <div className="flex flex-wrap items-center gap-3">
                <OpeningTag status={r.status} />{r.closeReason && <span className="text-sm text-muted">{r.closeReason}</span>}
                {r.customerName && <span className="flex min-w-0 items-center gap-2 font-semibold"><Avatar name={r.customerName} className="size-8 text-[11px]" /><span className="truncate">{r.customerName}</span></span>}<span className="ml-auto"><Countdown record={r} now={now} /></span>
              </div>
              {r.deadline && r.windowStart && <div><Progress from={r.windowStart} to={r.deadline} now={now} label="Time left" /><p className="mt-2 text-[13px] text-muted">{r.status === 'HELD' ? 'Confirm by' : 'Reply by'} {time(r.deadline, zone)}</p></div>}
              {r.status === 'WAITING' && r.resumeAt && <p className="text-sm text-muted">Quiet hours are on. The first offer goes out at {time(r.resumeAt, zone)}.</p>}
              {r.status === 'EXHAUSTED' && <p className="text-sm text-muted">Everyone who fits has been asked. Add someone to the waitlist and search again, book the time directly, or close the opening.</p>}
              {r.status === 'OFFERING' && <p className="text-[13px] text-muted">{SIMULATED}</p>}
              {live && <RecoveryActions key={r.id} record={r} />}
              {r.replacement && <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-sunken px-4 py-3"><StatusTag a={{ status: r.replacement.status as 'BOOKED', paidMinor: r.replacement.paidMinor }} /><Button size="sm" onClick={() => setOpen(r.replacement!.appointmentId)}>Open the booking</Button></div>}
              <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-t pt-5 text-sm sm:grid-cols-3">{facts.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-[13px] text-muted">{k}</dt><dd className="font-medium break-words">{v}</dd></div>)}</dl>
            </div>
          </Card>
          <Card className="overflow-hidden"><h2 className="px-6 pt-5 text-lg font-semibold">Who was considered</h2><p className="px-6 pb-3 text-[13px] text-muted">In queue order. Only staff see these reasons.</p>
            {r.candidates.length ? <ol className="divide-y border-t">{r.candidates.map((c) => <li key={c.id} className="flex items-start gap-3 px-6 py-3.5">{c.offered ? <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-good" /> : <SkipForward aria-hidden className="mt-0.5 size-4 shrink-0 text-muted" />}<div className="min-w-0 flex-1"><p className="text-sm font-semibold">{c.customerName}<span className="ml-2 font-normal text-muted">{c.offered ? 'Offered' : 'Skipped'}</span></p><p className="text-[13px] text-muted">{c.reason}</p></div><time dateTime={c.decidedAt} className="tnum text-xs text-muted">{time(c.decidedAt, zone)}</time></li>)}</ol> : <p className="border-t px-6 py-6 text-sm text-muted">No one has been considered yet.</p>}
          </Card>
        </div>
        <Card className="px-6 py-5"><h2 className="mb-5 text-lg font-semibold">Full record</h2><Timeline items={r.timeline} zone={zone} withActor /></Card>
      </div>
      {open && <AppointmentDrawer id={open} onClose={() => setOpen(null)} />}
    </>
  );
}
