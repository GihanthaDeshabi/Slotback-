'use client';
import { useSyncExternalStore } from 'react';

const subscribe = (notify: () => void) => { window.addEventListener('hashchange', notify); return () => window.removeEventListener('hashchange', notify); };
/** Links carry their token after "#", which browsers never send to a server or in a referrer. null = not known yet. */
export const useHashToken = () => useSyncExternalStore(subscribe, () => window.location.hash.slice(1), () => null);
