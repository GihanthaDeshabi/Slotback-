'use client';
import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { cn } from '@/lib/utils';

interface Notice { id: number; text: string; tone: 'good' | 'bad' }
const Context = createContext<{ say: (text: string) => void; warn: (text: string) => void }>({ say: () => {}, warn: () => {} });
export const useNotice = () => useContext(Context);

/** Confirms the result of an action and announces it to screen readers. */
export function NoticeProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<Notice | null>(null);
  const show = useCallback((text: string, tone: Notice['tone']) => setNotice((old) => ({ id: (old?.id ?? 0) + 1, text, tone })), []);
  const value = useMemo(() => ({ say: (t: string) => show(t, 'good'), warn: (t: string) => show(t, 'bad') }), [show]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), notice.tone === 'bad' ? 9000 : 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  const Icon = notice?.tone === 'bad' ? CircleAlert : CircleCheck;
  return (
    <Context.Provider value={value}>
      {children}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-[70] flex justify-center px-4 lg:bottom-6">
        {notice && (
          <div key={notice.id} className="anim-pop pointer-events-auto flex max-w-md items-start gap-3 rounded-xl border bg-surface py-3 pr-2 pl-4 text-sm font-medium shadow-overlay">
            <Icon aria-hidden className={cn('mt-0.5 size-4.5 shrink-0', notice.tone === 'bad' ? 'text-danger' : 'text-good')} />
            <span className="min-w-0 break-words">{notice.text}</span>
            <button type="button" aria-label="Dismiss" onClick={() => setNotice(null)} className="-my-1 grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-sunken"><X className="size-4" /></button>
          </div>
        )}
      </div>
    </Context.Provider>
  );
}
