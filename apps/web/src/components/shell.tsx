'use client';
import { useQueryClient } from '@tanstack/react-query';
import {
  BriefcaseBusiness, CalendarDays, ChartNoAxesCombined, ChevronsUpDown, Ellipsis, Inbox, LayoutDashboard, ListOrdered, LogOut, MapPin, Moon, Plus, RotateCcw, Settings2, Sun,
  UsersRound, WifiOff, type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Popover } from 'radix-ui';
import { type ReactNode, createContext, useContext, useEffect, useState } from 'react';
import { ApiError, api } from '@/lib/api';
import { useInbox, useMe, useOverview, useTheme } from '@/lib/hooks';
import { BUSINESS, ROLE } from '@/lib/business';
import { useConnection, useLiveUpdates } from '@/lib/live';
import { announceSession, onSessionChange } from '@/lib/session';
import type { Me } from '@/lib/types';
import { cn } from '@/lib/utils';
import { AppointmentDialog, type Draft } from './appointment-form';
import { DemoClock } from './demo-clock';
import { Logo } from './logo';
import { Avatar, LoadError } from './ui/bits';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';

const Session = createContext<Me | null>(null);
/** Available everywhere inside the signed-in area. */
export function useSession() {
  const me = useContext(Session);
  if (!me) throw new Error('useSession needs the app shell');
  return me;
}
const Booking = createContext<(draft?: Draft) => void>(() => {});
export const useNewAppointment = () => useContext(Booking);

interface Item { href: string; label: string; icon: LucideIcon; owner?: boolean }
const WORK: Item[] = [
  { href: '/overview', label: 'Overview', icon: LayoutDashboard }, { href: '/calendar', label: 'Calendar', icon: CalendarDays }, { href: '/waitlist', label: 'Waitlist', icon: ListOrdered },
  { href: '/recoveries', label: 'Recoveries', icon: RotateCcw }, { href: '/customers', label: 'Customers', icon: UsersRound },
];
const MANAGE: Item[] = [
  { href: '/reports', label: 'Reports', icon: ChartNoAxesCombined, owner: true }, { href: '/team', label: 'Team & services', icon: BriefcaseBusiness }, { href: '/settings', label: 'Settings', icon: Settings2 },
];

function Navigation({ me, collapse, onNavigate }: { me: Me; collapse?: boolean; onNavigate?: () => void }) {
  const path = usePathname();
  const { data } = useOverview();
  const waiting = data?.metrics.waitlist.value;
  const live = data?.live.some((r) => r.status === 'HELD' || r.status === 'OFFERING' || r.status === 'EXHAUSTED');
  const link = ({ href, label, icon: Icon }: Item) => {
    const active = path === href || path.startsWith(`${href}/`);
    return (
      <li key={href}>
        <Link
          href={href} onClick={onNavigate} aria-current={active ? 'page' : undefined} title={collapse ? label : undefined}
          className={cn('relative flex h-11 items-center gap-3.5 rounded-control px-[15px] text-[15px] transition-colors', active ? 'bg-rail-active font-semibold text-lime' : 'text-rail-ink hover:bg-rail-active/50', collapse && 'md:max-xl:justify-center md:max-xl:px-0')}
        >
          <Icon aria-hidden className="size-[18px] shrink-0" strokeWidth={1.8} />
          <span className={cn(collapse && 'md:max-xl:sr-only')}>{label}</span>
          {href === '/waitlist' && !!waiting && <span className={cn('tnum ml-auto rounded-md bg-rail-active px-2 py-0.5 text-xs font-semibold text-white', collapse && 'md:max-xl:absolute md:max-xl:top-0.5 md:max-xl:right-0 md:max-xl:px-1.5')}><span className="sr-only">, </span>{waiting}<span className="sr-only"> waiting</span></span>}
          {href === '/recoveries' && live && <span className={cn('mr-2 ml-auto size-2 rounded-full bg-coral', collapse && 'md:max-xl:absolute md:max-xl:top-2 md:max-xl:right-2 md:max-xl:mr-0')}><span className="sr-only">, needs attention</span></span>}
        </Link>
      </li>
    );
  };
  const heading = cn('eyebrow px-[15px] text-rail-muted', collapse && 'md:max-xl:sr-only');
  return (
    <nav aria-label="Main" className="on-dark">
      <h2 className={heading}>Workspace</h2><ul className="mt-3.5 space-y-[5px]">{WORK.map(link)}</ul>
      <h2 className={cn(heading, 'mt-10')}>Manage</h2><ul className="mt-3.5 space-y-[5px]">{MANAGE.filter((i) => !i.owner || me.role === 'OWNER').map(link)}</ul>
    </nav>
  );
}

