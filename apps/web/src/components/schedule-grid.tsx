'use client';
import { Ban, Check, Timer, UserX } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { minuteLabel, minuteOfDay, time, timeCaps, timeRange } from '@/lib/time';
import type { Appointment, CalendarBlock, CalendarOpening, OpeningStatus } from '@/lib/types';
import { cn } from '@/lib/utils';

const HOUR = 80;
const px = (minutes: number) => (minutes * HOUR) / 60;
const GUTTER = 77;
const PAD = 21;

export interface Column { key: string; head: React.ReactNode; label: string; appointments: Appointment[]; openings: CalendarOpening[]; blocks: CalendarBlock[]; isNow: boolean; off?: string }
export const OPENING_TEXT: Record<OpeningStatus, string> = {
  OFFERING: 'On offer', HELD: 'Held, confirm', EXHAUSTED: 'Still open', WAITING: 'Open, waiting', FILLED: 'Filled', CLOSED: 'Closed',
};

export function ScheduleGrid({ columns, now, zone, startMin, endMin, onAppointment, onOpening, height, minColumn = 150 }: {
  columns: Column[]; now: number; zone: string; startMin: number; endMin: number; height: string; minColumn?: number;
  onAppointment: (id: string) => void; onOpening: (id: string) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const nowIso = new Date(now).toISOString();
  const nowMin = minuteOfDay(nowIso, zone);
  const showNow = columns.some((c) => c.isNow) && nowMin >= startMin && nowMin <= endMin;
  // Open on the hour in progress; afterwards the scroll position belongs to the user.
  const target = showNow ? Math.floor(nowMin / 60) * 60 : startMin;
  const key = columns.map((c) => c.key).join();
  const positioned = useRef('');
  useEffect(() => {
    if (!scroller.current || positioned.current === key) return;
    positioned.current = key;
    scroller.current.scrollTop = px(target - startMin);
  }, [key, target, startMin]);

  const hours = Array.from({ length: Math.floor((endMin - startMin) / 60) + 1 }, (_, i) => startMin + i * 60);
  const body = px(endMin - startMin);
  const place = (start: string, minutes: number) => ({ top: PAD + px(minuteOfDay(start, zone) - startMin) + 3, height: Math.max(px(minutes) - 6, 18) });
  const template = { gridTemplateColumns: `${GUTTER}px repeat(${columns.length}, minmax(${minColumn}px, 1fr))` };
  return (
    <div ref={scroller} role="region" aria-label="Schedule. Scrolls up and down." tabIndex={0} className="relative overflow-auto rounded-b-card" style={{ height }}>
      <div className="min-w-fit">
        <div className="sticky top-0 z-[5] grid border-b bg-sunken" style={template}>
          <div className="sticky left-0 bg-sunken" />
          {columns.map((c) => <div key={c.key} className="flex h-[53px] min-w-0 items-center justify-center gap-2.5 px-2">{c.head}</div>)}
        </div>
        <div className="relative grid" style={{ ...template, height: body + PAD + 26 }}>
          <div className="sticky left-0 z-[3] bg-surface">
            {hours.map((m) => <span key={m} className={cn('tnum absolute right-[17px] -translate-y-1/2 text-[13px] text-muted', showNow && Math.abs(m - nowMin) < 14 && 'invisible')} style={{ top: PAD + px(m - startMin) }}>{minuteLabel(m).toUpperCase().replace(':00', '')}</span>)}
            {showNow && <span className="tnum absolute left-2 w-[60px] -translate-y-1/2 rounded-md bg-clay-solid py-[3px] text-center text-[11px] font-bold text-white" style={{ top: PAD + px(nowMin - startMin) }}><span className="sr-only">Now </span>{timeCaps(nowIso, zone)}</span>}
          </div>
          {columns.map((c, index) => (
            <div key={c.key} role="group" aria-label={c.label} className="relative border-l">
              {hours.map((m) => <span key={m} aria-hidden><i className="absolute inset-x-0 border-t" style={{ top: PAD + px(m - startMin) }} />{m < endMin && <i className="absolute inset-x-0 border-t border-dashed opacity-80" style={{ top: PAD + px(m - startMin) + HOUR / 2 }} />}</span>)}
              {c.off && !c.appointments.length && <p className="absolute inset-x-2 top-24 text-center text-xs text-faint">{c.off}</p>}
              {c.isNow && showNow && <i aria-hidden className="absolute inset-x-0 z-[1] h-0.5 bg-clay-line" style={{ top: PAD + Math.round(px(nowMin - startMin)) - 1 }}>{index === columns.findIndex((x) => x.isNow) && <b className="absolute -top-[3px] -left-1 size-2 rounded-full bg-clay-line" />}</i>}
              {c.blocks.map((b) => (
                <div key={b.id} style={place(b.startsAt, (Date.parse(b.endsAt) - Date.parse(b.startsAt)) / 60000)} className="absolute right-1.5 left-1.5 z-[2] flex items-start gap-2 overflow-hidden rounded-md border bg-track px-3 py-2 text-[13px] text-muted"><Ban aria-hidden className="mt-0.5 size-3.5 shrink-0" /><span className="line-clamp-2"><span className="sr-only">Blocked {timeRange(b.startsAt, b.endsAt, zone)}: </span>{b.label}</span></div>
              ))}
              {[...c.appointments, ...c.openings].filter((v) => v.bufferMin > 0).map((v) => (
                <i key={`${v.id}-buffer`} aria-hidden title={`${v.bufferMin} min to prepare`} style={place(v.endsAt, v.bufferMin)} className="absolute right-1.5 left-1.5 z-[1] rounded-md bg-[repeating-linear-gradient(135deg,var(--color-track)_0_5px,transparent_5px_10px)]" />
              ))}
              {c.openings.map((o) => (
                <button key={o.id} type="button" onClick={() => onOpening(o.id)} style={place(o.startsAt, o.durationMin)}
                  className="absolute right-1.5 left-1.5 z-[2] flex flex-col justify-center overflow-hidden rounded-[7px] border-[1.5px] border-dashed border-clay-line bg-clay-soft px-3.5 text-left text-clay hover:brightness-[0.98]">
                  <span className="flex min-w-0 items-center gap-2 text-sm leading-tight font-semibold"><Timer aria-hidden className="size-3.5 shrink-0" /><span className="truncate">{OPENING_TEXT[o.status]}</span></span>
                  {o.durationMin >= 40 && <span className="mt-0.5 truncate text-[12.5px]">{o.serviceName} · {o.durationMin} min</span>}<span className="sr-only">, {timeRange(o.startsAt, o.endsAt, zone)}. Open recovery</span>
                </button>
              ))}
              {c.appointments.map((a) => <Entry key={a.id} a={a} zone={zone} style={place(a.startsAt, a.durationMin)} onOpen={() => onAppointment(a.id)} />)}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Entry({ a, zone, style, onOpen }: { a: Appointment; zone: string; style: React.CSSProperties; onOpen: () => void }) {
  const short = a.durationMin < 40;
  const Icon = a.status === 'COMPLETED' ? Check : a.status === 'NO_SHOW' ? UserX : null;
  const status = { BOOKED: '', COMPLETED: ', attended', NO_SHOW: ', no-show', CANCELLED: ', cancelled' }[a.status];
  return (
    <button type="button" onClick={onOpen} data-tone={a.color} style={style} title={`${a.customerName} · ${a.serviceName} · ${time(a.startsAt, zone)}`}
      className="absolute right-1.5 left-1.5 z-[2] flex flex-col justify-center overflow-hidden rounded-[7px] border-l-[3px] border-(--t-bar) bg-(--t-bg) pr-2.5 pl-3 text-left text-(--t-ink) hover:brightness-[0.97] dark:hover:brightness-110">
      <span className="flex min-w-0 items-center gap-1.5 text-sm leading-tight font-semibold"><span className="truncate">{a.customerName}</span>{Icon && <Icon aria-hidden className="size-3.5 shrink-0" />}{short && <span className="truncate text-xs font-normal">{a.serviceName}</span>}</span>
      {!short && <span className="mt-0.5 truncate text-[12.5px]">{a.serviceName} · {a.durationMin} min</span>}<span className="sr-only">, {timeRange(a.startsAt, a.endsAt, zone)} with {a.staffName}{status}</span>
    </button>
  );
}
