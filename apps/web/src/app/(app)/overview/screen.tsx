'use client';
import { ArrowUpRight, CalendarCheck, CalendarDays, ChevronLeft, ChevronRight, RotateCcw, UsersRound, WalletCards, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import { Agenda } from '@/components/agenda';
import { AppointmentDrawer } from '@/components/appointment-drawer';
import { LivePanel } from '@/components/recovery-panel';
import { ScheduleGrid } from '@/components/schedule-grid';
import { useSession } from '@/components/shell';
import { Sparkline } from '@/components/sparkline';
import { Avatar, Card, LoadError, Skeleton } from '@/components/ui/bits';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/field';
import { useBusinessNow, useMedia, useOverview } from '@/lib/hooks';
import { greeting, longDate, shiftDate, time, weekday, weekdayDate } from '@/lib/time';
import type { Overview, TrendPoint } from '@/lib/types';
import { amount, firstName, money, plural } from '@/lib/utils';

export function DayNav({ date, today, onChange }: { date: string; today: string; onChange: (date: string | undefined) => void }) {
  return (
    <div role="group" aria-label="Choose a day" className="flex h-11 items-stretch overflow-hidden rounded-control border bg-surface lg:h-[42px]">
      <button type="button" aria-label="Previous day" onClick={() => onChange(shiftDate(date, -1))} className="grid w-11 place-items-center hover:bg-sunken lg:w-[42px]"><ChevronLeft className="size-4" /></button>
      <button type="button" onClick={() => onChange(undefined)} aria-label={date === today ? 'Today' : `${weekdayDate(date)}, go to today`} className="tnum flex min-w-[102px] items-center justify-center gap-2 border-x px-3.5 text-sm font-semibold whitespace-nowrap hover:bg-sunken"><CalendarDays aria-hidden className="size-4" />{date === today ? 'Today' : weekdayDate(date)}</button>
      <button type="button" aria-label="Next day" onClick={() => onChange(shiftDate(date, 1))} className="grid w-11 place-items-center hover:bg-sunken lg:w-[42px]"><ChevronRight className="size-4" /></button>
    </div>
  );
}

function Metric({ icon: Icon, label, value, prefix, note, trend, colour, format }: { icon: LucideIcon; label: string; value: string; prefix?: string; note: string; trend: TrendPoint[] | null; colour: string; format?: (v: number) => string }) {
  return (
    <div className="min-w-0 px-4 py-3.5 max-xl:border-b max-xl:odd:border-r xl:border-r xl:px-6 xl:py-0 xl:last:border-r-0 max-xl:nth-last-[-n+2]:border-b-0">
      <dt className="flex items-center gap-2 text-[13px] font-medium text-muted xl:text-sm"><Icon aria-hidden className="size-4 shrink-0" strokeWidth={1.8} /><span className="truncate">{label}</span></dt>
      <dd>
        <span className="mt-1.5 flex items-center justify-between gap-2"><span className="tnum text-[27px] leading-[1.3] font-semibold tracking-[-0.03em] whitespace-nowrap xl:text-[34px]">{prefix && <span className="mr-2 text-sm font-semibold tracking-normal xl:text-[15px]">{prefix}</span>}{value}</span>{trend && <span className="max-sm:hidden"><Sparkline points={trend} colour={colour} name={label} format={format} /></span>}</span>
        <span className="mt-1 block text-[13px] text-muted">{note}</span>
      </dd>
    </div>
  );
}

function Summary({ data }: { data: Overview }) {
  const { studio } = useSession();
  const { appointments, waitlist, recovered, sales } = data.metrics;
  const when = data.date === data.today ? 'today' : weekdayDate(data.date);
  return (
    <Card aria-label={`Summary for ${longDate(data.date)}`} className="xl:py-[22px]">
      <dl className={sales ? 'grid grid-cols-2 xl:grid-cols-4' : 'grid grid-cols-2 xl:grid-cols-3'}>
        <Metric icon={CalendarCheck} label="Appointments" value={String(appointments.value)} note={`${appointments.completed} completed ${when}`} trend={appointments.trend} colour="var(--trend-green)" />
        <Metric icon={UsersRound} label="On the waitlist" value={String(waitlist.value)} note={waitlist.openOffers ? plural(waitlist.openOffers, 'active offer') : 'No active offer'} trend={waitlist.trend} colour="var(--trend-lilac)" />
        <Metric icon={RotateCcw} label="Recovered visits" value={String(recovered.value)} note={recovered.cancellations ? `From ${plural(recovered.cancellations, 'cancellation')}` : `No cancellations ${when}`} trend={recovered.trend} colour="var(--trend-clay)" />
        {sales && <Metric icon={WalletCards} label="Recovered sales" prefix={studio.currency} value={amount(sales.valueMinor, studio.currency)} note="From attended visits" trend={sales.trend} colour="var(--trend-green)" format={(v) => money(v, studio.currency)} />}
      </dl>
    </Card>
  );
}

function ToRecord({ data, now, onOpen }: { data: Overview; now: number; onOpen: (id: string) => void }) {
  const { studio } = useSession();
  const due = data.calendar.appointments.filter((a) => a.status === 'BOOKED' && Date.parse(a.endsAt) <= now);
  if (!due.length) return null;
  return (
    <Card className="px-6 py-[18px]">
      <h2 className="text-lg font-semibold">Needs an outcome</h2><p className="text-[13px] text-muted">These visits have ended.</p>
      <ul className="mt-3 divide-y">{due.map((a) => <li key={a.id}><button type="button" onClick={() => onOpen(a.id)} className="flex min-h-14 w-full items-center gap-3 rounded-lg py-2 text-left hover:bg-sunken"><Avatar name={a.customerName} className="size-8 text-[11px]" /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{a.customerName}</span><span className="block truncate text-[13px] text-muted">{a.serviceName} · {time(a.startsAt, studio.timezone)}</span></span><ChevronRight aria-hidden className="size-4 text-muted" /></button></li>)}</ul>
    </Card>
  );
}

export function OverviewScreen() {
  const { user, studio } = useSession();
  const router = useRouter();
  const [date, setDate] = useState<string>();
  const [open, setOpen] = useState<string | null>(null);
  const [staffId, setStaffId] = useState('');
  const phone = useMedia('(max-width: 767px)');
  const { data, error, refetch, dataUpdatedAt, isPlaceholderData } = useOverview(date);
  const now = useBusinessNow(data?.now, data?.clockRunning ?? false, dataUpdatedAt);
  if (!data) {
    return error ? <LoadError error={error} retry={() => void refetch()} /> : (
      <div aria-busy="true" aria-label="Loading the overview"><Skeleton className="h-12 w-80 max-w-full" /><Skeleton className="mt-8 h-[137px]" /><div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_350px]"><Skeleton className="h-[560px]" /><Skeleton className="h-80" /></div></div>
    );
  }
  const zone = studio.timezone;
  const { calendar, lead, live } = data;
  const isToday = data.date === data.today;
  const hours = calendar.staff.flatMap((s) => s.hours.filter((h) => h.weekday === weekday(data.date)));
  const startMin = Math.floor(Math.min(...hours.map((h) => h.startMin), 540) / 60) * 60;
  const endMin = Math.ceil(Math.max(...hours.map((h) => h.endMin), 1080) / 60) * 60;
  const toRecovery = (id: string) => router.push(`/recoveries/${id}`);
  const panel: ReactNode = lead ? <LivePanel live={live} lead={lead} now={data.now} running={data.clockRunning} receivedAt={dataUpdatedAt} /> : (
    <Card className="px-6 py-7"><h2 className="text-lg font-semibold">No open times</h2><p className="mt-1.5 text-sm text-muted">When someone cancels, open their booking and choose “Cancel & find a replacement”. The offer and its countdown appear here.</p><Button asChild className="mt-5"><Link href="/recoveries">Past recoveries</Link></Button></Card>
  );
  return (
    <div className={isPlaceholderData ? 'opacity-70 transition-opacity' : undefined}>
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="min-w-0"><h1 className="display text-[32px] leading-[1.15] xl:text-[42px]">{greeting(data.now, zone)}, {firstName(user.name)}</h1><p className="mt-1 text-[15px] text-muted">{longDate(data.date)}</p></div>
        <DayNav date={data.date} today={data.today} onChange={(d) => setDate(d === data.today ? undefined : d)} />
      </header>
      {phone && lead && isToday && <div className="mt-5 space-y-5">{panel}</div>}
      <div className="mt-5 xl:mt-[23px]"><Summary data={data} /></div>
      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px] xl:mt-[23px] xl:grid-cols-[minmax(0,1fr)_351px] xl:gap-[22px]">
        <Card className="min-w-0 overflow-hidden">
          <header className="flex h-[65px] items-center justify-between gap-3 border-b px-4 md:px-6"><h2 className="text-lg font-semibold tracking-[-0.01em] md:text-xl">Day schedule</h2><Link href="/calendar" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-link underline-offset-4 hover:underline">View calendar<ArrowUpRight aria-hidden className="size-4" /></Link></header>
          {phone ? (
            <><div className="border-b bg-sunken px-4 py-3"><Select aria-label="Show schedule for" value={staffId} onChange={(e) => setStaffId(e.target.value)}><option value="">Whole team</option>{calendar.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></div>
              <Agenda data={calendar} zone={zone} staffId={staffId} now={now} onAppointment={setOpen} onOpening={toRecovery} /></>
          ) : calendar.staff.length ? (
            <ScheduleGrid now={now} zone={zone} startMin={startMin} endMin={endMin} height="max(420px, min(620px, calc(100dvh - 460px)))" onAppointment={setOpen} onOpening={toRecovery}
              columns={calendar.staff.map((s) => ({
                key: `${data.date}-${s.id}`, label: s.name, isNow: isToday, off: s.hours.some((h) => h.weekday === weekday(data.date)) ? undefined : 'Not working', head: <><Avatar name={s.name} tone={s.color} className="size-[30px] text-[11px]" /><span className="truncate text-sm font-semibold">{s.name}</span></>,
                appointments: calendar.appointments.filter((a) => a.staffId === s.id), openings: calendar.openings.filter((o) => o.staffId === s.id), blocks: calendar.blocks.filter((b) => b.staffId === s.id),
              }))} />
          ) : <div className="px-6 py-14 text-center"><h3 className="font-semibold">Set up your team first</h3><p className="mx-auto mt-1 max-w-sm text-sm text-muted">Add your services, then the people who offer them and their hours.</p><Button asChild variant="primary" className="mt-4"><Link href="/team">Team & services</Link></Button></div>}
        </Card>
        <div className="min-w-0 space-y-5">{isToday && <ToRecord data={data} now={now} onOpen={setOpen} />}{!(phone && lead) && panel}</div>
      </div>
      {open && <AppointmentDrawer id={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
