'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { Ban, Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Agenda } from '@/components/agenda';
import { AppointmentDrawer } from '@/components/appointment-drawer';
import { useNotice } from '@/components/notice';
import { ScheduleGrid } from '@/components/schedule-grid';
import { useNewAppointment, useSession } from '@/components/shell';
import { Avatar, Card, LoadError, PageHead, Segments, Skeleton } from '@/components/ui/bits';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, FormError, Input, Select } from '@/components/ui/field';
import { api, applyFieldErrors, messageOf } from '@/lib/api';
import { useAction, useBusinessNow, useLiveQuery, useMedia, useOverview } from '@/lib/hooks';
import { localDate, longDate, shiftDate, shortDate, time, weekday, weekdayDate, weekStart } from '@/lib/time';
import type { CalendarData } from '@/lib/types';
import { DateTime } from 'luxon';
import { DayNav } from '../overview/screen';

const blockSchema = z.object({ staffId: z.string().min(1, 'Choose a person.'), date: z.string().min(1, 'Choose a date.'), start: z.string().min(1, 'Choose a time.'), minutes: z.string(), label: z.string().trim().min(2, 'Say why, for example “Lunch”.').max(80) });

function BlockDialog({ data, date, onClose }: { data: CalendarData; date: string; onClose: () => void }) {
  const { studio } = useSession();
  const { say, warn } = useNotice();
  const [problem, setProblem] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState: { errors } } = useForm<z.infer<typeof blockSchema>>({ resolver: zodResolver(blockSchema), defaultValues: { staffId: data.staff[0]?.id ?? '', date, start: '13:00', minutes: '60', label: '' } });
  const save = useAction((v: z.infer<typeof blockSchema>) => api('/availability/blocks', { method: 'POST', body: { staffId: v.staffId, startsAt: DateTime.fromISO(`${v.date}T${v.start}`, { zone: studio.timezone }).toISO(), minutes: Number(v.minutes), label: v.label } }), () => { say('The time is blocked.'); onClose(); });
  const remove = useAction((id: string) => api(`/availability/blocks/${id}`, { method: 'DELETE' }), () => say('The time is free again.'));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Block time" description="For breaks, training or time off. Nobody can be booked or offered this time."
      footer={<><Button onClick={onClose}>Close</Button><Button variant="primary" type="submit" form="block-form" busy={save.isPending}>Block time</Button></>}>
      <form id="block-form" noValidate className="grid grid-cols-2 gap-4" onSubmit={handleSubmit((v) => { setProblem(null); save.mutate(v, { onError: (e) => setProblem(applyFieldErrors(e, setError, ['staffId', 'label'])) }); })}>
        <Field className="col-span-2" label="Who" error={errors.staffId?.message}><Select {...register('staffId')}>{data.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
        <Field className="col-span-2" label="Reason" error={errors.label?.message}><Input placeholder="Lunch" maxLength={80} {...register('label')} /></Field>
        <Field className="col-span-2" label="Date" error={errors.date?.message}><Input type="date" {...register('date')} /></Field>
        <Field label="From" error={errors.start?.message}><Input type="time" step={900} {...register('start')} /></Field>
        <Field label="For"><Select {...register('minutes')}>{[15, 30, 45, 60, 90, 120, 240, 480].map((m) => <option key={m} value={m}>{m < 60 ? `${m} min` : `${m / 60} h`}</option>)}</Select></Field>
        {problem && <div className="col-span-2"><FormError>{problem}</FormError></div>}
      </form>
      {data.blocks.length > 0 && <section className="mt-6"><h3 className="text-sm font-semibold">Blocked in this view</h3><ul className="mt-2 divide-y rounded-lg border">{data.blocks.map((b) => <li key={b.id} className="flex items-center justify-between gap-3 py-1 pl-3 text-sm"><span className="min-w-0"><span className="block truncate font-medium">{b.label}</span><span className="text-[13px] text-muted">{data.staff.find((s) => s.id === b.staffId)?.name}, {weekdayDate(localDate(b.startsAt, studio.timezone))}, {time(b.startsAt, studio.timezone)}</span></span><button type="button" aria-label={`Remove ${b.label}`} disabled={remove.isPending} onClick={() => remove.mutate(b.id, { onError: (e) => warn(messageOf(e)) })} className="grid size-11 place-items-center rounded-lg text-danger hover:bg-danger-soft"><Trash2 className="size-4" /></button></li>)}</ul></section>}
    </Dialog>
  );
}

