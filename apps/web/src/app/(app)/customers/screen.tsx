'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { CalendarPlus, ChevronRight, Pencil, Search, UserPlus } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { StatusTag } from '@/components/appointment-drawer';
import { useNotice } from '@/components/notice';
import { useNewAppointment, useSession } from '@/components/shell';
import { Avatar, Card, Empty, LoadError, PageHead, Pager, Skeleton, Tag } from '@/components/ui/bits';
import { Button } from '@/components/ui/button';
import { Confirm } from '@/components/ui/confirm';
import { Dialog } from '@/components/ui/dialog';
import { Field, FormError, Input, Textarea } from '@/components/ui/field';
import { api, applyFieldErrors, messageOf, query } from '@/lib/api';
import { useAction, useLiveQuery } from '@/lib/hooks';
import { day, dayTime } from '@/lib/time';
import type { Customer, CustomerDetail, CustomerRow, Page } from '@/lib/types';
import { plural } from '@/lib/utils';

const schema = z.object({
  name: z.string().trim().min(2, 'Enter a name.').max(80, 'Use up to 80 characters.'), phone: z.string().trim().regex(/^(\+?[0-9 ()-]{7,20})?$/, 'Enter a valid phone number.'),
  email: z.union([z.literal(''), z.email('Enter a valid email address.')]), notes: z.string().max(1000, 'Use up to 1,000 characters.'),
});
type Values = z.infer<typeof schema>;
function CustomerDialog({ customer, onClose, onSaved }: { customer?: Customer; onClose: () => void; onSaved: (c: Customer) => void }) {
  const { say } = useNotice();
  const [problem, setProblem] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState: { errors } } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { name: customer?.name ?? '', phone: customer?.phone ?? '', email: customer?.email ?? '', notes: customer?.notes ?? '' } });
  const save = useAction((v: Values) => api<Customer>(customer ? `/customers/${customer.id}` : '/customers', { method: customer ? 'PATCH' : 'POST', body: v }), (c) => { say(customer ? 'Customer saved.' : `${c.name} was added.`); onSaved(c); });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={customer ? 'Edit customer' : 'New customer'} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" type="submit" form="customer-form" busy={save.isPending}>{customer ? 'Save changes' : 'Add customer'}</Button></>}>
      <form id="customer-form" noValidate className="space-y-4" onSubmit={handleSubmit((v) => { setProblem(null); save.mutate(v, { onError: (e) => setProblem(applyFieldErrors(e, setError, ['name', 'phone', 'email', 'notes'])) }); })}>
        <Field label="Name" error={errors.name?.message}><Input autoComplete="off" {...register('name')} /></Field><Field label="Phone (optional)" error={errors.phone?.message}><Input type="tel" autoComplete="off" {...register('phone')} /></Field>
        <Field label="Email (optional)" error={errors.email?.message}><Input type="email" autoComplete="off" {...register('email')} /></Field><Field label="Notes for staff (optional)" error={errors.notes?.message}><Textarea {...register('notes')} /></Field>{problem && <FormError>{problem}</FormError>}
      </form>
    </Dialog>
  );
}

