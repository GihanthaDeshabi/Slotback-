'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { Search, UserPlus, X } from 'lucide-react';
import { useDeferredValue, useEffect, useId, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { ApiError, api, applyFieldErrors, codeOf, messageOf, query } from '@/lib/api';
import { useAction, useOverview, useServices, useStaff } from '@/lib/hooks';
import { localDate, time, weekdayDate } from '@/lib/time';
import type { Appointment, Customer, CustomerRow, Page } from '@/lib/types';
import { money } from '@/lib/utils';
import { useNotice } from './notice';
import { useSession } from './shell';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';
import { Field, FormError, Input, Select, Textarea } from './ui/field';

export interface Draft { staffId?: string; startsAt?: string; date?: string; customer?: Pick<Customer, 'id' | 'name'>; edit?: Appointment }
const schema = z.object({
  customerId: z.string().min(1, 'Choose or add a customer.'), serviceId: z.string().min(1, 'Choose a service.'), staffId: z.string().min(1, 'Choose who will do it.'),
  date: z.string().min(1, 'Choose a date.'), startsAt: z.string().min(1, 'Choose a time.'), notes: z.string().max(500, 'Use up to 500 characters.'),
});
type Values = z.infer<typeof schema>;

/** The picker is not a plain registered input, so an invalid form moves focus to it here. */
export const focusCustomer = (errors: object) => { if ('customerId' in errors) document.querySelector<HTMLInputElement>('[data-customer-search]')?.focus(); };

export function CustomerPicker({ value, onChange, error }: { value: Pick<Customer, 'id' | 'name'> | null; onChange: (c: Pick<Customer, 'id' | 'name'> | null) => void; error?: string }) {
  const [text, setText] = useState('');
  const [adding, setAdding] = useState(false);
  const [phone, setPhone] = useState('');
  const q = useDeferredValue(text.trim());
  const id = useId();
  const results = useQuery({ queryKey: ['customers', 'pick', q], queryFn: ({ signal }) => api<Page<CustomerRow>>(`/customers${query({ q, pageSize: 6 })}`, { signal }), enabled: !value && q.length > 0 });
  const create = useAction(() => api<Customer>('/customers', { method: 'POST', body: { name: text.trim(), phone: phone || null } }), (c) => { onChange(c); setAdding(false); });
  if (value) {
    return <div><p className="mb-1.5 text-[13px] font-semibold">Customer</p><div className="flex h-11 items-center justify-between rounded-control border border-control bg-sunken pl-3 text-sm font-semibold"><span className="truncate">{value.name}</span><button type="button" aria-label="Choose another customer" onClick={() => { onChange(null); setText(''); }} className="grid size-11 place-items-center text-muted"><X className="size-4" /></button></div></div>;
  }
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-semibold">Customer</label>
      <div className="relative"><Search aria-hidden className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" /><Input id={id} data-customer-search autoComplete="off" placeholder="Search by name or phone" className="pl-9" value={text} maxLength={80} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-e` : undefined} onChange={(e) => { setText(e.target.value); setAdding(false); }} /></div>
      {error && <p id={`${id}-e`} className="mt-1.5 text-[13px] font-medium text-danger">{error}</p>}
      {q && !adding && (
        <ul className="mt-2 max-h-52 overflow-y-auto rounded-control border">
          {results.data?.items.map((c) => <li key={c.id} className="border-b"><button type="button" onClick={() => onChange(c)} className="flex min-h-11 w-full items-center justify-between gap-3 px-3 text-left text-sm hover:bg-sunken"><span className="truncate font-medium">{c.name}</span><span className="tnum shrink-0 text-xs text-muted">{c.phone}</span></button></li>)}
          {results.error && <li className="border-b px-3 py-3 text-sm text-danger">{messageOf(results.error)}</li>}
          <li><button type="button" onClick={() => setAdding(true)} className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm font-semibold text-link hover:bg-sunken"><UserPlus aria-hidden className="size-4 shrink-0" /><span className="truncate">Add “{text.trim()}” as a new customer</span></button></li>
        </ul>
      )}
      {adding && (
        <div className="mt-2 space-y-3 rounded-control border bg-sunken p-3"><Field label={`Phone for ${text.trim()} (optional)`} error={create.error ? messageOf(create.error) : undefined}><Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); create.mutate(); } }} /></Field><Button size="sm" variant="primary" busy={create.isPending} onClick={() => create.mutate()}>Add customer</Button></div>
      )}
    </div>
  );
}

