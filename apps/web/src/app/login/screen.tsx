'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { AuthFrame } from '@/components/auth-frame';
import { Button } from '@/components/ui/button';
import { Field, FormError, Input } from '@/components/ui/field';
import { api, messageOf } from '@/lib/api';
import { announceSession } from '@/lib/session';

const schema = z.object({ email: z.email('Enter a valid email address.'), password: z.string().min(1, 'Enter your password.') });
export function LoginScreen() {
  const router = useRouter();
  const client = useQueryClient();
  const health = useQuery({ queryKey: ['health'], queryFn: () => api<{ demoMode: boolean }>('/health'), retry: 1 });
  const practice = useQuery({ queryKey: ['practice'], queryFn: () => api<{ name: string; owner: string | null; staff: string | null }[]>('/health/practice'), enabled: !!health.data?.demoMode });
  const { register, handleSubmit, setValue, setFocus, formState: { errors } } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } });
  const login = useMutation({ mutationFn: (v: z.infer<typeof schema>) => api('/auth/login', { method: 'POST', body: v }), onSuccess: () => { client.clear(); announceSession(); router.replace('/overview'); } });
  const use = (email: string) => { setValue('email', email, { shouldValidate: true }); setFocus('password'); };
  return (
    <AuthFrame title="Sign in">
      <form noValidate className="space-y-4" onSubmit={handleSubmit((v) => login.mutate(v))}>
        <Field label="Email" error={errors.email?.message}><Input type="email" autoComplete="username" {...register('email')} /></Field><Field label="Password" error={errors.password?.message}><Input type="password" autoComplete="current-password" {...register('password')} /></Field>
        {login.error && <FormError>{messageOf(login.error)}</FormError>}
        <Button type="submit" variant="primary" size="lg" className="w-full" busy={login.isPending || login.isSuccess}>Sign in</Button>
      </form>
      {!!practice.data?.length && <section aria-label="Practice accounts" className="mt-6 rounded-xl border bg-surface p-4 text-sm"><h2 className="font-semibold">Practice workspaces</h2><p className="mt-1 text-muted">Fictional businesses. Choose an account, then enter your practice password.</p><ul className="mt-3 divide-y">{practice.data.map((p) => <li key={p.name} className="flex flex-wrap items-center gap-2 py-2"><span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>{p.owner && <Button size="sm" onClick={() => use(p.owner!)}>Owner<span className="sr-only"> of {p.name}</span></Button>}{p.staff && <Button size="sm" onClick={() => use(p.staff!)}>Staff<span className="sr-only"> of {p.name}</span></Button>}</li>)}</ul></section>}
      {health.error && <p role="alert" className="mt-5 text-sm font-medium text-danger">{messageOf(health.error)}</p>}
      <p className="mt-6 text-sm text-muted">New here? <Link href="/register" className="font-semibold text-link underline underline-offset-4">Register your business</Link></p>
    </AuthFrame>
  );
}
