'use client';
import { Ellipsis, FastForward, FlagTriangleRight, Pause, Play, RotateCcw, Timer } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Popover } from 'radix-ui';
import { useState } from 'react';
import { api, messageOf } from '@/lib/api';
import { useAction, useBusinessNow, useClock } from '@/lib/hooks';
import { time, timeCaps, zoneCity } from '@/lib/time';
import type { ClockState } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useNotice } from './notice';
import { useSession } from './shell';
import { Confirm } from './ui/confirm';

type Input = { action: 'ADVANCE'; minutes: number } | { action: 'PAUSE' | 'RUN' | 'VISIT_END' };

/** Moves the server's business clock. Offers, holds and reports follow it through the normal rules. */
export function DemoClock({ wide }: { wide?: boolean }) {
  const { studio: { timezone, name }, role } = useSession();
  const { data, dataUpdatedAt } = useClock(true);
  const { say, warn } = useNotice();
  const router = useRouter();
  const [replay, setReplay] = useState(false);
  const move = useAction((input: Input) => api<ClockState>('/demo/clock', { method: 'POST', body: input }), (state) => say(`The practice clock is now ${time(state.now, timezone)}.`));
  const reset = useAction(() => api<ClockState>('/demo/reset', { method: 'POST', body: { confirm: 'RESET' } }), (state) => { setReplay(false); say(`Everything is back at ${time(state.now, timezone)}.`); router.push('/overview'); });
  const running = data?.mode === 'RUNNING';
  const now = useBusinessNow(data?.now, running, dataUpdatedAt);
  const label = data ? timeCaps(new Date(now).toISOString(), timezone) : '–:–';
  const go = (input: Input) => move.mutate(input, { onError: (error) => warn(messageOf(error)) });

  const item = 'flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium hover:bg-sunken disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0';
  const menu = (
    <Popover.Portal>
      <Popover.Content side="right" align="end" sideOffset={10} collisionPadding={12} className="anim-pop z-[60] w-64 rounded-xl border bg-surface p-1.5 text-ink shadow-overlay">
        <p className="px-3 pt-2 pb-1.5 text-xs text-muted">Practice clock, {label}, {running ? 'running' : 'paused'}</p>
        <button type="button" className={item} disabled={move.isPending} onClick={() => go({ action: 'ADVANCE', minutes: 2 })}><Timer aria-hidden />+2 min</button>
        <button type="button" className={item} disabled={move.isPending} onClick={() => go({ action: 'ADVANCE', minutes: 10 })}><FastForward aria-hidden />Skip 10 min</button>
        <button type="button" className={item} disabled={move.isPending || !data?.visitEnd} onClick={() => go({ action: 'VISIT_END' })}><FlagTriangleRight aria-hidden />Jump to visit end{data?.visitEnd && <span className="tnum ml-auto text-xs text-muted">{time(data.visitEnd, timezone)}</span>}</button>
        <button type="button" className={item} disabled={move.isPending} onClick={() => go({ action: running ? 'PAUSE' : 'RUN' })}>{running ? <Pause aria-hidden /> : <Play aria-hidden />}{running ? 'Pause the clock' : 'Run in real time'}</button>
        {role === 'OWNER' && <div className="mt-1 border-t pt-1"><Popover.Close className={item} onClick={() => setReplay(true)}><RotateCcw aria-hidden />Replay this workspace…</Popover.Close></div>}
      </Popover.Content>
    </Popover.Portal>
  );
  return (
    <>
      <section aria-label="Practice clock" className={cn('on-dark rounded-card border border-rail-line bg-white/[0.04] p-[15px] text-white', !wide && 'max-xl:hidden')}>
        <p className="eyebrow flex items-center gap-2 text-[11px] text-rail-ink"><Timer aria-hidden className="size-4" />Practice clock</p>
        <p className="mt-2 flex items-baseline justify-between"><span className="tnum text-[22px] leading-tight font-semibold tracking-tight" data-testid="demo-time">{label}</span><span className="text-xs text-rail-muted">{zoneCity(timezone)}</span></p>
        <div className="mt-2 flex gap-2">
          <button type="button" disabled={move.isPending} onClick={() => go({ action: 'ADVANCE', minutes: 10 })} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-control border border-rail-line bg-rail-active text-[13px] font-semibold hover:brightness-125 disabled:opacity-60 xl:h-9"><FastForward aria-hidden className="size-4" />Skip 10 min</button>
          <Popover.Root><Popover.Trigger aria-label="More clock controls" className="grid h-11 w-11 place-items-center rounded-control border border-rail-line bg-rail-active hover:brightness-125 xl:h-9 xl:w-9"><Ellipsis className="size-4" /></Popover.Trigger>{menu}</Popover.Root>
        </div>
      </section>
      {!wide && (
        <Popover.Root>
          <Popover.Trigger className="on-dark flex w-full flex-col items-center gap-1 rounded-control border border-rail-line py-2 text-white hover:bg-rail-active xl:hidden"><Timer aria-hidden className="size-4" /><span className="tnum text-[11px] font-semibold whitespace-nowrap">{label.replace(' ', '')}</span><span className="sr-only">, open practice clock controls</span></Popover.Trigger>{menu}
        </Popover.Root>
      )}
      <Confirm open={replay} onOpenChange={setReplay} title={`Replay ${name}?`} confirm="Reset this workspace" danger busy={reset.isPending} error={reset.error ? messageOf(reset.error) : null} onConfirm={() => reset.mutate()}>
        <p>This deletes every booking, customer, waitlist entry and setting in {name}, including your own edits, and starts the scenario again.</p><p>Other businesses and all sign-ins stay as they are.</p>
      </Confirm>
    </>
  );
}
