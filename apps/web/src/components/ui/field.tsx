'use client';
import { ChevronDown } from 'lucide-react';
import { type ComponentProps, type ReactElement, type ReactNode, cloneElement, useId } from 'react';
import { cn } from '@/lib/utils';

const control = 'w-full rounded-control border border-control bg-surface text-ink placeholder:text-faint aria-invalid:border-danger disabled:opacity-60 text-base lg:text-sm';
export const Input = ({ className, ...props }: ComponentProps<'input'>) => <input className={cn(control, 'h-11 px-3 lg:h-[42px]', className)} {...props} />;
export const Textarea = ({ className, ...props }: ComponentProps<'textarea'>) => <textarea className={cn(control, 'min-h-20 px-3 py-2.5', className)} {...props} />;
export const Select = ({ className, children, ...props }: ComponentProps<'select'>) => (
  <span className={cn('relative block', className)}>
    <select className={cn(control, 'h-11 appearance-none truncate pr-9 pl-3 lg:h-[42px]')} {...props}>{children}</select>
    <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted" />
  </span>
);
type ControlProps = { id?: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string };

/** Label, control, hint and error, tied together for screen readers. */
export function Field({ label, error, hint, children, className }: { label: string; error?: string; hint?: ReactNode; children: ReactElement<ControlProps>; className?: string }) {
  const id = useId();
  const note = error || hint ? `${id}-note` : undefined;
  return (
    <div className={cn('min-w-0', className)}>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-semibold">{label}</label>
      {cloneElement(children, { id, 'aria-invalid': error ? true : undefined, 'aria-describedby': note })}
      {error ? <p id={note} className="mt-1.5 text-[13px] font-medium text-danger">{error}</p> : hint ? <p id={note} className="mt-1.5 text-[13px] text-muted">{hint}</p> : null}
    </div>
  );
}
export function Check({ label, error, ...props }: ComponentProps<'input'> & { label: ReactNode; error?: string }) {
  const id = useId();
  return (
    <div>
      <label className="flex min-h-11 items-start gap-3 py-2 text-sm lg:min-h-0">
        <input type="checkbox" className="mt-0.5 size-[18px] shrink-0 accent-(--link)" aria-invalid={error ? true : undefined} aria-describedby={error ? id : undefined} {...props} />
        <span className="min-w-0">{label}</span>
      </label>
      {error && <p id={id} className="text-[13px] font-medium text-danger">{error}</p>}
    </div>
  );
}
export const FormError = ({ children }: { children?: ReactNode }) => (children ? <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-sm font-medium text-danger">{children}</p> : null);
