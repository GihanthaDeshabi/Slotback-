import { cva, type VariantProps } from 'class-variance-authority';
import { LoaderCircle } from 'lucide-react';
import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 rounded-control text-sm font-semibold whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-60 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-on-primary hover:bg-primary-hover',
        outline: 'border bg-surface text-ink hover:bg-sunken',
        quiet: 'text-ink hover:bg-sunken',
        danger: 'border border-danger/40 bg-surface text-danger hover:bg-danger-soft',
        link: 'text-link underline-offset-4 hover:underline',
      },
      size: { md: 'h-11 px-4 lg:h-[42px]', sm: 'h-11 px-3 lg:h-9 lg:text-[13px]', lg: 'h-13 rounded-[10px] px-5 text-base', icon: 'size-11 lg:size-[42px]', bare: '' },
    },
    defaultVariants: { variant: 'outline', size: 'md' },
  },
);
interface Props extends ComponentProps<'button'>, VariantProps<typeof buttonVariants> { asChild?: boolean; busy?: boolean }

export function Button({ className, variant, size, asChild, busy, children, disabled, type = 'button', ...props }: Props) {
  const classes = cn(buttonVariants({ variant, size }), className);
  if (asChild) return <Slot.Root className={classes} {...props}>{children}</Slot.Root>;
  return (
    <button type={type} className={classes} disabled={disabled || busy} aria-busy={busy || undefined} {...props}>
      {busy && <LoaderCircle aria-hidden className="animate-spin" />}{children}
    </button>
  );
}