function CustomerDrawer({ id, onClose, onEdit }: { id: string; onClose: () => void; onEdit: (c: Customer) => void }) {
  const { studio } = useSession();
  const { say } = useNotice();
  const book = useNewAppointment();
  const [asking, setAsking] = useState(false);
  const { data: c, error, refetch } = useLiveQuery<CustomerDetail>(['customer', id], `/customers/${id}`);
  const archive = useAction(() => api(`/customers/${id}`, { method: 'DELETE' }), () => { say('Customer archived.'); onClose(); });
  return (
    <Dialog open side onOpenChange={(o) => !o && onClose()} title={c?.name ?? 'Customer'}>
      {!c ? (error ? <LoadError error={error} retry={() => void refetch()} /> : <Skeleton className="h-60" />) : (
        <div className="space-y-6">
          <div className="space-y-1 text-[15px]">{c.phone && <p className="tnum">{c.phone}</p>}{c.email && <p className="break-all">{c.email}</p>}{!c.phone && !c.email && <p className="text-muted">No contact details</p>}{c.optedOut && <Tag tone="bad">Opted out of offers</Tag>}</div>
          {c.notes && <p className="rounded-lg bg-sunken px-3 py-2.5 text-sm whitespace-pre-wrap">{c.notes}</p>}
          <div className="grid grid-cols-2 gap-2"><Button variant="primary" onClick={() => { book({ customer: c }); onClose(); }}><CalendarPlus />Book</Button><Button onClick={() => onEdit(c)}><Pencil />Edit</Button></div>
          {c.waitlist.length > 0 && <section><h3 className="mb-2 text-sm font-semibold">On the waitlist</h3>{c.waitlist.map((w) => <p key={w.id} className="text-sm">{w.serviceName} <span className="text-muted">({w.status.toLowerCase()})</span></p>)}</section>}
          <section><h3 className="mb-2 text-sm font-semibold">Visits</h3>{c.appointments.length ? <ul className="divide-y rounded-lg border">{c.appointments.map((a) => <li key={a.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm"><span className="min-w-0"><span className="block font-medium">{a.serviceName}</span><span className="block text-[13px] text-muted">{dayTime(a.startsAt, studio.timezone)}, {a.staffName}</span></span><StatusTag a={a} /></li>)}</ul> : <p className="text-sm text-muted">No visits yet.</p>}</section>
          <Button variant="danger" className="w-full" onClick={() => setAsking(true)}>Archive customer</Button>
          <Confirm open={asking} onOpenChange={setAsking} title={`Archive ${c.name}?`} confirm="Archive" danger busy={archive.isPending} error={archive.error ? messageOf(archive.error) : null} onConfirm={() => archive.mutate()}><p>They disappear from search and booking. Past visits stay in your reports.</p></Confirm>
        </div>
      )}
    </Dialog>
  );
}

export function CustomersScreen({ initialId }: { initialId?: string }) {
  const { studio } = useSession();
  const [text, setText] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(initialId ?? null);
  const [editing, setEditing] = useState<Customer | 'new' | null>(null);
  const search = query({ q: useDeferredValue(text), page, pageSize: 15 });
  const { data, error, refetch } = useLiveQuery<Page<CustomerRow>>(['customers', search], `/customers${search}`);
  return (
    <>
      <PageHead title="Customers" actions={<Button variant="primary" onClick={() => setEditing('new')}><UserPlus />New customer</Button>} />
      <div className="relative mb-4 max-w-md"><Search aria-hidden className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" /><Input type="search" aria-label="Search customers" placeholder="Search by name, phone or email" className="pl-9" maxLength={80} value={text} onChange={(e) => { setText(e.target.value); setPage(1); }} /></div>
      <Card className="overflow-hidden">
        {error && !data ? <LoadError error={error} retry={() => void refetch()} /> : !data ? <div className="space-y-3 p-5"><Skeleton className="h-12" /><Skeleton className="h-12" /><Skeleton className="h-12" /></div> : !data.items.length ? <Empty title={text ? 'No one matches' : 'No customers yet'}>{text ? 'Check the spelling or search by phone number.' : 'Add your first customer, or create one while booking.'}</Empty> : (
          <ul className="divide-y">{data.items.map((c) => (
            <li key={c.id}><button type="button" onClick={() => setOpen(c.id)} className="grid w-full grid-cols-[40px_minmax(0,1fr)_20px] items-center gap-3 px-4 py-3 text-left hover:bg-sunken md:grid-cols-[40px_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_20px] md:px-5">
              <Avatar name={c.name} /><span className="min-w-0"><span className="block truncate font-semibold">{c.name}</span><span className="tnum block truncate text-[13px] text-muted">{c.phone ?? c.email ?? 'No contact details'}</span></span>
              <span className="text-sm max-md:hidden">{plural(c.visits, 'visit')}<span className="block text-[13px] text-muted">{c.lastVisit ? `Last ${day(c.lastVisit, studio.timezone)}` : 'None yet'}</span></span><span className="text-sm max-md:hidden">{c.nextVisit ? <>Next visit<span className="block text-[13px] text-muted">{dayTime(c.nextVisit, studio.timezone)}</span></> : <span className="text-muted">Nothing booked</span>}</span><ChevronRight aria-hidden className="size-4 text-muted" />
            </button></li>
          ))}</ul>
        )}
        {data && <Pager {...data} onPage={setPage} />}
      </Card>
      {open && <CustomerDrawer id={open} onClose={() => setOpen(null)} onEdit={(c) => { setOpen(null); setEditing(c); }} />}
      {editing && <CustomerDialog customer={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} onSaved={(c) => { setEditing(null); setOpen(c.id); }} />}
    </>
  );
}
