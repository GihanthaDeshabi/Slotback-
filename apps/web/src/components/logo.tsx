import { cn } from '@/lib/utils';

export function Mark({ className, onDark }: { className?: string; onDark?: boolean }) {
  const bar = onDark ? 'var(--lime)' : 'var(--link)';
  return (
    <svg viewBox="0 0 32 26" aria-hidden className={cn('h-[26px] w-8', className)}>
      <path d="M6 0h6.6L6.6 26H0z" fill={bar} /><path d="M15.2 5.6h6.2L16.7 26h-6.2z" fill="var(--coral)" /><path d="M25.4 0H32l-6 26h-6.6z" fill={bar} />
    </svg>
  );
}
export function Logo({ onDark, small, compact }: { onDark?: boolean; small?: boolean; compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <Mark onDark={onDark} className={small ? 'h-4 w-5' : undefined} />
      <span className={cn('font-bold tracking-[-0.03em]', small ? 'text-base' : 'text-[25px] leading-none', onDark && 'text-white', compact && 'sr-only')}>SlotBack</span>
    </span>
  );
}
/** The one ornament: a few fine contour lines on forest surfaces. */
export function Contours({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 150 140" preserveAspectRatio="xMaxYMin slice" aria-hidden className={cn('pointer-events-none absolute', className)}>
      <g fill="none" stroke="var(--forest-line)" strokeWidth="0.8">
        {Array.from({ length: 13 }, (_, i) => (
          <path key={i} opacity={0.9 - i * 0.03} d={`M${8 + i * 6.6} -4 C ${-8 + i * 7.6} ${46 - i * 0.8}, ${-6 + i * 8} ${76 - i * 3.2}, ${44 + i * 5} ${74 - i * 3} S ${122 + i * 1.5} ${62 - i * 1.5}, 156 ${100 - i * 4.4}`} />
        ))}
      </g>
    </svg>
  );
}
