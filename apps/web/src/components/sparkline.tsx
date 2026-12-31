import { weekdayDate } from '@/lib/time';
import type { TrendPoint } from '@/lib/types';

/** Seven real days. The dot marks the selected day. Read aloud as a list of values. */
export function Sparkline({ points, colour, name, format = String }: { points: TrendPoint[]; colour: string; name: string; format?: (v: number) => string }) {
  const [w, h, pad] = [78, 38, 4];
  const values = points.map((p) => p.value);
  const [min, max] = [Math.min(...values), Math.max(...values)];
  const xy = values.map((v, i) => [pad + (i * (w - pad * 2)) / (values.length - 1), max === min ? h / 2 : 5 + (1 - (v - min) / (max - min)) * (h - 14)] as const);
  const line = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const last = xy[xy.length - 1]!;
  const id = `trend-${name.replace(/\W/g, '')}`;
  const text = `${name}, last seven days: ${points.map((p) => `${weekdayDate(p.date)} ${format(p.value)}`).join(', ')}`;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={text} className="shrink-0">
      <title>{points.map((p) => `${weekdayDate(p.date)}: ${format(p.value)}`).join('\n')}</title>
      <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={colour} stopOpacity="0.16" /><stop offset="1" stopColor={colour} stopOpacity="0" /></linearGradient></defs>
      <path d={`${line} L${last[0]} ${h} L${pad} ${h}Z`} fill={`url(#${id})`} /><path d={line} fill="none" stroke={colour} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" /><circle cx={last[0]} cy={last[1]} r="3" fill={colour} />
    </svg>
  );
}
