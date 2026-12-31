'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { Copy, Pause, Pencil, Play, Plus, RotateCcw, Search, Send, UserMinus } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { useForm, useWatch, type UseFormReturn } from 'react-hook-form';
import { z } from 'zod';
import { CustomerPicker, focusCustomer } from '@/components/appointment-form';
import { useNotice } from '@/components/notice';
import { checkWindow, PREFERENCE_FIELDS, PreferenceFields, preferenceShape, type Preferences } from '@/components/preferences';
import { useSession } from '@/components/shell';
import { Card, Empty, LoadError, PageHead, Pager, Segments, Skeleton, Tag } from '@/components/ui/bits';
import { Button } from '@/components/ui/button';
import { Confirm } from '@/components/ui/confirm';
import { Dialog } from '@/components/ui/dialog';
import { Check, Field, FormError, Input, Select } from '@/components/ui/field';
import { api, applyFieldErrors, messageOf, query } from '@/lib/api';
import { useAction, useLiveQuery, useOverview, useServices, useStaff } from '@/lib/hooks';
import { dayTime, shiftDate } from '@/lib/time';
import type { Customer, Page, WaitlistEntry, WaitlistStatus } from '@/lib/types';
import { firstName } from '@/lib/utils';
import { dateWindow, notice, timeWindow } from '@/lib/window';

const schema = z.object({ ...preferenceShape, customerId: z.string().min(1, 'Choose or add a customer.'), durationMin: z.string(), consent: z.boolean() }).superRefine((v, c) => {
  checkWindow(v, c);
  if (!v.consent) c.addIssue({ code: 'custom', path: ['consent'], message: 'Record that the customer agreed to receive offers.' });
});
type Values = z.infer<typeof schema>;

function EntryDialog({ entry, today, onClose }: { entry?: WaitlistEntry; today: string; onClose: () => void }) {
  const { say } = useNotice();
  const { data: services = [] } = useServices();
  const { data: staff = [] } = useStaff();
  const [customer, setCustomer] = useState<Pick<Customer, 'id' | 'name'> | null>(entry ? { id: entry.customerId, name: entry.customerName } : null);
  const [problem, setProblem] = useState<string | null>(null);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: entry
      ? { ...entry, staffId: entry.staffId ?? '', durationMin: String(entry.durationMin), consent: true }
      : { customerId: '', serviceId: '', staffId: '', dateFrom: today, dateTo: shiftDate(today, 7), timeFromMin: 540, timeToMin: 1080, minNoticeMinutes: 60, contact: 'SMS', durationMin: '', consent: false },
  });
  const { errors } = form.formState;
  const serviceId = useWatch({ control: form.control, name: 'serviceId' });
  const service = services.find((s) => s.id === serviceId);
  const save = useAction((v: Values) => {
    const body = { serviceId: v.serviceId, staffId: v.staffId || null, dateFrom: v.dateFrom, dateTo: v.dateTo, timeFromMin: v.timeFromMin, timeToMin: v.timeToMin, minNoticeMinutes: v.minNoticeMinutes, contact: v.contact, ...(v.durationMin ? { durationMin: Number(v.durationMin) } : {}) };
    return entry ? api(`/waitlist/${entry.id}`, { method: 'PATCH', body }) : api('/waitlist', { method: 'POST', body: { ...body, customerId: v.customerId, consent: v.consent } });
  }, () => { say(entry ? 'Waitlist entry saved.' : `${customer?.name ?? 'The customer'} joined the waitlist.`); onClose(); });
  return (
    <Dialog open wide onOpenChange={(o) => !o && onClose()} title={entry ? `Edit ${entry.customerName}` : 'Add to the waitlist'} description={entry ? 'Their place in the queue does not change.' : 'They join at the end of the queue.'}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" type="submit" form="entry-form" busy={save.isPending}>{entry ? 'Save changes' : 'Add to the waitlist'}</Button></>}>
      <form id="entry-form" noValidate className="space-y-4" onSubmit={form.handleSubmit((v) => { setProblem(null); save.mutate(v, { onError: (e) => setProblem(applyFieldErrors(e, form.setError, [...PREFERENCE_FIELDS, 'customerId', 'durationMin', 'consent'])) }); }, focusCustomer)}>
        {!entry && <CustomerPicker value={customer} error={errors.customerId?.message} onChange={(c) => { setCustomer(c); form.setValue('customerId', c?.id ?? '', { shouldValidate: !!c }); }} />}
        <PreferenceFields form={form as unknown as UseFormReturn<Preferences>} services={services} staff={staff} today={today} />
        <Field label="Minutes needed (optional)" hint={service ? `${service.name} takes ${service.durationMin} minutes. Enter more if this person needs longer.` : 'Leave empty to use the service length.'} error={errors.durationMin?.message}><Input type="number" inputMode="numeric" min={service?.durationMin ?? 5} max={720} step={5} {...form.register('durationMin')} /></Field>
        {!entry && <Check label="The customer agreed to receive offers. The date and your name are recorded." error={errors.consent?.message} {...form.register('consent')} />}
        {entry?.hasOffer && <p className="rounded-lg bg-clay-badge px-3 py-2.5 text-sm font-medium text-clay">{firstName(entry.customerName)} has an open offer. Saving withdraws it and asks the next person.</p>}
        {problem && <FormError>{problem}</FormError>}
      </form>
    </Dialog>
  );
}

