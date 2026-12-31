'use client';
import { CalendarClock, CircleCheck, CircleSlash, Clock3, Phone, RotateCcw, UserRound, UserX, Wallet } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { api, messageOf } from '@/lib/api';
import { BUSINESS } from '@/lib/business';
import { useAction, useBusinessNow, useLiveQuery, useOverview, useStudio } from '@/lib/hooks';
import { day, time, timeRange } from '@/lib/time';
import type { Appointment, AppointmentDetail } from '@/lib/types';
import { firstName, money } from '@/lib/utils';
import { useNotice } from './notice';
import { useNewAppointment, useSession } from './shell';
import { LoadError, Skeleton, Tag } from './ui/bits';
import { Button } from './ui/button';
import { Confirm } from './ui/confirm';
import { Dialog } from './ui/dialog';

export function StatusTag({ a }: { a: Pick<Appointment, 'status' | 'paidMinor'> }) {
  if (a.status === 'COMPLETED') return <Tag tone="good" icon={CircleCheck}>{a.paidMinor === null ? 'Attended, not paid' : 'Attended and paid'}</Tag>;
  if (a.status === 'NO_SHOW') return <Tag tone="bad" icon={UserX}>No-show</Tag>;
  if (a.status === 'CANCELLED') return <Tag icon={CircleSlash}>Cancelled</Tag>;
  return <Tag tone="good" icon={CalendarClock}>Booked</Tag>;
}

