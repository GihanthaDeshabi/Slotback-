'use client';
import {
  ArrowRight, CalendarCheck, CalendarX, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, CircleSlash, Hourglass, Moon, Search, Send, SkipForward, Timer, TimerOff, UserCheck, UserMinus, UserX,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { api, codeOf, messageOf } from '@/lib/api';
import { useAction, useBusinessNow, useLiveQuery } from '@/lib/hooks';
import { countdown, dayTime, time } from '@/lib/time';
import type { RecoveryDetail, RecoverySummary, TimelineItem } from '@/lib/types';
import { cn, firstName, money } from '@/lib/utils';
import { Contours } from './logo';
import { useNotice } from './notice';
import { useNewAppointment, useSession } from './shell';
import { Avatar, Card } from './ui/bits';
import { Button } from './ui/button';
import { Confirm } from './ui/confirm';
import { Field, Input } from './ui/field';

const ICONS: Record<string, LucideIcon> = {
  'appointment.cancelled': CalendarX, 'offer.sent': Send, 'offer.expired': TimerOff, 'offer.declined': UserMinus, 'offer.withdrawn': CircleSlash, 'customer.left': UserMinus, 'candidate.skipped': SkipForward,
  'hold.placed': Hourglass, 'hold.expired': TimerOff, 'booking.confirmed': CalendarCheck, 'visit.attended': UserCheck, 'visit.no_show': UserX, 'opening.exhausted': CircleSlash, 'opening.conflict': CircleAlert,
  'opening.closed': CircleSlash, 'opening.search': Search, 'quiet.wait': Moon, 'replacement.cancelled': CalendarX, 'replacement.moved': CalendarX,
};
export function Timeline({ items, zone, withActor }: { items: TimelineItem[]; zone: string; withActor?: boolean }) {
  return (
    <ol className="relative">
      {items.map((e, index) => {
        const Icon = ICONS[e.type] ?? CircleCheck;
        return (
          <li key={e.id} className="relative flex gap-3 pb-[17px] last:pb-0">
            {index < items.length - 1 && <i aria-hidden className="absolute top-8 bottom-0 left-[14.5px] border-l" />}
            <span aria-hidden className="grid size-[30px] shrink-0 place-items-center rounded-full bg-tint text-link"><Icon className="size-3.5" /></span>
            <div className="min-w-0 flex-1"><p className="text-sm leading-tight font-semibold">{e.title}</p>{e.detail && <p className="mt-0.5 text-[13px] text-muted">{e.detail}</p>}{withActor && <p className="mt-0.5 text-xs text-faint">{e.actorName}</p>}</div>
            <time dateTime={e.at} className="tnum pt-px text-xs whitespace-nowrap text-muted">{time(e.at, zone).toUpperCase()}</time>
          </li>
        );
      })}
    </ol>
  );
}
/** The overview keeps the events that explain the present. The full record keeps all of them. */
export function compact(items: TimelineItem[], waiting: boolean) {
  const lead = items.findIndex((e) => e.type !== 'candidate.skipped');
  return items.filter((e, i) => e.type !== 'candidate.skipped' && (i === lead || e.type !== 'offer.sent'))
    .map((e, i) => (i === 0 && e.type === 'offer.sent' && waiting ? { ...e, detail: 'Waiting for a response' } : e));
}

/** Time left on the server's clock. Read out once by its label, not every second. */
export function Countdown({ record, now, compactLabel }: { record: RecoverySummary; now: number; compactLabel?: boolean }) {
  if (!record.deadline || !record.windowStart) return null;
  const left = Math.max(0, Date.parse(record.deadline) - now);
  const total = Date.parse(record.deadline) - Date.parse(record.windowStart);
  return <span role="timer" aria-live="off" data-left={left / total} className="tnum inline-flex items-center gap-2.5 text-[15px] font-bold whitespace-nowrap text-clay"><Timer aria-hidden className="size-4" />{countdown(left)}{!compactLabel && <span className="sr-only"> left</span>}</span>;
}
export function Progress({ from, to, now, label }: { from: string; to: string; now: number; label: string }) {
  const part = Math.min(1, Math.max(0, (Date.parse(to) - now) / (Date.parse(to) - Date.parse(from))));
  return <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(part * 100)} className="h-1 overflow-hidden rounded-full bg-track"><i className="block h-full rounded-full bg-progress" style={{ width: `${part * 100}%` }} /></div>;
}

