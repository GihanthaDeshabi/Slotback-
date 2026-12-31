'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { Archive, Pencil, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { useNotice } from '@/components/notice';
import { useSession } from '@/components/shell';
import { Avatar, Card, Empty, LoadError, PageHead, Skeleton } from '@/components/ui/bits';
import { Button } from '@/components/ui/button';
import { Confirm } from '@/components/ui/confirm';
import { Dialog } from '@/components/ui/dialog';
import { Check, Field, FormError, Input, Select } from '@/components/ui/field';
import { api, applyFieldErrors, messageOf } from '@/lib/api';
import { useAction, useServices, useStaff } from '@/lib/hooks';
import { fromInput, minuteLabel, toInput } from '@/lib/time';
import type { Hours, Service, StaffMember, Tone } from '@/lib/types';
import { BUSINESS } from '@/lib/business';
import { digitsOf, money, plural, toMajor, toMinor } from '@/lib/utils';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const TONES: Tone[] = ['sage', 'lilac', 'peach', 'blue'];
function ToneField(props: React.ComponentProps<'select'>) { return <Field label="Calendar colour"><Select {...props}>{TONES.map((t) => <option key={t} value={t}>{t[0]!.toUpperCase() + t.slice(1)}</option>)}</Select></Field>; }

const serviceSchema = z.object({ name: z.string().trim().min(2, 'Enter a service name.').max(80), duration: z.string().regex(/^\d+$/, 'Enter whole minutes.').refine((v) => Number(v) >= 5 && Number(v) <= 720, 'Use 5 to 720 minutes.'), buffer: z.string().regex(/^\d+$/, 'Enter whole minutes.').refine((v) => Number(v) <= 240, 'Use 0 to 240 minutes.'), price: z.string().regex(/^\d+(\.\d+)?$/, 'Enter a price, for example 3000.'), color: z.enum(['sage', 'lilac', 'peach', 'blue']) });
type Idea = { name: string; minutes: number; buffer?: number };
function ServiceDialog({ service, idea, onClose }: { service?: Service; idea?: Idea; onClose: () => void }) {
  const { studio } = useSession();
  const digits = digitsOf(studio.currency);
  const { say } = useNotice();
  const [problem, setProblem] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState: { errors } } = useForm<z.infer<typeof serviceSchema>>({ resolver: zodResolver(serviceSchema.refine((v) => (v.price.split('.')[1] ?? '').length <= digits, { path: ['price'], message: digits ? `Use up to ${digits} decimals.` : `${studio.currency} has no decimals.` })), defaultValues: { name: service?.name ?? idea?.name ?? '', duration: String(service?.durationMin ?? idea?.minutes ?? 45), buffer: String(service?.bufferMin ?? idea?.buffer ?? 0), price: service ? String(toMajor(service.priceMinor, studio.currency)) : '', color: service?.color ?? 'sage' } });
  const save = useAction((v: z.infer<typeof serviceSchema>) => api(service ? `/services/${service.id}` : '/services', { method: service ? 'PATCH' : 'POST', body: { name: v.name, durationMin: Number(v.duration), bufferMin: Number(v.buffer), priceMinor: toMinor(Number(v.price), studio.currency), color: v.color } }), () => { say('Service saved.'); onClose(); });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={service ? 'Edit service' : 'New service'} description={service && 'Existing bookings keep their price and length.'} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" type="submit" form="service-form" busy={save.isPending}>Save service</Button></>}>
      <form id="service-form" noValidate className="grid grid-cols-2 gap-4" onSubmit={handleSubmit((v) => { setProblem(null); save.mutate(v, { onError: (e) => setProblem(applyFieldErrors(e, setError, ['name', 'price'])) }); })}>
        <Field className="col-span-2" label="Name" error={errors.name?.message}><Input {...register('name')} /></Field><Field label="Minutes" error={errors.duration?.message}><Input inputMode="numeric" {...register('duration')} /></Field><Field label={`Price, ${studio.currency}`} error={errors.price?.message}><Input inputMode="decimal" {...register('price')} /></Field><Field className="col-span-2" label="Minutes to clean up or prepare afterwards" error={errors.buffer?.message} hint="Only the team member is busy then. Customers do not see it."><Input inputMode="numeric" {...register('buffer')} /></Field><div className="col-span-2"><ToneField {...register('color')} /></div>{problem && <div className="col-span-2"><FormError>{problem}</FormError></div>}
      </form>
    </Dialog>
  );
}

