'use client';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useSyncExternalStore } from 'react';
import { io } from 'socket.io-client';
import { apiOrigin } from './api';

type State = 'connecting' | 'live' | 'reconnecting';
let state: State = 'connecting';
const listeners = new Set<() => void>();
const set = (next: State) => { if (next !== state) { state = next; listeners.forEach((l) => l()); } };
export const useConnection = () => useSyncExternalStore((notify) => { listeners.add(notify); return () => listeners.delete(notify); }, () => state, () => 'connecting' as State);

/** Events carry no data. Each one, and every reconnect, refetches from the API. */
export function useLiveUpdates(enabled: boolean) {
  const client = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    const refresh = () => client.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
    const socket = io(apiOrigin(), { withCredentials: true, transports: ['websocket', 'polling'], reconnectionDelayMax: 5000 });
    let lost = false;
    socket.on('ready', () => { set('live'); if (lost) void refresh(); lost = false; });
    socket.on('changed', () => void refresh());
    socket.on('disconnect', (reason) => {
      lost = true;
      set('reconnecting');
      // The server ended this session: ask who is signed in, which leads to the sign-in page.
      if (reason === 'io server disconnect') void client.invalidateQueries({ queryKey: ['me'] });
    });
    socket.on('connect_error', () => { lost = true; set('reconnecting'); });
    return () => { socket.close(); set('connecting'); };
  }, [client, enabled]);
}
