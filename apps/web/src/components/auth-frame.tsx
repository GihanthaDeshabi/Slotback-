import type { ReactNode } from 'react';
import { Contours, Logo } from './logo';

export function AuthFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <aside className="on-dark relative overflow-hidden bg-rail px-6 py-6 text-white lg:flex lg:flex-col lg:justify-between lg:p-12"><Contours className="top-0 right-0 h-full w-1/2 lg:h-80" /><div className="relative"><Logo onDark /></div><p className="display relative max-w-md text-[44px] leading-[1.1] max-lg:hidden">When a visit falls through, give the time to the next right person.</p></aside>
      <main className="mx-auto flex w-full max-w-[430px] flex-col justify-center px-6 py-10"><h1 className="display mb-6 text-[36px] leading-tight">{title}</h1>{children}</main>
    </div>
  );
}