/** One weekday. A second period makes a split shift, for example around lunch. */
function DayHours({ day, weekday, periods, onChange }: { day: string; weekday: number; periods: Hours[]; onChange: (periods: Hours[]) => void }) {
  const set = (index: number, change: Partial<Hours>) => onChange(periods.map((p, i) => (i === index ? { ...p, ...change } : p)));
  const last = periods.at(-1);
  // Start an hour after the last period ends, so the new row is valid at once.
  const more = () => last && onChange([...periods, { weekday, startMin: Math.min(last.endMin + 60, 1380), endMin: Math.min(last.endMin + 240, 1440) }]);
  return (
    <li className="flex min-h-14 flex-wrap items-start gap-x-3 gap-y-1 py-1.5">
      <div className="w-32"><Check label={day} checked={!!periods.length} onChange={(e) => onChange(e.target.checked ? [{ weekday, startMin: 540, endMin: 1080 }] : [])} /></div>
      {!periods.length ? <span className="self-center text-sm text-muted">Not working</span> : (
        <div className="space-y-1.5">
          {periods.map((p, i) => {
            const part = i ? `${day}, period ${i + 1}` : day;
            return (
              <div key={i} className="flex items-center gap-2">
                <Input type="time" className="w-[122px]" aria-label={`${part} start`} step={900} value={toInput(p.startMin)} onChange={(e) => set(i, { startMin: fromInput(e.target.value) })} /><span className="text-sm text-muted">to</span>
                <Input type="time" className="w-[122px]" aria-label={`${part} end`} step={900} value={toInput(p.endMin)} onChange={(e) => set(i, { endMin: fromInput(e.target.value, true) })} />
                {i > 0 && <Button variant="quiet" size="icon" aria-label={`Remove ${part}`} title="Remove this period" onClick={() => onChange(periods.filter((_, j) => j !== i))}><X /></Button>}
              </div>
            );
          })}
          {periods.length < 4 && last!.endMin <= 1320 && <button type="button" onClick={more} className="min-h-9 text-[13px] font-semibold text-link underline-offset-4 hover:underline"><span className="sr-only">{day}: </span>Add a period after a break</button>}
        </div>
      )}
    </li>
  );
}

function StaffDialog({ member, services, onClose }: { member?: StaffMember; services: Service[]; onClose: () => void }) {
  const { say } = useNotice();
  const [name, setName] = useState(member?.name ?? '');
  const [color, setColor] = useState<Tone>(member?.color ?? 'sage');
  const [serviceIds, setServiceIds] = useState(member?.serviceIds ?? services.map((s) => s.id));
  const [hours, setHours] = useState<Hours[][]>(DAYS.map((_, i) => (member ? member.hours.filter((h) => h.weekday === i + 1) : i < 6 ? [{ weekday: i + 1, startMin: 540, endMin: 1080 }] : [])));
  const [errors, setErrors] = useState<{ name?: string; hours?: string; form?: string }>({});
  const save = useAction(() => api(member ? `/staff/${member.id}` : '/staff', { method: member ? 'PATCH' : 'POST', body: { name: name.trim(), color, serviceIds, hours: hours.flat() } }), () => { say('Team member saved.'); onClose(); });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const next = { name: name.trim().length < 2 ? 'Enter a name.' : undefined, hours: hours.flat().some((h) => h.endMin <= h.startMin) ? 'Closing time must be after opening time.' : hours.some((day) => day.some((h, i) => i > 0 && h.startMin <= day[i - 1]!.endMin)) ? 'Leave a break between two working periods on the same day.' : undefined };
    setErrors(next);
    if (next.name) return document.querySelector<HTMLInputElement>('#staff-form input')?.focus();
    if (!next.hours) save.mutate(undefined, { onError: (error) => setErrors({ form: messageOf(error) }) });
  };
  return (
    <Dialog open wide onOpenChange={(o) => !o && onClose()} title={member ? `Edit ${member.name}` : 'New team member'} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" type="submit" form="staff-form" busy={save.isPending}>Save team member</Button></>}>
      <form id="staff-form" noValidate className="space-y-5" onSubmit={submit}>
        <div className="grid gap-4 sm:grid-cols-2"><Field label="Name" error={errors.name}><Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></Field><ToneField value={color} onChange={(e) => setColor(e.target.value as Tone)} /></div>
        <fieldset><legend className="mb-1 text-[13px] font-semibold">Services</legend>{services.length ? <div className="grid gap-x-4 sm:grid-cols-2">{services.map((s) => <Check key={s.id} label={s.name} checked={serviceIds.includes(s.id)} onChange={(e) => setServiceIds(e.target.checked ? [...serviceIds, s.id] : serviceIds.filter((x) => x !== s.id))} />)}</div> : <p className="text-sm text-muted">Add services first, then choose them here.</p>}</fieldset>
        <fieldset><legend className="mb-1 text-[13px] font-semibold">Working hours</legend><ul className="divide-y">{DAYS.map((d, i) => <DayHours key={d} day={d} weekday={i + 1} periods={hours[i]!} onChange={(v) => setHours(hours.map((x, j) => (j === i ? v : x)))} />)}</ul>{errors.hours && <p role="alert" className="mt-2 text-[13px] font-medium text-danger">{errors.hours}</p>}</fieldset>
        {errors.form && <FormError>{errors.form}</FormError>}
      </form>
    </Dialog>
  );
}
function hoursText(hours: Hours[]) {
  if (!hours.length) return 'No working hours yet';
  const days = [...Map.groupBy(hours, (h) => h.weekday)].map(([weekday, periods]) => ({ day: DAYS[weekday - 1]!.slice(0, 3), text: periods.map((p) => `${minuteLabel(p.startMin)} to ${minuteLabel(p.endMin)}`).join(' and ') }));
  // Days with the same hours are written once.
  return [...Map.groupBy(days, (d) => d.text)].map(([text, same]) => `${same.length === 7 ? 'Every day' : same.map((d) => d.day).join(', ')}, ${text}`).join('; ');
}

