'use client';
import { X } from 'lucide-react';
import { Dialog as Primitive } from 'radix-ui';
import type { ReactNode } from 'react';
import { useReturnFocus } from '@/lib/focus';
import { cn } from '@/lib/utils';

interface Props { open: boolean; onOpenChange: (open: boolean) => void; title: string; description?: ReactNode; children: ReactNode; footer?: ReactNode; side?: boolean; wide?: boolean }

/** Centred dialog, or a side panel with `side`. Radix traps focus and gives it back on close. */
export function Dialog({ open, onOpenChange, title, description, children, footer, side, wide }: Props) {
  const focus = useReturnFocus();
  return (
    <Primitive.Root open={open} onOpenChange={onOpenChange}>
      <Primitive.Portal>
        <Primitive.Overlay className="anim-overlay fixed inset-0 z-50 bg-(--overlay)" />
        <Primitive.Content
          {...focus}
          {...(description ? {} : { 'aria-describedby': undefined })}
          className={cn(
            'fixed z-50 flex flex-col bg-surface shadow-overlay outline-none',
            side ? 'anim-panel inset-y-0 right-0 w-full max-w-[440px] sm:border-l'
              : cn('anim-pop inset-x-0 bottom-0 max-h-[92dvh] rounded-t-2xl sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[calc(100%-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl', wide ? 'sm:max-w-[620px]' : 'sm:max-w-[470px]'),
          )}
        >
          <header className="flex items-start gap-4 px-6 pt-5 pb-4">
            <div className="min-w-0 flex-1">
              <Primitive.Title className="text-lg leading-snug font-semibold break-words">{title}</Primitive.Title>
              {description && <Primitive.Description asChild><div className="mt-1 text-sm text-muted">{description}</div></Primitive.Description>}
            </div>
            <Primitive.Close aria-label="Close" className="-mt-1.5 -mr-2 grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-sunken lg:size-9"><X className="size-4.5" /></Primitive.Close>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">{children}</div>
          {footer && <footer className="flex flex-col-reverse gap-2 border-t px-6 py-4 sm:flex-row sm:justify-end">{footer}</footer>}
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}