export function AppointmentDialog({ draft, onClose }: { draft: Draft; onClose: () => void }) {
  const { studio } = useSession();
  const { say } = useNotice();
  const { data: overview } = useOverview();
  const { data: staff = [] } = useStaff();
  const { data: services = [] } = useServices();
  const editing = draft.edit;
  const start = editing?.startsAt ?? draft.startsAt;
  const [customer, setCustomer] = useState<Pick<Customer, 'id' | 'name'> | null>(editing ? { id: editing.customerId, name: editing.customerName } : (draft.customer ?? null));
  // One key per opened form: pressing Save twice, or retrying after a lost reply, cannot book twice.
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [problem, setProblem] = useState<{ text: string; onOffer: boolean } | null>(null);
  const { register, handleSubmit, control, setValue, getValues, setError, formState: { errors } } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      customerId: customer?.id ?? '', serviceId: editing?.serviceId ?? '', staffId: editing?.staffId ?? draft.staffId ?? '', notes: editing?.notes ?? '',
      date: start ? localDate(start, studio.timezone) : (draft.date ?? overview?.today ?? ''), startsAt: start ?? '',
    },
  });
  const [serviceId, staffId, date, startsAt] = useWatch({ control, name: ['serviceId', 'staffId', 'date', 'startsAt'] });
  // Opened before the business's own date was known: fill it in as soon as it arrives.
  const today = overview?.today;
  useEffect(() => { if (today && !getValues('date')) setValue('date', today); }, [today, getValues, setValue]);
  const able = staff.filter((s) => !serviceId || s.serviceIds.includes(serviceId));
  const service = services.find((s) => s.id === serviceId);
  const free = useQuery({
    queryKey: ['availability', staffId, serviceId, date, editing?.id], enabled: !!(staffId && serviceId && date),
    queryFn: ({ signal }) => api<{ times: { startsAt: string; onOffer: boolean }[] }>(`/availability${query({ staffId, serviceId, date, ignoreAppointmentId: editing?.id })}`, { signal }),
  });
  const times = free.data?.times ?? [];
  const chosen = times.find((t) => Date.parse(t.startsAt) === Date.parse(startsAt));

  const save = useAction(({ values, withdraw }: { values: Values; withdraw: boolean }) => (editing
    ? api<Appointment>(`/appointments/${editing.id}`, { method: 'PATCH', body: { version: editing.version, staffId: values.staffId, serviceId: values.serviceId, startsAt: values.startsAt, notes: values.notes, withdrawOffer: withdraw } })
    : api<Appointment>('/appointments', { method: 'POST', headers: { 'idempotency-key': key }, body: { customerId: values.customerId, staffId: values.staffId, serviceId: values.serviceId, startsAt: values.startsAt, notes: values.notes, withdrawOffer: withdraw } })),
  (a) => { say(editing ? 'Changes saved.' : `${a.customerName} is booked for ${weekdayDate(localDate(a.startsAt, studio.timezone))} at ${time(a.startsAt, studio.timezone)}.`); onClose(); });
  const submit = (withdraw: boolean) => handleSubmit((values) => {
    setProblem(null);
    save.mutate({ values, withdraw }, {
      onError: (error) => {
        // Refused: the next try is a new request. No reply or a server fault: keep the key, it may have been saved.
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) setKey(crypto.randomUUID());
        const text = applyFieldErrors(error, setError, ['customerId', 'serviceId', 'staffId', 'date', 'startsAt', 'notes']);
        if (text) setProblem({ text, onOffer: codeOf(error) === 'OPENING_ACTIVE' });
      },
    });
  }, focusCustomer);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} wide title={editing ? 'Change appointment' : 'New appointment'} description={editing ? editing.customerName : undefined}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" type="submit" form="appointment-form" busy={save.isPending}>{editing ? 'Save changes' : 'Book appointment'}</Button></>}>
      <form id="appointment-form" noValidate onSubmit={(e) => void submit(false)(e)} className="space-y-4">
        {!editing && <CustomerPicker value={customer} error={errors.customerId?.message} onChange={(c) => { setCustomer(c); setValue('customerId', c?.id ?? '', { shouldValidate: !!c }); }} />}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Service" error={errors.serviceId?.message} hint={service && `${service.durationMin} min, ${money(service.priceMinor, studio.currency)}`}>
            <Select {...register('serviceId')}><option value="">Choose a service</option>{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
          </Field>
          <Field label="With" error={errors.staffId?.message}><Select {...register('staffId')}><option value="">Choose a person</option>{able.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
          <Field label="Date" error={errors.date?.message}><Input type="date" min={overview?.today} {...register('date')} /></Field>
          <Field label="Time" error={errors.startsAt?.message} hint={!staffId || !serviceId || !date ? 'Choose a service, person and date first.' : free.isLoading ? 'Checking the diary…' : free.error ? messageOf(free.error) : times.length ? (chosen?.onOffer ? 'On offer to the waitlist right now.' : undefined) : 'No free time that day.'}>
            <Select value={chosen?.startsAt ?? ''} disabled={!times.length} {...register('startsAt')} onChange={(e) => setValue('startsAt', e.target.value, { shouldValidate: true })}>
              <option value="">Choose a time</option>{times.map((t) => <option key={t.startsAt} value={t.startsAt}>{time(t.startsAt, studio.timezone)}{t.onOffer ? ' (on offer)' : ''}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="Notes (optional)" error={errors.notes?.message}><Textarea maxLength={500} {...register('notes')} /></Field>
        {problem && <FormError>{problem.text}</FormError>}
        {problem?.onOffer && <Button variant="danger" busy={save.isPending} onClick={() => void submit(true)()}>Withdraw the offer and book</Button>}
      </form>
    </Dialog>
  );
}