export function TeamScreen() {
  const { role, studio } = useSession();
  const { say } = useNotice();
  const staff = useStaff();
  const services = useServices();
  const [member, setMember] = useState<StaffMember | 'new' | null>(null);
  const [service, setService] = useState<Service | 'new' | null>(null);
  const [idea, setIdea] = useState<Idea>();
  const [archiving, setArchiving] = useState<{ path: string; name: string } | null>(null);
  const archive = useAction((path: string) => api(path, { method: 'DELETE' }), () => { say(`${archiving?.name ?? 'It'} was archived.`); setArchiving(null); });
  const owner = role === 'OWNER';
  const tools = (name: string, edit: () => void, path: string) => owner && <span className="flex shrink-0"><Button variant="quiet" size="icon" aria-label={`Edit ${name}`} title="Edit" onClick={edit}><Pencil /></Button><Button variant="quiet" size="icon" aria-label={`Archive ${name}`} title="Archive" onClick={() => { archive.reset(); setArchiving({ path, name }); }}><Archive /></Button></span>;
  return (
    <>
      <PageHead title="Team & services">{owner ? 'Hours and services decide which times can be booked and offered.' : 'Only the owner can change these.'}</PageHead>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card className="overflow-hidden"><header className="flex min-h-16 items-center justify-between gap-3 border-b px-5"><h2 className="text-lg font-semibold">Team</h2>{owner && <Button size="sm" onClick={() => setMember('new')}><Plus />Add person</Button>}</header>
          {staff.error && !staff.data ? <LoadError error={staff.error} retry={() => void staff.refetch()} /> : !staff.data ? <Skeleton className="m-5 h-40" /> : staff.data.length ? <ul className="divide-y">{staff.data.map((s) => <li key={s.id} className="flex items-center gap-3 py-3 pr-2 pl-5"><Avatar name={s.name} tone={s.color} /><div className="min-w-0 flex-1"><p className="truncate font-semibold">{s.name}</p><p className="text-[13px] text-muted">{hoursText(s.hours)}</p><p className="text-[13px] text-muted">{plural(s.serviceIds.length, 'service')}</p></div>{tools(s.name, () => setMember(s), `/staff/${s.id}`)}</li>)}</ul> : <Empty title="No team members yet">Add your services first, then the people who offer them.</Empty>}
        </Card>
        <Card className="overflow-hidden"><header className="flex min-h-16 items-center justify-between gap-3 border-b px-5"><h2 className="text-lg font-semibold">Services</h2>{owner && <Button size="sm" onClick={() => setService('new')}><Plus />Add service</Button>}</header>
          {services.error && !services.data ? <LoadError error={services.error} retry={() => void services.refetch()} /> : !services.data ? <Skeleton className="m-5 h-40" /> : services.data.length ? <ul className="divide-y">{services.data.map((s) => <li key={s.id} className="flex min-h-[68px] items-center gap-3 py-2 pr-2 pl-5"><i aria-hidden data-tone={s.color} className="h-9 w-1 rounded-full bg-(--t-bar)" /><div className="min-w-0 flex-1"><p className="truncate font-semibold">{s.name}</p><p className="text-[13px] text-muted">{s.durationMin} min{s.bufferMin > 0 && `, then ${s.bufferMin} min to prepare`}</p></div><span className="tnum text-sm font-semibold whitespace-nowrap">{money(s.priceMinor, studio.currency)}</span>{tools(s.name, () => setService(s), `/services/${s.id}`)}</li>)}</ul> : <><Empty title="No services yet">Add what you offer, with its length and price.</Empty>{owner && <div className="flex flex-wrap justify-center gap-2 px-5 pb-6">{BUSINESS[studio.type].ideas.map((i) => <Button key={i.name} size="sm" onClick={() => { setIdea(i); setService('new'); }}><Plus />{i.name}, {i.minutes} min</Button>)}</div>}</>}
        </Card>
      </div>
      {member && <StaffDialog member={member === 'new' ? undefined : member} services={services.data ?? []} onClose={() => setMember(null)} />}{service && <ServiceDialog service={service === 'new' ? undefined : service} idea={idea} onClose={() => { setService(null); setIdea(undefined); }} />}
      <Confirm open={!!archiving} onOpenChange={() => setArchiving(null)} title={`Archive ${archiving?.name}?`} confirm="Archive" danger busy={archive.isPending} error={archive.error ? messageOf(archive.error) : null} onConfirm={() => archiving && archive.mutate(archiving.path)}><p>It can no longer be booked or offered. Past visits and reports keep it.</p></Confirm>
    </>
  );
}
