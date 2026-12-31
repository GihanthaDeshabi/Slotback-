'use client';
import { Copy, ExternalLink } from 'lucide-react';
import { useNotice } from '@/components/notice';
import { useSession } from '@/components/shell';
import { Avatar, Card, Empty, LoadError, PageHead, Skeleton, Tag } from '@/components/ui/bits';
import { Button } from '@/components/ui/button';
import { api, messageOf } from '@/lib/api';
import { useInbox } from '@/lib/hooks';
import { dayTime, time } from '@/lib/time';
import type { Inbox } from '@/lib/types';

type Message = Inbox['messages'][number];
function State({ m, zone }: { m: Message; zone: string }) {
  if (m.status === 'FAILED') return <Tag tone="bad">Not delivered after {m.attempts} tries</Tag>;
  if (m.status === 'PENDING') return <Tag>Waiting for the simulated channel…</Tag>;
  if (!m.offerState) return <Tag>Information</Tag>;
  return { OPEN: <Tag tone="warn">Reply by {m.expiresAt && time(m.expiresAt, zone)}</Tag>, ACCEPTED: <Tag tone="good">Accepted</Tag>, DECLINED: <Tag>Declined</Tag>, EXPIRED: <Tag>Expired</Tag>, WITHDRAWN: <Tag>Withdrawn</Tag> }[m.offerState];
}
export function InboxScreen() {
  const { studio } = useSession();
  const { say, warn } = useNotice();
  const { data, error, refetch } = useInbox(studio.isDemo);
  if (!studio.isDemo) return <Empty title="Only in a practice workspace">This business has no simulated inbox, and no message provider is connected yet. Offers for it are stored but reach nobody.</Empty>;
  const link = (id: string) => api<{ url: string }>(`/demo/inbox/${id}/link`, { method: 'POST' });
  const open = async (id: string) => {
    // Opened first, inside the click, so the browser does not block it. The new page gets no handle to this one.
    const tab = window.open('about:blank', '_blank');
    try { const { url } = await link(id); if (tab) { tab.opener = null; tab.location.replace(url); } else warn(`Allow pop-ups, or open this link: ${url}`); } catch (e) { tab?.close(); warn(messageOf(e)); }
  };
  const copy = async (id: string) => { try { const { url } = await link(id); await navigator.clipboard.writeText(url); say('Customer link copied.'); } catch (e) { warn(messageOf(e)); } };
  return (
    <>
      <PageHead title="Practice inbox">What each customer would receive. These messages are captured on this computer and were not sent. Copy a link into a private window to answer as the customer. Old messages stay here, so you can open an expired link.</PageHead>
      <Card className="overflow-hidden">
        {error && !data ? <LoadError error={error} retry={() => void refetch()} /> : !data ? <div className="space-y-3 p-5"><Skeleton className="h-20" /><Skeleton className="h-20" /></div> : !data.messages.length ? <Empty title="No messages yet">Cancel an upcoming booking from the overview and choose to find a replacement.</Empty> : (
          <ul className="divide-y">{data.messages.map((m) => (
            <li key={m.id} className="grid grid-cols-[40px_minmax(0,1fr)] gap-x-3 gap-y-3 px-4 py-4 md:px-5 lg:grid-cols-[40px_minmax(0,1fr)_auto]">
              <Avatar name={m.customerName} />
              <div className="min-w-0"><p className="flex flex-wrap items-center gap-x-2.5 gap-y-1"><span className="font-semibold">{m.customerName}</span><State m={m} zone={studio.timezone} />{m.status === 'CAPTURED' && <Tag>Captured, not sent</Tag>}<time dateTime={m.createdAt} className="tnum text-xs text-muted">{dayTime(m.createdAt, studio.timezone)}</time></p><p className="mt-1 text-sm font-medium">{m.subject}</p><p className="text-sm text-muted">{m.body}</p></div>
              <div className="flex flex-wrap items-center gap-2 max-lg:col-start-2"><Button size="sm" variant={m.actionable ? 'primary' : 'outline'} onClick={() => void open(m.id)}><ExternalLink />Open as customer</Button><Button size="sm" variant="quiet" aria-label={`Copy link for ${m.customerName}`} onClick={() => void copy(m.id)}><Copy />Copy link</Button></div>
            </li>
          ))}</ul>
        )}
      </Card>
    </>
  );
}