export function AppointmentDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { studio } = useSession();
  const { say, warn } = useNotice();
  const edit = useNewAppointment();
  const { data: settings } = useStudio();
  const overview = useOverview();
  const now = useBusinessNow(overview.data?.now, overview.data?.clockRunning ?? false, overview.dataUpdatedAt);
  const { data: a, error, refetch } = useLiveQuery<AppointmentDetail>(['appointment', id], `/appointments/${id}`);
  const [asking, setAsking] = useState<'replace' | 'cancel' | null>(null);
  const zone = studio.timezone;
  const Kind = BUSINESS[studio.type].icon;
  const cancel = useAction((findReplacement: boolean) => api<{ openingId: string | null; notice: string | null }>(`/appointments/${id}/cancel`, { method: 'POST', body: { findReplacement } }), (result) => {
    setAsking(null); onClose();
    if (result.notice) warn(result.notice); else say(result.openingId ? 'Cancelled. SlotBack is asking the waitlist now.' : 'Appointment cancelled.');
  });
  const outcome = useAction((body: { outcome: 'ATTENDED' | 'NO_SHOW'; paid?: boolean }) => api(`/appointments/${id}/outcome`, { method: 'POST', body }), (_, body) => say(body.outcome === 'NO_SHOW' ? 'Recorded as a no-show.' : body.paid ? 'Recorded as attended and paid.' : 'Recorded as attended.'));

  const started = !!a && Date.parse(a.startsAt) <= now;
  const row = 'flex gap-3 [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted';
  return (
    <Dialog open side onOpenChange={(o) => !o && onClose()} title={a?.customerName ?? 'Appointment'} description={a && <StatusTag a={a} />}>
      {error && !a ? <LoadError error={error} retry={() => void refetch()} /> : !a ? <div className="space-y-3"><Skeleton className="h-6 w-2/3" /><Skeleton className="h-6 w-1/2" /><Skeleton className="h-40" /></div> : (
        <div className="space-y-6">
          <dl className="space-y-3 text-[15px]">
            <div className={row}><Clock3 aria-hidden /><dt className="sr-only">Time</dt><dd><span className="font-semibold">{timeRange(a.startsAt, a.endsAt, zone)}</span><span className="block text-sm text-muted">{day(a.startsAt, zone)}, {a.durationMin} min{a.bufferMin > 0 && `, then ${a.bufferMin} min to prepare`}</span></dd></div>
            <div className={row}><Kind aria-hidden /><dt className="sr-only">Service</dt><dd>{a.serviceName}<span className="block text-sm text-muted">with {a.staffName}</span></dd></div>
            <div className={row}><Wallet aria-hidden /><dt className="sr-only">Price</dt><dd className="tnum">{money(a.priceMinor, studio.currency)}</dd></div>
            {a.customerPhone && <div className={row}><Phone aria-hidden /><dt className="sr-only">Phone</dt><dd className="tnum">{a.customerPhone}</dd></div>}
            <div className={row}><UserRound aria-hidden /><dt className="sr-only">Customer</dt><dd><Link href={`/customers?id=${a.customerId}`} className="font-semibold text-link underline-offset-4 hover:underline">Customer history</Link></dd></div>
            {(a.openingId ?? a.recoveryId) && <div className={row}><RotateCcw aria-hidden /><dt className="sr-only">Recovery</dt><dd><Link href={`/recoveries/${a.openingId ?? a.recoveryId}`} className="font-semibold text-link underline-offset-4 hover:underline">{a.openingId ? 'Booked through a recovery' : 'See the recovery'}</Link></dd></div>}
          </dl>
          {a.notes && <p className="rounded-lg bg-sunken px-3 py-2.5 text-sm whitespace-pre-wrap">{a.notes}</p>}
          {outcome.error && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-sm font-medium text-danger">{messageOf(outcome.error)}</p>}
          {a.status === 'BOOKED' && started && (
            <div className="space-y-2"><h3 className="text-sm font-semibold">How did it go?</h3>
              <Button variant="primary" className="w-full" busy={outcome.isPending} onClick={() => outcome.mutate({ outcome: 'ATTENDED', paid: true })}><CircleCheck />Attended and paid</Button>
              <div className="grid grid-cols-2 gap-2"><Button disabled={outcome.isPending} onClick={() => outcome.mutate({ outcome: 'ATTENDED' })}>Attended, not paid</Button><Button disabled={outcome.isPending} onClick={() => outcome.mutate({ outcome: 'NO_SHOW' })}>No-show</Button></div>
            </div>
          )}
          {a.status === 'COMPLETED' && a.paidMinor === null && <Button variant="primary" className="w-full" busy={outcome.isPending} onClick={() => outcome.mutate({ outcome: 'ATTENDED', paid: true })}><Wallet />Mark as paid</Button>}
          {a.status === 'BOOKED' && !started && (
            <div className="space-y-2">
              <Button variant="primary" className="w-full" onClick={() => setAsking('replace')}><RotateCcw />Cancel & find a replacement</Button>
              <div className="grid grid-cols-2 gap-2"><Button onClick={() => { edit({ edit: a }); onClose(); }}>Change or move</Button><Button variant="danger" onClick={() => setAsking('cancel')}>Cancel only</Button></div>
            </div>
          )}
          {a.history.length > 0 && <section><h3 className="mb-2 text-sm font-semibold">History</h3><ul className="divide-y rounded-lg border text-sm">{a.history.map((h) => <li key={h.id} className="flex justify-between gap-3 px-3 py-2.5"><span className="min-w-0"><span className="font-medium">{h.title}</span><span className="block text-[13px] text-muted">{h.detail ? `${h.detail}, ` : ''}{h.actorName}</span></span><time dateTime={h.at} className="tnum shrink-0 text-right text-xs text-muted">{day(h.at, zone)}<br />{time(h.at, zone)}</time></li>)}</ul></section>}
          <Confirm open={asking !== null} onOpenChange={(o) => !o && setAsking(null)} danger={asking === 'cancel'} busy={cancel.isPending} error={cancel.error ? messageOf(cancel.error) : null} onConfirm={() => cancel.mutate(asking === 'replace')}
            title={`Cancel ${firstName(a.customerName)}’s ${a.serviceName.toLowerCase()}?`} confirm={asking === 'replace' ? 'Cancel & find a replacement' : 'Cancel appointment'} cancel="Keep appointment">
            <p>{firstName(a.customerName)}’s {time(a.startsAt, zone)} visit with {a.staffName} ends now and cannot be restored.</p>
            {asking === 'replace' ? <p>SlotBack then offers the time to the first eligible person on the waitlist. They have {settings?.offerMinutes ?? 10} minutes to reply, and nothing is booked until you confirm. Messages are simulated: they stay on this computer.</p> : <p>The time becomes free. Nobody on the waitlist is contacted.</p>}
          </Confirm>
        </div>
      )}
    </Dialog>
  );
}
