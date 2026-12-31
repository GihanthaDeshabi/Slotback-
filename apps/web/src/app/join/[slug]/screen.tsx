'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm, useWatch, type UseFormReturn } from 'react-hook-form';
import { z } from 'zod';
import { CustomerFrame } from '@/components/customer-frame';
import { checkWindow, PREFERENCE_FIELDS, PreferenceFields, preferenceShape, type Preferences } from '@/components/preferences';
import { LoadError, Skeleton } from '@/components/ui/bits';
import { Button } from '@/components/ui/button';
import { Check, Field, FormError, Input } from '@/components/ui/field';
import { ApiError, api, applyFieldErrors } from '@/lib/api';
import { shiftDate } from '@/lib/time';
import type { PublicStudio } from '@/lib/types';

const schema = z.object({ ...preferenceShape, name: z.string().trim().min(2, 'Enter your name.').max(80), phone: z.string().trim(), email: z.string().trim(), consent: z.boolean() }).superRefine((v, c) => {
  checkWindow(v, c);
  if (v.contact === 'EMAIL' ? !z.email().safeParse(v.email).success : !/^\+?[0-9 ()-]{7,20}$/.test(v.phone)) c.addIssue({ code: 'custom', path: [v.contact === 'EMAIL' ? 'email' : 'phone'], message: v.contact === 'EMAIL' ? 'Enter a valid email address.' : 'Enter a valid phone number.' });
  if (!v.consent) c.addIssue({ code: 'custom', path: ['consent'], message: 'Please agree so we can send you offers.' });
});
type Values = z.infer<typeof schema>;

function JoinForm({ slug, studio, onDone }: { slug: string; studio: PublicStudio; onDone: () => void }) {
  const [problem, setProblem] = useState<string | null>(null);
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { name: '', phone: '', email: '', serviceId: '', staffId: '', dateFrom: studio.today, dateTo: shiftDate(studio.today, 7), timeFromMin: 540, timeToMin: 1080, minNoticeMinutes: 60, contact: 'SMS', consent: false } });
  const { register, control, handleSubmit, setError, formState: { errors } } = form;
  const byEmail = useWatch({ control, name: 'contact' }) === 'EMAIL';
  const join = useMutation({
    mutationFn: ({ staffId, phone, email, ...v }: Values) => api(`/public/studios/${encodeURIComponent(slug)}/waitlist`, { method: 'POST', body: { ...v, staffId: staffId || null, ...(v.contact === 'EMAIL' ? { email } : { phone }) } }),
    onSuccess: onDone, onError: (e) => setProblem(applyFieldErrors(e, setError, [...PREFERENCE_FIELDS, 'name', 'phone', 'email', 'consent'])),
  });
  return (
    <form noValidate className="mt-6 space-y-4" onSubmit={handleSubmit((v) => { setProblem(null); join.mutate(v); })}>
      <Field label="Your name" error={errors.name?.message}><Input autoComplete="name" {...register('name')} /></Field><PreferenceFields form={form as unknown as UseFormReturn<Preferences>} services={studio.services} staff={studio.staff} today={studio.today} />
      {byEmail ? <Field label="Email" error={errors.email?.message}><Input type="email" autoComplete="email" {...register('email')} /></Field> : <Field label="Mobile number" error={errors.phone?.message}><Input type="tel" autoComplete="tel" {...register('phone')} /></Field>}
      <Check label={`${studio.name} may contact me when a matching time opens up. I can leave the waitlist from any offer.`} error={errors.consent?.message} {...register('consent')} />{problem && <FormError>{problem}</FormError>}<Button type="submit" variant="primary" size="lg" className="w-full" busy={join.isPending}>Join the waitlist</Button>
    </form>
  );
}
export function JoinScreen({ slug }: { slug: string }) {
  const [done, setDone] = useState(false);
  const { data, error, refetch } = useQuery({ queryKey: ['public-studio', slug], queryFn: () => api<PublicStudio>(`/public/studios/${encodeURIComponent(slug)}`), staleTime: Infinity });
  if (error instanceof ApiError && error.status === 404) return <CustomerFrame><h1 className="display text-[34px]">Page not found</h1><p className="mt-2 text-muted">Check the link with the business that gave it to you.</p></CustomerFrame>;
  if (!data) return <CustomerFrame>{error ? <LoadError error={error} retry={() => void refetch()} /> : <Skeleton className="h-96" />}</CustomerFrame>;
  return (
    <CustomerFrame studio={data}>
      {done ? <div role="status"><h1 className="display text-[36px] leading-tight">You’re on the list</h1><p className="mt-3 text-[15px] text-muted">When a time that suits you opens up, {data.name} will send you an offer. You then have a short time to accept it.</p></div> : (
        <><h1 className="display text-[36px] leading-tight">Get an earlier time</h1><p className="mt-1 text-[15px] text-muted">Tell us what suits you. We ask people in the order they joined.</p><JoinForm slug={slug} studio={data} onDone={() => setDone(true)} /></>
      )}
    </CustomerFrame>
  );
}
