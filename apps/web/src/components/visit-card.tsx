import { Timer } from 'lucide-react';
import { BUSINESS } from '@/lib/business';
import { countdown, localDate, time, timeRange, weekdayDate, zoneLabel } from '@/lib/time';
import type { PublicVisit } from '@/lib/types';
import { money } from '@/lib/utils';
import { Contours } from './logo';
import { Progress } from './recovery-panel';

export function VisitCard({ visit, window: open, now, promise }: { visit: PublicVisit; window?: { from: string; to: string }; now: number; promise?: string }) {
  const zone = visit.timezone;
  const Kind = BUSINESS[visit.type].icon;
  const date = localDate(visit.startsAt, zone);
  return (
    <section aria-label="The appointment" className="overflow-hidden rounded-card border bg-surface">
      <div className="relative bg-forest px-[22px] pt-[23px] pb-5 text-on-forest">
        <Contours className="top-0 right-0 h-full w-[146px]" />
        <p className="eyebrow relative text-lime">{date === localDate(visit.now, zone) && 'Today · '}{weekdayDate(date)}</p>
        <p className="display relative mt-3.5 text-[34px] leading-[1.3] whitespace-nowrap max-[380px]:text-[30px]">{timeRange(visit.startsAt, visit.endsAt, zone)}</p>
        <p className="relative mt-1 text-sm text-on-forest-muted">{zoneLabel(zone)}</p>
      </div>
      <div className="px-5 pt-6 pb-[22px]">
        <div className="flex items-center gap-3">
          <span aria-hidden className="grid size-[38px] shrink-0 place-items-center rounded-control bg-tint text-link"><Kind className="size-[18px]" /></span>
          <div className="min-w-0 flex-1"><p className="font-semibold break-words">{visit.serviceName}</p><p className="text-[13px] text-muted">{visit.staffName} · {visit.durationMin} min</p></div>
          <p className="tnum text-[15px] font-semibold whitespace-nowrap">{money(visit.priceMinor, visit.currency)}</p>
        </div>
        {open && (
          <div className="mt-[18px] border-t pt-[18px]">
            <p className="mb-4 flex items-center justify-between gap-2 text-sm"><span className="text-muted">{promise} {time(open.to, zone)}</span><span role="timer" aria-live="off" className="tnum flex items-center gap-2 font-semibold whitespace-nowrap text-clay"><Timer aria-hidden className="size-4" />{countdown(Date.parse(open.to) - now)} left</span></p>
            <Progress from={open.from} to={open.to} now={now} label="Time left" />
          </div>
        )}
      </div>
    </section>
  );
}
