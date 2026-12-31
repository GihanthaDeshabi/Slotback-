'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useSyncExternalStore } from 'react';
import { api, setCsrfToken } from './api';
import { useConnection } from './live';
import type { ClockState, Inbox, Me, Overview, Service, StaffMember, Studio } from './types';

/** Live updates arrive by socket. Polling covers a lost connection, slowly when it is healthy. */
export function useLiveQuery<T>(key: readonly unknown[], path: string, enabled = true) {
  const connected = useConnection() === 'live';
  return useQuery({ queryKey: key, queryFn: ({ signal }) => api<T>(path, { signal }), enabled, refetchInterval: connected ? 60_000 : 8_000, placeholderData: (previous) => previous });
}
export const useMe = () => useQuery({
  queryKey: ['me'], retry: false, staleTime: 5 * 60_000,
  queryFn: async ({ signal }) => { const me = await api<Me>('/auth/me', { signal }); setCsrfToken(me.csrfToken); return me; },
});
export const useOverview = (date?: string) => useLiveQuery<Overview>(['overview', date ?? 'today'], `/overview${date ? `?date=${date}` : ''}`);
/** Business types and currencies the server accepts. */
export const useOptions = () => useQuery({ queryKey: ['options'], queryFn: () => api<{ currencies: { code: string; digits: number }[] }>('/health/options'), staleTime: Infinity });
export const useStaff = () => useLiveQuery<StaffMember[]>(['staff'], '/staff');
export const useServices = () => useLiveQuery<Service[]>(['services'], '/services');
export const useStudio = () => useLiveQuery<Studio>(['studio'], '/studio');
export const useInbox = (enabled: boolean) => useLiveQuery<Inbox>(['inbox'], '/demo/inbox', enabled);
export const useClock = (enabled: boolean) => useLiveQuery<ClockState>(['clock'], '/demo/clock', enabled);

/** A change that refreshes every screen when it finishes, whether it worked or not. */
export function useAction<TInput = void, TResult = unknown>(run: (input: TInput) => Promise<TResult>, onSuccess?: (result: TResult, input: TInput) => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: run, onSuccess,
    onSettled: () => client.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'me' }),
  });
}

const subscribeSecond = (notify: () => void) => { const id = setInterval(notify, 1000); return () => clearInterval(id); };
const second = () => Math.floor(Date.now() / 1000) * 1000;
/** Business time between refetches. A paused demo clock stands still. For display only. */
export function useBusinessNow(now: string | undefined, running: boolean, receivedAt: number): number {
  const tick = useSyncExternalStore(subscribeSecond, second, () => 0);
  if (!now) return 0;
  return Date.parse(now) + (running ? Math.max(0, tick - receivedAt) : 0);
}

const subscribeMedia = (text: string) => (notify: () => void) => { const media = matchMedia(text); media.addEventListener('change', notify); return () => media.removeEventListener('change', notify); };
export function useMedia(text: string) {
  return useSyncExternalStore(useCallback((notify: () => void) => subscribeMedia(text)(notify), [text]), () => matchMedia(text).matches, () => false);
}

const themeListeners = new Set<() => void>();
const theme = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
export function useTheme() {
  const current = useSyncExternalStore((notify) => { themeListeners.add(notify); return () => themeListeners.delete(notify); }, theme, () => 'light' as const);
  const toggle = () => {
    const next = theme() === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('sb-theme', next); } catch { /* private mode: applies to this visit only */ }
    themeListeners.forEach((notify) => notify());
  };
  return { theme: current, toggle };
}