const TABS: { value: WaitlistStatus; label: string }[] = [{ value: 'ACTIVE', label: 'Active' }, { value: 'PAUSED', label: 'Paused' }, { value: 'BOOKED', label: 'Booked' }, { value: 'LEFT', label: 'Left' }];
type Act = 'PAUSE' | 'RESUME' | 'LEAVE' | 'REJOIN';

export function WaitlistScreen() {
  const { studio } = useSession();
  const { say, warn } = useNotice();
  const { data: overview } = useOverview();
  const { data: services = [] } = useServices();
  const { data: staff = [] } = useStaff();
  const [status, setStatus] = useState<WaitlistStatus>('ACTIVE');
  const [text, setText] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [staffId, setStaffId] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<WaitlistEntry | 'new' | null>(null);
  const [asking, setAsking] = useState<{ entry: WaitlistEntry; action: 'LEAVE' | 'REJOIN' } | null>(null);
  const search = query({ q: useDeferredValue(text), status, serviceId, staffId, page, pageSize: 20 });
  const { data, error, refetch } = useLiveQuery<Page<WaitlistEntry> & { counts: Partial<Record<WaitlistStatus, number>> }>(['waitlist', search], `/waitlist${search}`);
  const act = useAction(({ entry, action }: { entry: WaitlistEntry; action: Act }) => api(`/waitlist/${entry.id}/status`, { method: 'POST', body: { action, ...(action === 'REJOIN' ? { consent: true } : {}) } }), (_, { entry, action }) => {
    setAsking(null); say(`${entry.customerName} ${{ PAUSE: 'is paused', RESUME: 'is active again in the same place', LEAVE: 'left the waitlist', REJOIN: 'rejoined at the end of the queue' }[action]}.`);
  });
  const run = (entry: WaitlistEntry, action: Act) => act.mutate({ entry, action }, { onError: (e) => warn(messageOf(e)) });
  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };
  const filtered = !!(text || serviceId || staffId);
  const copy = async () => {
    const url = `${window.location.origin}/join/${studio.slug}`;
    try { await navigator.clipboard.writeText(url); say('The link to your waitlist form was copied.'); } catch { warn(`Copy this link: ${url}`); }
  };
  return (
    <>
      <PageHead title="Waitlist" actions={<><Button onClick={copy}><Copy />Copy public form link</Button><Button variant="primary" onClick={() => setEditing('new')} disabled={!overview}><Plus />Add person</Button></>}>First come, first served. An opening goes to the first person whose service, provider, dates, times and notice all fit.</PageHead>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segments label="Status" value={status} onChange={reset(setStatus)} options={TABS.map((t) => ({ ...t, count: data?.counts[t.value] ?? 0 }))} />
        <div className="relative min-w-52 flex-1 max-sm:w-full max-sm:flex-none"><Search aria-hidden className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" /><Input type="search" aria-label="Search the waitlist" placeholder="Search by name or phone" className="pl-9" value={text} maxLength={80} onChange={(e) => reset(setText)(e.target.value)} /></div>
        <Select aria-label="Service" className="w-44 max-sm:flex-1" value={serviceId} onChange={(e) => reset(setServiceId)(e.target.value)}><option value="">All services</option>{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
        <Select aria-label="Would accept" className="w-44 max-sm:flex-1" value={staffId} onChange={(e) => reset(setStaffId)(e.target.value)}><option value="">Any provider</option>{staff.map((s) => <option key={s.id} value={s.id}>Accepts {firstName(s.name)}</option>)}</Select>
      </div>
      <Card className="overflow-hidden">
        {error && !data ? <LoadError error={error} retry={() => void refetch()} /> : !data ? <div className="space-y-3 p-5"><Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="h-14" /></div> : !data.items.length ? (
          <Empty title={filtered ? 'No one matches' : { ACTIVE: 'The waitlist is empty', PAUSED: 'No one is paused', BOOKED: 'No one was booked from the waitlist yet', LEFT: 'No one has left' }[status]} action={status === 'ACTIVE' && !filtered ? <Button variant="primary" onClick={() => setEditing('new')}><Plus />Add person</Button> : undefined}>{filtered ? 'Try another name or clear a filter.' : status === 'ACTIVE' ? 'Add someone who wants an earlier time, or share your public form.' : undefined}</Empty>
        ) : (
          <ol className="divide-y">
            {data.items.map((e) => (
              <li key={e.id} className="grid grid-cols-[36px_minmax(0,1fr)] items-center gap-x-3 gap-y-3 px-4 py-4 md:px-5 lg:grid-cols-[36px_minmax(0,1.1fr)_minmax(0,1.5fr)_auto]">
                <span className="tnum text-center text-lg font-semibold text-muted max-lg:self-start" aria-label={e.position ? `Place ${e.position} in the queue` : undefined}>{e.position ?? '–'}</span>
                <div className="min-w-0"><p className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="font-semibold break-words">{e.customerName}</span>{e.hasOffer && <Tag tone="warn" icon={Send}>Offer open</Tag>}</p><p className="text-[13px] text-muted">Joined {dayTime(e.joinedAt, studio.timezone)}</p></div>
                <div className="min-w-0 max-lg:col-start-2"><p className="text-sm font-medium">{e.serviceName}, {e.durationMin} min, {e.staffName ? `only ${e.staffName}` : 'any provider'}</p><p className="text-[13px] text-muted">{dateWindow(e.dateFrom, e.dateTo)}, {timeWindow(e.timeFromMin, e.timeToMin)}. Notice: {notice(e.minNoticeMinutes)}. {{ SMS: 'SMS', WHATSAPP: 'WhatsApp', EMAIL: 'Email' }[e.contact]}.</p></div>
                <div className="-ml-2 flex max-lg:col-start-2 lg:ml-0 lg:justify-end">
                  {(e.status === 'ACTIVE' || e.status === 'PAUSED') && <><Button variant="quiet" size="icon" aria-label={`Edit ${e.customerName}`} title="Edit" onClick={() => setEditing(e)}><Pencil /></Button>
                    {e.status === 'ACTIVE' ? <Button variant="quiet" size="icon" aria-label={`Pause ${e.customerName}`} title="Pause" disabled={act.isPending} onClick={() => run(e, 'PAUSE')}><Pause /></Button> : <Button variant="quiet" size="icon" aria-label={`Resume ${e.customerName}`} title="Resume" disabled={act.isPending} onClick={() => run(e, 'RESUME')}><Play /></Button>}
                    <Button variant="quiet" size="icon" aria-label={`Remove ${e.customerName}`} title="Remove" onClick={() => setAsking({ entry: e, action: 'LEAVE' })}><UserMinus /></Button></>}
                  {(e.status === 'LEFT' || e.status === 'BOOKED') && <Button size="sm" onClick={() => setAsking({ entry: e, action: 'REJOIN' })}><RotateCcw />Rejoin</Button>}
                </div>
              </li>
            ))}
          </ol>
        )}
        {data && <Pager {...data} onPage={setPage} />}
      </Card>
      {editing && overview && <EntryDialog entry={editing === 'new' ? undefined : editing} today={overview.today} onClose={() => setEditing(null)} />}
      {asking && <Confirm open onOpenChange={() => setAsking(null)} danger={asking.action === 'LEAVE'} busy={act.isPending} onConfirm={() => run(asking.entry, asking.action)}
        title={asking.action === 'LEAVE' ? `Remove ${asking.entry.customerName}?` : `Add ${asking.entry.customerName} again?`} confirm={asking.action === 'LEAVE' ? 'Remove from the waitlist' : 'They agreed, add them'}>
        {asking.action === 'LEAVE' ? <p>They lose their place in the queue.{asking.entry.hasOffer && ' Their open offer is withdrawn and the next person is asked.'} You can add them again later, at the end.</p> : <p>They join at the end of the queue. Continue only if they agreed again to receive offers. The date and your name are recorded.</p>}
      </Confirm>}
    </>
  );
}
