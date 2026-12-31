'use client';
import { AlertDialog } from 'radix-ui';
import type { ReactNode } from 'react';
import { useReturnFocus } from '@/lib/focus';
import { Button } from './button';

interface Props {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; children: ReactNode; confirm: string; cancel?: string; danger?: boolean; busy?: boolean; error?: string | null; onConfirm: () => void;
}
/** Says what will happen before it happens. Stays open if the action fails. */
export function Confirm({ open, onOpenChange, title, children, confirm, cancel = 'Go back', danger, busy, error, onConfirm }: Props) {
  const focus = useReturnFocus();
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="anim-overlay fixed inset-0 z-[60] bg-(--overlay)" />
        <AlertDialog.Content {...focus} className="anim-pop fixed inset-x-0 bottom-0 z-[60] rounded-t-2xl bg-surface p-6 shadow-overlay outline-none sm:inset-x-auto sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:w-[calc(100%-2rem)] sm:max-w-[450px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl">
          <AlertDialog.Title className="text-lg font-semibold">{title}</AlertDialog.Title>
          <AlertDialog.Description asChild><div className="mt-2 space-y-3 text-[15px] text-muted">{children}</div></AlertDialog.Description>
          {error && <p role="alert" className="mt-4 rounded-lg bg-danger-soft px-3 py-2 text-sm font-medium text-danger">{error}</p>}
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <AlertDialog.Cancel asChild><Button>{cancel}</Button></AlertDialog.Cancel>
            <Button variant={danger ? 'danger' : 'primary'} busy={busy} onClick={onConfirm}>{confirm}</Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
