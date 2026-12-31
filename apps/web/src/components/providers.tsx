'use client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { ApiError } from '@/lib/api';
import { NoticeProvider } from './notice';

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient({
    // 'always': a tap made offline fails at once and says so. It must never wait and act later by itself.
    defaultOptions: { mutations: { networkMode: 'always' }, queries: { networkMode: 'always', staleTime: 5_000, retry: (count, error) => count < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500) } },
  }));
  return <QueryClientProvider client={client}><NoticeProvider>{children}</NoticeProvider></QueryClientProvider>;
}
