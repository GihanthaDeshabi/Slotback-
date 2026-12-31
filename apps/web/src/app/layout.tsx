import '@fontsource-variable/dm-sans/index.css';
import '@fontsource-variable/fraunces/index.css';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Providers } from '@/components/providers';

export const metadata: Metadata = {
  title: { default: 'SlotBack', template: '%s · SlotBack' },
  description: 'Fill cancelled appointments from your waitlist.',
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };
// The API address is read when a page is served, so one build works on any port.
export const dynamic = 'force-dynamic';

const themeScript = `try{var t=localStorage.getItem('sb-theme');if(t!=='dark'&&t!=='light')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="light" data-api={process.env.API_PUBLIC_URL ?? 'http://localhost:4000'} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body><Providers>{children}</Providers></body>
    </html>
  );
}
