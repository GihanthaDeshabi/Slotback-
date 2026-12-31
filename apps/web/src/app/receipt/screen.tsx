'use client';
import { useQuery } from '@tanstack/react-query';
import { CalendarCheck, CircleSlash, Hourglass, WifiOff } from 'lucide-react';
import { CustomerFrame } from '@/components/customer-frame';
import { Skeleton } from '@/components/ui/bits';
import { Button } from '@/components/ui/button';
import { VisitCard } from '@/components/visit-card';
import { ApiError, api, messageOf } from '@/lib/api';
import { useBusinessNow } from '@/lib/hooks';
import { useHashToken } from '@/lib/token';
import { time } from '@/lib/time';
import type { PublicReceipt } from '@/lib/types';
import { cn } from '@/lib/utils';

const text = (d: PublicReceipt): [string, string] => ({
  PENDING: [`Waiting for ${d.studioName} to confirm`, `Your time is held, but it is not booked yet. You will have an answer by ${time(d.expiresAt, d.timezone)}. You can keep this page open or come back to it.`],
  CONFIRMED: ['You’re booked', `${d.studioName} confirmed your visit, ${d.firstName}. See you then.`],
  NOT_CONFIRMED: ['The hold has ended', 'Nobody confirmed the time, so nothing is booked. You keep your place on the waitlist.'],
  UNAVAILABLE: ['That time is no longer available', 'There was a clash in the diary, so nothing is booked. We are sorry. You keep your place on the waitlist.'],
  CANCELLED: ['This visit was cancelled', 'It is no longer booked. Contact the business if you did not expect this.'],
}[d.state] as [string, string]);

/** Read-only: this page can show the result but can never act. */
export function ReceiptScreen() {
  const token = useHashToken();
  const receipt = useQuery<PublicReceipt>({
    queryKey: ['receipt', token], enabled: !!token, retry: 1, refetchInterval: (q) => (q.state.data?.state === 'PENDING' || !q.state.data ? 3000 : 20_000),
    queryFn: ({ signal }) => api<PublicReceipt>('/public/receipt', { headers: { 'x-receipt-token': token ?? '' }, signal }),
  });
  const { data } = receipt;
  const now = useBusinessNow(data?.now, data?.clockRunning ?? false, receipt.dataUpdatedAt);
  if (token === '' || (receipt.error instanceof ApiError && receipt.error.status === 404)) return <CustomerFrame><h1 className="display text-[34px]">This link does not work</h1><p className="mt-2 text-muted">Contact the business to check your visit.</p></CustomerFrame>;
  if (!data) return <CustomerFrame>{receipt.error ? <div role="alert"><h1 className="display text-[34px]">You seem to be offline</h1><p className="mt-2 text-muted">{messageOf(receipt.error)}</p><Button className="mt-5 w-full" size="lg" onClick={() => void receipt.refetch()}>Try again</Button></div> : <div aria-busy="true" aria-label="Loading your visit"><Skeleton className="h-10 w-3/4" /><Skeleton className="mt-9 h-72" /></div>}</CustomerFrame>;
  const [title, body] = text(data);
  const Icon = data.state === 'PENDING' ? Hourglass : data.state === 'CONFIRMED' ? CalendarCheck : CircleSlash;
  return (
    <CustomerFrame studio={{ name: data.studioName, city: data.city }}>
      <div role="status">
        <span aria-hidden className={cn('mb-4 grid size-12 place-items-center rounded-full', data.state === 'PENDING' ? 'bg-clay-badge text-clay' : data.state === 'CONFIRMED' ? 'bg-good-soft text-good' : 'bg-track text-muted')}><Icon className="size-[22px]" /></span>
        <h1 className="display text-[34px] leading-[1.15]">{title}</h1><p className="mt-2.5 text-[15px] text-muted">{body}</p>
      </div>
      {(data.state === 'PENDING' || data.state === 'CONFIRMED') && <div className="mt-6"><VisitCard visit={data} now={now} promise="Answer by" window={data.state === 'PENDING' ? { from: data.heldAt, to: data.expiresAt } : undefined} /></div>}
      {receipt.isError && <p role="status" className="mt-4 flex items-center justify-center gap-2 text-sm font-medium text-clay"><WifiOff aria-hidden className="size-4" />Offline. Reconnecting…</p>}
    </CustomerFrame>
  );
}
