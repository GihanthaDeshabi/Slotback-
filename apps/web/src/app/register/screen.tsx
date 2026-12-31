'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { AuthFrame } from '@/components/auth-frame';
import { Button } from '@/components/ui/button';
import { Field, FormError, Input, Select } from '@/components/ui/field';
import { api, applyFieldErrors } from '@/lib/api';
import { BUSINESS_TYPES } from '@/lib/business';
import { useOptions } from '@/lib/hooks';
import { announceSession } from '@/lib/session';
import { ZONES } from '@/lib/time';

const schema = z.object({ studioName: z.string().trim().min(2, 'Enter the business name.').max(80), type: z.string().min(1, 'Choose a type of business.'), city: z.string().trim().min(2, 'Enter the town or city.').max(80), timezone: z.string(), currency: z.string(), name: z.string().trim().min(2, 'Enter your name.').max(80), email: z.email('Enter a valid email address.'), password: z.string().min(10, 'Use at least 10 characters.') });
type Values = z.infer<typeof schema>;
export function RegisterScreen() {
  const router = useRouter();
  const client = useQueryClient();
  const { data: options } = useOptions();
  const [problem, setProblem] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState: { errors } } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { studioName: '', type: '', city: '', timezone: 'Asia/Colombo', currency: 'LKR', name: '', email: '', password: '' } });
  const save = useMutation({ mutationFn: (v: Values) => api('/auth/register', { method: 'POST', body: v }), onSuccess: () => { client.clear(); announceSession(); router.replace('/team'); }, onError: (e) => setProblem(applyFieldErrors(e, setError, Object.keys(schema.shape))) });
  return (
    <AuthFrame title="Register your business">
      <form noValidate className="grid grid-cols-2 gap-4" onSubmit={handleSubmit((v) => { setProblem(null); save.mutate(v); })}>
        <Field className="col-span-2" label="Business name" error={errors.studioName?.message}><Input {...register('studioName')} /></Field><Field className="col-span-2" label="Type of business" error={errors.type?.message}><Select {...register('type')}><option value="">Choose a type</option>{BUSINESS_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</Select></Field><Field label="Town or city" error={errors.city?.message}><Input {...register('city')} /></Field><Field label="Currency" error={errors.currency?.message}><Select {...register('currency')}>{(options?.currencies ?? [{ code: 'LKR' }]).map((c) => <option key={c.code}>{c.code}</option>)}</Select></Field>
        <Field className="col-span-2" label="Time zone" error={errors.timezone?.message} hint="Fixed once you have bookings."><Select {...register('timezone')}>{ZONES.map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}</Select></Field>
        <Field className="col-span-2" label="Your name" error={errors.name?.message}><Input autoComplete="name" {...register('name')} /></Field><Field className="col-span-2" label="Email" error={errors.email?.message}><Input type="email" autoComplete="email" {...register('email')} /></Field><Field className="col-span-2" label="Password" error={errors.password?.message} hint="At least 10 characters."><Input type="password" autoComplete="new-password" {...register('password')} /></Field>
        {problem && <div className="col-span-2"><FormError>{problem}</FormError></div>}<Button type="submit" variant="primary" size="lg" className="col-span-2" busy={save.isPending || save.isSuccess}>Create business</Button>
      </form>
      <p className="mt-6 text-sm text-muted">Already registered? <Link href="/login" className="font-semibold text-link underline underline-offset-4">Sign in</Link></p>
    </AuthFrame>
  );
}