export function CalendarScreen() {
  const { studio } = useSession();
  const router = useRouter();
  const book = useNewAppointment();
  const overview = useOverview();
  const today = overview.data?.today;
  const phone = useMedia('(max-width: 767px)');
  const [view, setView] = useState<'day' | 'week'>('day');
  const [picked, setPicked] = useState<string>();
  const [staffId, setStaffId] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [blocking, setBlocking] = useState(false);
  const date = picked ?? today;
  const [from, to] = !date ? ['', ''] : view === 'week' ? [weekStart(date), shiftDate(weekStart(date), 6)] : [date, date];
  const { data, error, refetch, isPlaceholderData } = useLiveQuery<CalendarData>(['calendar', from, to], `/calendar?from=${from}&to=${to}`, !!date);
  const now = useBusinessNow(overview.data?.now, overview.data?.clockRunning ?? false, overview.dataUpdatedAt);
  const zone = studio.timezone;
  // A week shows one person at a time, so columns never hold overlapping visits.
  const person = data?.staff.find((s) => s.id === staffId) ?? data?.staff[0];
  const hours = data?.staff.flatMap((s) => s.hours) ?? [];
  const bounds = { startMin: Math.floor(Math.min(540, ...hours.map((h) => h.startMin)) / 60) * 60, endMin: Math.ceil(Math.max(1080, ...hours.map((h) => h.endMin)) / 60) * 60 };
  const toRecovery = (id: string) => router.push(`/recoveries/${id}`);
  const on = <T extends { startsAt: string }>(rows: T[], d: string) => rows.filter((r) => localDate(r.startsAt, zone) === d);
  return (
    <>
      <PageHead title="Calendar" actions={<><Button onClick={() => setBlocking(true)} disabled={!data?.staff.length}><Ban />Block time</Button><Button onClick={() => book({ date })}><Plus />Add appointment</Button></>}>{date ? (view === 'week' ? `${shortDate(from)} to ${longDate(to)}` : longDate(date)) : 'Loading…'}</PageHead>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {date && today && <DayNav date={date} today={today} onChange={(d) => setPicked(d && view === 'week' ? shiftDate(date, d > date ? 7 : -7) : d)} />}
        <Segments label="Calendar view" value={view} onChange={setView} options={[{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }]} />
        {(phone || view === 'week') && data && <Select aria-label="Show calendar for" className="min-w-44 max-sm:w-full" value={view === 'week' ? (person?.id ?? '') : staffId} onChange={(e) => setStaffId(e.target.value)}>{view === 'day' && <option value="">Whole team</option>}{data.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}
      </div>
      <Card className={isPlaceholderData ? 'overflow-hidden opacity-70' : 'overflow-hidden'}>
        {error && !data ? <LoadError error={error} retry={() => void refetch()} /> : !data || !date ? <Skeleton className="h-[600px]" /> : phone ? (
          view === 'day' ? <Agenda data={data} zone={zone} staffId={staffId} now={now} onAppointment={setOpen} onOpening={toRecovery} /> : (
            <div>{Array.from({ length: 7 }, (_, i) => shiftDate(from, i)).map((d) => {
              const only = { ...data, appointments: on(data.appointments, d), openings: on(data.openings, d), blocks: on(data.blocks, d) };
              const count = [only.appointments, only.openings, only.blocks].flat().filter((r) => r.staffId === person?.id).length;
              return <section key={d} className="border-b last:border-b-0"><h2 className="bg-sunken px-4 py-2.5 text-sm font-semibold">{weekdayDate(d)}{!count && <span className="ml-2 font-normal text-muted">Nothing booked</span>}</h2>{count > 0 && <Agenda data={only} zone={zone} staffId={person?.id ?? ''} now={now} onAppointment={setOpen} onOpening={toRecovery} />}</section>;
            })}</div>
          )
        ) : (
          <ScheduleGrid {...bounds} now={now} zone={zone} height="calc(100dvh - 292px)" minColumn={view === 'week' ? 128 : 150} onAppointment={setOpen} onOpening={toRecovery}
            columns={view === 'day' ? data.staff.map((s) => ({
              key: `${date}-${s.id}`, label: s.name, isNow: date === today, off: s.hours.some((h) => h.weekday === weekday(date)) ? undefined : 'Not working', head: <><Avatar name={s.name} tone={s.color} className="size-[30px] text-[11px]" /><span className="truncate text-sm font-semibold">{s.name}</span></>,
              appointments: data.appointments.filter((a) => a.staffId === s.id), openings: data.openings.filter((o) => o.staffId === s.id), blocks: data.blocks.filter((b) => b.staffId === s.id),
            })) : Array.from({ length: 7 }, (_, i) => shiftDate(from, i)).map((d) => ({
              key: `${d}-${person?.id}`, label: longDate(d), isNow: d === today, off: person?.hours.some((h) => h.weekday === weekday(d)) ? undefined : 'Not working',
              head: <button type="button" onClick={() => { setPicked(d); setView('day'); }} className={d === today ? 'rounded-md bg-tint px-2.5 py-1.5 text-sm font-bold text-link' : 'rounded-md px-2.5 py-1.5 text-sm font-semibold hover:bg-tint'}>{weekdayDate(d)}</button>,
              appointments: on(data.appointments, d).filter((a) => a.staffId === person?.id), openings: on(data.openings, d).filter((o) => o.staffId === person?.id), blocks: on(data.blocks, d).filter((b) => b.staffId === person?.id),
            }))} />
        )}
      </Card>
      {open && <AppointmentDrawer id={open} onClose={() => setOpen(null)} />}
      {blocking && data && date && <BlockDialog data={data} date={date} onClose={() => setBlocking(false)} />}
    </>
  );
}