/** Confirm, report a conflict, search again or close. Used by the panel and the record page. */
export function RecoveryActions({ record, stacked }: { record: RecoveryDetail; stacked?: boolean }) {
  const { say } = useNotice();
  const { studio } = useSession();
  const book = useNewAppointment();
  const [asking, setAsking] = useState<'conflict' | 'close' | null>(null);
  const [reason, setReason] = useState('');
  const post = (action: string, body?: object) => api(`/recoveries/${record.id}/${action}`, { method: 'POST', body: body ?? {} });
  const confirm = useAction(() => post('confirm'), () => say(`Booking confirmed for ${record.customerName ?? 'the customer'}.`));
  const report = useAction(() => post('conflict', reason ? { reason } : {}), () => { setAsking(null); say('The hold was released and the customer was told.'); });
  const search = useAction(() => post('search'), () => say('The waitlist was searched again.'));
  const close = useAction(() => post('close'), () => { setAsking(null); say('The opening was closed.'); });
  const failure = confirm.error ?? search.error;
  const simulate = useAction(() => api('/demo/clash', { method: 'POST', body: { recoveryId: record.id } }), () => say('Practice: other work now occupies this time in the diary.'));
  const row = cn('flex gap-2', stacked ? 'flex-col' : 'flex-wrap');
  return (
    <div className="space-y-3">
      {record.status === 'HELD' && record.diary && (
        <p className={cn('flex gap-2 rounded-lg px-3 py-2.5 text-[13px] font-medium', record.diary.clear ? 'bg-good-soft text-good' : 'bg-danger-soft text-danger')}>
          {record.diary.clear ? <CircleCheck aria-hidden className="mt-px size-4 shrink-0" /> : <CircleAlert aria-hidden className="mt-px size-4 shrink-0" />}<span><strong className="font-bold">{record.diary.clear ? 'Diary checked. ' : 'Diary conflict. '}</strong>{record.diary.message}</span>
        </p>
      )}
      {failure && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-[13px] font-medium text-danger">{codeOf(failure) === 'DIARY_CONFLICT' ? 'Not confirmed. Report the conflict to tell the customer.' : <>{confirm.error && 'Not confirmed. '}{messageOf(failure)}</>}</p>}
      {record.status === 'HELD' && (
        <div className={row}>
          <Button variant="primary" busy={confirm.isPending} onClick={() => confirm.mutate()}><CalendarCheck />Confirm booking</Button>
          <Button onClick={() => { setReason(''); setAsking('conflict'); }}>Report a conflict</Button>
          {studio.isDemo && record.diary?.clear && <Button variant="quiet" size="sm" busy={simulate.isPending} onClick={() => simulate.mutate()}>Practice: add a clash</Button>}
        </div>
      )}
      {record.status === 'EXHAUSTED' && (
        <div className={row}>
          <Button variant="primary" busy={search.isPending} onClick={() => search.mutate()}><Search />Search again</Button>
          <Button onClick={() => book({ staffId: record.staffId, startsAt: record.startsAt })}>Book it directly</Button>
        </div>
      )}
      {!stacked && ['OFFERING', 'WAITING', 'EXHAUSTED'].includes(record.status) && <Button variant="danger" onClick={() => setAsking('close')}>Close this opening</Button>}
      <Confirm open={asking === 'conflict'} onOpenChange={(o) => !o && setAsking(null)} title="Is this time already taken?" confirm="Release and tell the customer" danger busy={report.isPending} error={report.error ? messageOf(report.error) : null} onConfirm={() => report.mutate()}>
        <p>{record.customerName ? firstName(record.customerName) : 'The customer'} will see that the time is no longer available. SlotBack stops offering it and marks it as busy.</p>
        <Field label="What is in the diary? (optional)"><Input value={reason} maxLength={80} placeholder="Other work" onChange={(e) => setReason(e.target.value)} /></Field>
      </Confirm>
      <Confirm open={asking === 'close'} onOpenChange={(o) => !o && setAsking(null)} title="Close this opening?" confirm="Close opening" danger busy={close.isPending} error={close.error ? messageOf(close.error) : null} onConfirm={() => close.mutate()}>
        <p>SlotBack stops looking for a replacement. If an offer is open, it is withdrawn and that customer is told.</p>
      </Confirm>
    </div>
  );
}

export function LivePanel({ live, lead, now, running, receivedAt }: { live: RecoverySummary[]; lead: RecoveryDetail; now: string; running: boolean; receivedAt: number }) {
  const { studio } = useSession();
  const [chosen, setChosen] = useState<string | null>(null);
  const index = Math.max(0, live.findIndex((r) => r.id === chosen));
  const current = live[index] ?? lead;
  const other = useLiveQuery<RecoveryDetail>(['recovery', current.id], `/recoveries/${current.id}`, current.id !== lead.id);
  const record = current.id === lead.id ? lead : other.data?.id === current.id ? other.data : null;
  const clock = useBusinessNow(now, running, receivedAt);
  const step = (by: number) => setChosen(live[(index + by + live.length) % live.length]!.id);
  const zone = studio.timezone;
  const words = { HELD: 'Accepted, waiting for you', OFFERING: 'Awaiting reply', EXHAUSTED: 'No one else to ask', WAITING: 'Quiet hours', FILLED: 'Filled', CLOSED: 'Closed' }[current.status];
  return (
    <>
      <Card aria-label="Live recovery" className="overflow-hidden">
        <div className="on-dark relative bg-forest px-6 pt-[22px] pb-[18px] text-on-forest">
          <Contours className="top-0 right-0 h-full w-[150px]" />
          <div className="relative">
            <div className="flex h-4 items-center justify-between">
              <p className="eyebrow flex items-center gap-2.5 text-lime"><i aria-hidden className="size-[7px] rounded-full bg-lime ring-4 ring-lime/20" />Live recovery</p>
              {live.length > 1 && <span className="tnum -mr-3 flex items-center text-xs font-semibold"><button type="button" aria-label="Previous recovery" onClick={() => step(-1)} className="grid size-9 place-items-center rounded-lg hover:bg-white/10"><ChevronLeft className="size-4" /></button>{index + 1} of {live.length}<button type="button" aria-label="Next recovery" onClick={() => step(1)} className="grid size-9 place-items-center rounded-lg hover:bg-white/10"><ChevronRight className="size-4" /></button></span>}
            </div>
            <p className="display mt-3 text-[37px] leading-[1.25]">{time(current.startsAt, zone)}</p>
            <p className="mt-1 text-sm text-on-forest-muted">{current.serviceName} · {current.durationMin} min · {money(current.priceMinor, studio.currency)}</p>
          </div>
        </div>
        <div className="px-6 pt-[22px] pb-[21px]">
          <div className="flex items-center gap-3">
            {current.customerName && <Avatar name={current.customerName} />}
            <div className="min-w-0 flex-1"><p className="text-[13px] leading-tight text-muted">{words}</p><p className="truncate text-[15px] font-semibold">{current.customerName ?? (current.status === 'WAITING' && current.resumeAt ? `Offers resume at ${time(current.resumeAt, zone)}` : current.staffName)}</p></div>
            <Countdown record={current} now={clock} />
          </div>
          {current.deadline && current.windowStart && <div className="mt-5"><Progress from={current.windowStart} to={current.deadline} now={clock} label="Time left" /><p className="sr-only">Deadline {time(current.deadline, zone)}</p></div>}
          {current.status === 'OFFERING' && <p className="mt-4 text-[13px] text-muted">{SIMULATED}</p>}
          <div className="mt-5 space-y-3">
            {record && (record.status === 'HELD' || record.status === 'EXHAUSTED') && <RecoveryActions key={record.id} record={record} stacked />}
            <Button asChild className="w-full bg-sunken"><Link href={`/recoveries/${current.id}`}>View recovery<ArrowRight /></Link></Button>
          </div>
        </div>
      </Card>
      {record && (
        <Card className="px-6 pt-[18px] pb-[22px]">
          <div className="mb-5 flex items-baseline justify-between"><h2 className="text-lg font-semibold">Recovery timeline</h2><span className="text-[13px] text-muted">Today</span></div>
          <Timeline items={compact(record.timeline, record.status === 'OFFERING').slice(0, 3)} zone={zone} />
        </Card>
      )}
    </>
  );
}
/** Shown wherever an offer is out, because no provider is connected in this version. */
export const SIMULATED = 'Simulated message: kept on this computer, not sent.';
export const openingWhen = (r: RecoverySummary, zone: string) => dayTime(r.startsAt, zone);
