import Link from 'next/link';
import { Logo } from '@/components/logo';
export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 px-6">
      <Logo /><h1 className="display text-3xl">Page not found</h1>
      <p className="text-muted">The address may be old or mistyped.</p>
      <Link href="/overview" className="font-semibold text-link underline underline-offset-4">Go to the overview</Link>
    </main>
  );
}
