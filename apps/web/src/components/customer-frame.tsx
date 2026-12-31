import { MapPin } from 'lucide-react';
import type { ReactNode } from 'react';
import { Logo } from './logo';

/** Narrow page for customers. No staff navigation, no account. */
export function CustomerFrame({ studio, children }: { studio?: { name: string; city: string }; children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col px-5">
      <header className="flex h-[74px] items-center justify-between gap-4 border-b"><span className="min-w-0 truncate text-lg font-semibold tracking-[-0.01em]">{studio?.name ?? 'SlotBack'}</span>{studio && <span className="flex shrink-0 items-center gap-3 text-[13px] text-muted"><MapPin aria-hidden className="size-4" />{studio.city}</span>}</header>
      <main className="flex-1 pt-6">{children}</main>
      <footer className="flex justify-center pt-8 pb-9"><Logo small /></footer>
    </div>
  );
}
