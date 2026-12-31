'use client';
import { RefreshCw, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { messageOf } from '@/lib/api';
import type { Tone } from '@/lib/types';
import { cn, initials, toneFor } from '@/lib/utils';
import { Button } from './button';

export const Card = ({ className, ...props }: React.ComponentProps<'section'>) => <section className={cn('rounded-card border bg-surface', className)} {...props} />;
export function Avatar({ name, tone, className }: { name: string; tone?: Tone; className?: string }) {
  return <span aria-hidden data-tone={tone ?? toneFor(name)} className={cn('grid size-10 shrink-0 place-items-center rounded-full bg-(--t-bg) text-[13px] font-bold text-(--t-ink)', className)}>{initials(name)}</span>;
}
const TAGS = { good: 'bg-good-soft text-good', warn: 'bg-clay-badge text-clay', bad: 'bg-danger-soft text-danger', plain: 'bg-tint text-muted' };
export const Tag = ({ tone = 'plain', icon: Icon, children }: { tone?: keyof typeof TAGS; icon?: LucideIcon; children: ReactNode }) => (
  <span className={cn('inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap', TAGS[tone])}>{Icon && <Icon aria-hidden className="size-3.5" />}{children}</span>
);
export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={cn('animate-pulse rounded-lg bg-track', className)} />;
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="flex flex-col items-center gap-1.5 px-6 py-12 text-center"><h3 className="text-base font-semibold">{title}</h3>{children && <p className="max-w-sm text-sm text-muted">{children}</p>}{action && <div className="mt-3">{action}</div>}</div>;
}
export function LoadError({ error, retry }: { error: unknown; retry: () => void }) {
  return <div role="alert" className="flex flex-col items-center gap-3 px-6 py-12 text-center"><h3 className="text-base font-semibold">This could not be loaded</h3><p className="max-w-sm text-sm text-muted">{messageOf(error)}</p><Button onClick={retry}><RefreshCw />Try again</Button></div>;
}
export function PageHead({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0"><h1 className="display text-[32px] leading-[1.15] lg:text-[40px]">{title}</h1>{children && <p className="mt-1.5 max-w-2xl text-muted">{children}</p>}</div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}
export function Segments<T extends string>({ label, value, options, onChange, className }: { label: string; value: T; options: readonly { value: T; label: string; count?: number }[]; onChange: (value: T) => void; className?: string }) {
  return (
    <div role="group" aria-label={label} className={cn('inline-flex max-w-full overflow-x-auto rounded-control border bg-surface p-1', className)}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)} className="flex h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium whitespace-nowrap text-muted hover:text-ink aria-pressed:bg-tint aria-pressed:font-semibold aria-pressed:text-ink lg:h-8">
          {o.label}{o.count !== undefined && <span className="tnum text-xs text-faint">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}
export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (page: number) => void }) {
  if (total <= pageSize) return null;
  const pages = Math.ceil(total / pageSize);
  return <nav aria-label="Pages" className="flex items-center justify-between gap-3 border-t px-5 py-3 text-sm text-muted"><span className="tnum">Page {page} of {pages}, {total} in total</span><span className="flex gap-2"><Button size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button><Button size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button></span></nav>;
}