function Account({ me, collapse }: { me: Me; collapse?: boolean }) {
  const client = useQueryClient();
  const router = useRouter();
  const signOut = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    client.clear();
    announceSession();
    router.replace('/login');
  };
  return (
    <Popover.Root>
      <Popover.Trigger className="on-dark flex w-full items-center gap-3 rounded-control p-1.5 text-left text-white hover:bg-rail-active/50">
        <Avatar name={me.user.name} tone="peach" className="size-[38px]" />
        <span className={cn('min-w-0 flex-1', collapse && 'md:max-xl:sr-only')}><span className="block truncate text-[14px] font-semibold">{me.user.name}</span><span className="block text-xs text-rail-muted">{ROLE[me.role]}</span><span className="sr-only">, account menu</span></span>
        <ChevronsUpDown aria-hidden className={cn('mr-1 size-4 text-rail-ink', collapse && 'md:max-xl:hidden')} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content side="top" align="start" sideOffset={8} className="anim-pop z-[60] w-52 rounded-xl border bg-surface p-1.5 shadow-overlay">
          <p className="truncate px-3 py-2 text-xs text-muted">{me.user.email}</p>
          <Popover.Close asChild><Link href="/settings#profile" className="flex h-10 items-center gap-2.5 rounded-lg px-3 text-sm font-medium hover:bg-sunken"><Settings2 aria-hidden className="size-4" />Your profile</Link></Popover.Close>
          <button type="button" onClick={signOut} className="flex h-10 w-full items-center gap-2.5 rounded-lg px-3 text-sm font-medium hover:bg-sunken"><LogOut aria-hidden className="size-4" />Sign out</button>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function ConnectionBar() {
  if (useConnection() !== 'reconnecting') return null;
  return <div role="status" className="flex items-center justify-center gap-2 bg-clay-badge px-4 py-2 text-sm font-medium text-clay"><WifiOff aria-hidden className="size-4" />Reconnecting. What you see may be a few seconds old.</div>;
}

export function Shell({ children }: { children: ReactNode }) {
  const { data: me, error, refetch } = useMe();
  const router = useRouter();
  const signedOut = error instanceof ApiError && error.status === 401;
  useEffect(() => { if (signedOut) router.replace('/login'); }, [signedOut, router]);
  useLiveUpdates(!!me);
  // Another tab signed in or out: start clean instead of mixing two businesses on one screen.
  useEffect(() => onSessionChange(() => window.location.replace('/overview')), []);
  if (error && !signedOut && !me) return <main className="grid min-h-dvh place-items-center"><LoadError error={error} retry={() => void refetch()} /></main>;
  if (!me) return <main className="grid min-h-dvh place-items-center" aria-busy="true"><p className="text-muted">Loading SlotBack…</p></main>;
  return <Session.Provider value={me}><Frame me={me}>{children}</Frame></Session.Provider>;
}

function Frame({ me, children }: { me: Me; children: ReactNode }) {
  const path = usePathname();
  const { theme, toggle } = useTheme();
  const { data: inbox } = useInbox(me.studio.isDemo);
  const [more, setMore] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const tabs = WORK.slice(0, 4);
  const Kind = BUSINESS[me.studio.type].icon;
  return (
    <Booking.Provider value={(d = {}) => setDraft(d)}>
      <a href="#content" className="sr-only z-[80] rounded-lg bg-surface px-4 py-3 font-semibold focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
      <aside className="on-dark fixed inset-y-0 left-0 z-30 hidden w-[76px] flex-col overflow-y-auto bg-rail px-3 pt-[30px] pb-3.5 md:flex xl:w-[228px] xl:px-4">
        <Link href="/overview" aria-label="SlotBack overview" className="mx-auto xl:mx-0 xl:ml-[13px]"><span className="xl:hidden"><Logo onDark compact /></span><span className="max-xl:hidden"><Logo onDark /></span></Link>
        <div className="mt-[46px]"><Navigation me={me} collapse /></div>
        <div className="mt-auto pt-6">
          {me.studio.isDemo && <DemoClock />}
          <div className="mt-6 border-t border-rail-line pt-3.5"><Account me={me} collapse /></div>
        </div>
      </aside>

      <div className="flex min-h-dvh flex-col md:pl-[76px] xl:pl-[228px]">
        <header className="sticky top-0 z-20 border-b bg-surface">
          <div className="flex h-16 items-center gap-2 px-4 md:h-[74px] md:gap-3 md:px-6 xl:px-[38px]">
            <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-control bg-tint"><Kind className="size-[18px]" strokeWidth={1.8} /></span>
            <span className="min-w-0 truncate font-semibold md:text-base">{me.studio.name}</span>
            <span className="ml-3 hidden items-center gap-2 border-l py-0.5 pl-5 text-sm text-muted sm:flex"><MapPin aria-hidden className="size-4" />{me.studio.city}</span>
            <div className="ml-auto flex items-center gap-1 md:gap-3">
              {me.studio.isDemo && (
                <Link href="/inbox" className="flex h-11 items-center gap-2.5 rounded-control px-2.5 text-sm font-semibold hover:bg-sunken">
                  <Inbox aria-hidden className="size-[18px]" strokeWidth={1.8} /><span className="max-lg:sr-only">Practice inbox</span>
                  {!!inbox?.actionable && <span className="tnum rounded-md bg-clay-badge px-2 py-0.5 text-xs font-bold text-clay">{inbox.actionable}<span className="sr-only"> waiting for an answer</span></span>}
                </Link>
              )}
              <button type="button" onClick={toggle} aria-label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'} className="grid size-11 place-items-center rounded-control hover:bg-sunken md:border-l md:border-transparent">{theme === 'dark' ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}</button>
              <Button variant="primary" className="max-md:size-11 max-md:p-0" onClick={() => setDraft({})}><Plus /><span className="max-md:sr-only">New appointment</span></Button>
            </div>
          </div>
        </header>
        <ConnectionBar />
        <main id="content" tabIndex={-1} className="min-w-0 flex-1 px-4 pt-6 pb-28 outline-none md:px-6 md:pb-10 xl:px-[38px] xl:pt-[34px] xl:pb-7">{children}</main>
      </div>

      <nav aria-label="Main, small screens" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        {tabs.map(({ href, label, icon: Icon }) => {
          const active = path.startsWith(href);
          return <Link key={href} href={href} aria-current={active ? 'page' : undefined} className={cn('flex h-16 min-w-0 flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted', active && 'font-bold text-link')}><Icon aria-hidden className="size-5" />{label}</Link>;
        })}
        <button type="button" onClick={() => setMore(true)} className="flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted"><Ellipsis aria-hidden className="size-5" />More</button>
      </nav>
      <Dialog open={more} onOpenChange={setMore} title="More" side>
        <div className="-mx-2 rounded-2xl bg-rail px-3 py-5"><Navigation me={me} onNavigate={() => setMore(false)} />{me.studio.isDemo && <div className="mt-6"><DemoClock wide /></div>}<div className="mt-5 border-t border-rail-line pt-3"><Account me={me} /></div></div>
      </Dialog>
      {draft && <AppointmentDialog draft={draft} onClose={() => setDraft(null)} />}
    </Booking.Provider>
  );
}
