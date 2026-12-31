'use client';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowRight, WifiOff } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CustomerFrame } from '@/components/customer-frame';
import { Skeleton } from '@/components/ui/bits';
import { Button } from '@/components/ui/button';
import { Confirm } from '@/components/ui/confirm';
import { VisitCard } from '@/components/visit-card';
import { ApiError, api, messageOf } from '@/lib/api';
import { useBusinessNow } from '@/lib/hooks';
import { useHashToken } from '@/lib/token';
import type { PublicOffer } from '@/lib/types';

const ENDED: Record<Exclude<PublicOffer['state'], 'OPEN'>, [string, string]> = {
  EXPIRED: ['This offer has expired', 'The time to reply has passed, so we asked the next person. You keep your place on the waitlist.'],
  DECLINED: ['You declined this time', 'Thanks for letting us know. If you did not leave the waitlist, we will write when another time opens up.'],
  WITHDRAWN: ['This time is no longer available', 'The business needed this time back. You keep your place on the waitlist.'],
  ACCEPTED: ['This link has been used', 'You already accepted this offer. The page that opened after you accepted shows whether it was confirmed.'],
};
/** One key per offer and browser, so a retry after a lost reply returns the same receipt. */
function acceptKey(token: string) {
  const name = `sb-tap-${token.slice(0, 12)}`;
  const saved = sessionStorage.getItem(name) ?? crypto.randomUUID();
  sessionStorage.setItem(name, saved);
  return saved;
}

export function OfferScreen() {
  const token = useHashToken();
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const headers = { 'x-offer-token': token ?? '' };
  const offer = useQuery<PublicOffer>({
    queryKey: ['offer', token], enabled: !!token, refetchInterval: (q) => (q.state.data && q.state.data.state !== 'OPEN' ? false : 4000), retry: 1,
    queryFn: ({ signal }) => api<PublicOffer>('/public/offer', { headers, signal }),
  });
  const { data } = offer;
  const now = useBusinessNow(data?.now, data?.clockRunning ?? false, offer.dataUpdatedAt);
  const onSettled = () => void offer.refetch();
  const accept = useMutation({ mutationFn: () => api<{ receipt: string }>('/public/offer/accept', { method: 'POST', headers: { ...headers, 'idempotency-key': acceptKey(token!) } }), onSuccess: ({ receipt }) => router.replace(`/receipt#${receipt}`), onError: onSettled });
  const decline = useMutation({ mutationFn: () => api('/public/offer/decline', { method: 'POST', headers }), onSettled });
  const leave = useMutation({ mutationFn: () => api('/public/offer/opt-out', { method: 'POST', headers }), onSuccess: () => setLeaving(false), onSettled });

  const missing = token === '' || (offer.error instanceof ApiError && offer.error.status === 404);
  if (missing) return <CustomerFrame><h1 className="display text-[34px]">This link does not work</h1><p className="mt-2 text-muted">Open the full link from your message. If it still fails, contact the business.</p></CustomerFrame>;
  if (!data) {
    return <CustomerFrame>{offer.error ? <div role="alert"><h1 className="display text-[34px]">You seem to be offline</h1><p className="mt-2 text-muted">{messageOf(offer.error)}</p><Button className="mt-5 w-full" size="lg" onClick={() => void offer.refetch()}>Try again</Button></div> : <div aria-busy="true" aria-label="Loading your offer"><Skeleton className="h-10 w-3/4" /><Skeleton className="mt-9 h-80" /></div>}</CustomerFrame>;
  }
  const studio = { name: data.studioName, city: data.city };
  const state = data.state === 'OPEN' && now >= Date.parse(data.expiresAt) ? 'EXPIRED' : data.state;
  if (state !== 'OPEN' && !accept.isSuccess) {
    const [title, text] = leave.isSuccess ? ['You left the waitlist', 'We will not send you more offers. You can join again on the public waitlist page.'] : ENDED[state];
    return <CustomerFrame studio={studio}><div role="status"><h1 className="display text-[36px] leading-tight">{title}</h1><p className="mt-3 text-[15px] text-muted">{text}</p></div></CustomerFrame>;
  }
  const busy = accept.isPending || accept.isSuccess || decline.isPending || leave.isPending;
  const problem = accept.error ?? decline.error;
  return (
    <CustomerFrame studio={studio}>
      <h1 className="display text-[36px] leading-[1.25] max-[380px]:text-[32px]">A time opened up</h1>
      <p className="mt-0.5 text-[15px] text-muted">Hi {data.firstName}, we have a spot for your {data.serviceName.toLowerCase()}.</p>
      <div className="mt-[25px]"><VisitCard visit={data} now={now} window={{ from: data.sentAt, to: data.expiresAt }} promise="Reply by" /></div>
      {offer.isError && <p role="status" className="mt-4 flex items-center justify-center gap-2 text-sm font-medium text-clay"><WifiOff aria-hidden className="size-4" />Offline. Reconnecting…</p>}
      <p className="mx-auto mt-6 max-w-[312px] text-center text-sm leading-[22px] text-muted">Accepting holds this time while {data.studioName} checks its calendar. We’ll confirm on this page.</p>
      {problem && <p role="alert" className="mt-4 rounded-lg bg-danger-soft px-3 py-2.5 text-center text-sm font-medium text-danger">{messageOf(problem)}</p>}
      <div className="mt-[22px] space-y-3">
        <Button variant="primary" size="lg" className="w-full" busy={accept.isPending || accept.isSuccess} disabled={busy} onClick={() => accept.mutate()}>Accept this time<ArrowRight /></Button>
        <Button size="lg" className="w-full" busy={decline.isPending} disabled={busy} onClick={() => decline.mutate()}>Decline</Button>
      </div>
      <p className="mt-3 text-center"><button type="button" disabled={busy} onClick={() => setLeaving(true)} className="min-h-11 px-3 text-[13px] font-semibold text-muted underline decoration-1 underline-offset-4 hover:text-ink">Leave the waitlist</button></p>
      <Confirm open={leaving} onOpenChange={setLeaving} title="Leave the waitlist?" confirm="Leave the waitlist" cancel="Stay" danger busy={leave.isPending} error={leave.error ? messageOf(leave.error) : null} onConfirm={() => leave.mutate()}><p>This declines the time and removes you from the waitlist at {data.studioName}. We will not send you more offers.</p></Confirm>
    </CustomerFrame>
  );
}
