'use client';
import { Ban, Check, Timer, UserX } from 'lucide-react';
import { time } from '@/lib/time';
import type { Appointment, CalendarData } from '@/lib/types';
import { OPENING_TEXT } from './schedule-grid';
import { Empty } from './ui/bits';

type Row = { at: string; key: string; node: React.ReactNode };

/** Phones get a list grouped by start time instead of a squeezed grid. */
export function Agenda({ data, zone, staffId, now, onAppointment, onOpening }: { data: CalendarData; zone: string; staffId: string; now: number; onAppointment: (id: string) => void; onOpening: (id: string) => void }) {
  const mine = <T extends { staffId: string }>(rows: T[]) => rows.filter((r) => !staffId || r.staffId === staffId);
  const staffName = (id: string) => data.staff.find((s) => s.id === id)?.name ?? '';
  const icon = (a: Appointment) => (a.status === 'COMPLETED' ? <Check aria-label="Attended" className="size-4 shrink-0" /> : a.status === 'NO_SHOW' ? <UserX aria-label="No-show" className="size-4 shrink-0" /> : null);
  const rows: Row[] = [
    ...mine(data.appointments).map((a) => ({
      at: a.startsAt, key: a.id, node: (
        <button type="button" onClick={() => onAppointment(a.id)} data-tone={a.color} className="flex min-h-14 w-full min-w-0 items-center gap-3 rounded-lg border-l-[3px] border-(--t-bar) bg-(--t-bg) px-3 py-2 text-left text-(--t-ink)">
          <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{a.customerName}</span><span className="block truncate text-[13px]">{a.serviceName} · {a.durationMin} min{!staffId && ` · ${a.staffName}`}</span></span>{icon(a)}
        </button>
      ),
    })),
    ...mine(data.openings).map((o) => ({
      at: o.startsAt, key: o.id, node: (
        <button type="button" onClick={() => onOpening(o.id)} className="flex min-h-14 w-full min-w-0 items-center gap-3 rounded-lg border-[1.5px] border-dashed border-clay-line bg-clay-soft px-3 py-2 text-left text-clay">
          <Timer aria-hidden className="size-4 shrink-0" /><span className="min-w-0"><span className="block truncate text-[15px] font-semibold">{OPENING_TEXT[o.status]}</span><span className="block truncate text-[13px]">{o.serviceName} · {o.durationMin} min{!staffId && ` · ${staffName(o.staffId)}`}</span></span>
        </button>
      ),
    })),
    ...mine(data.blocks).map((b) => ({ at: b.startsAt, key: b.id, node: <p className="flex min-h-12 items-center gap-3 rounded-lg border bg-track px-3 text-[13px] text-muted"><Ban aria-hidden className="size-4 shrink-0" />{b.label}{!staffId && ` · ${staffName(b.staffId)}`}</p> })),
  ];
  const groups = [...Map.groupBy(rows, (r) => r.at)].sort(([a], [b]) => a.localeCompare(b));
  if (!groups.length) return <Empty title="Nothing booked">This day is free for the people you selected.</Empty>;
  const next = groups.findIndex(([at]) => Date.parse(at) > now);
  return (
    <ol className="divide-y">
      {groups.map(([at, items], index) => (
        <li key={at} className="grid grid-cols-[62px_minmax(0,1fr)] gap-2 px-4 py-3">
          <div className="pt-1.5"><span className="tnum text-[13px] font-semibold whitespace-nowrap">{time(at, zone)}</span>{index === next && <span className="block text-[11px] font-bold text-clay">Next</span>}</div>
          <div className="min-w-0 space-y-2">{items.map((i) => <div key={i.key}>{i.node}</div>)}</div>
        </li>
      ))}
    </ol>
  );
}
