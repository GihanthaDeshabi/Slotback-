'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, UserMinus } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { useNotice } from '@/components/notice';
import { useSession } from '@/components/shell';
import { Avatar, Card, LoadError, PageHead, Skeleton } from '@/components/ui/bits';
import { Button } from '@/components/ui/button';
import { Confirm } from '@/components/ui/confirm';
import { Dialog } from '@/components/ui/dialog';
import { Field, FormError, Input, Select } from '@/components/ui/field';
import { api, applyFieldErrors, messageOf } from '@/lib/api';
import { BUSINESS_TYPES, ROLE } from '@/lib/business';
import { useAction, useLiveQuery, useOptions, useStudio } from '@/lib/hooks';
import { fromInput, toInput, ZONES } from '@/lib/time';
import type { BusinessType, Member, Studio } from '@/lib/types';

const whole = (min: number, max: number) => z.number({ error: 'Enter a number.' }).int('Enter whole minutes.').min(min, `Use ${min} to ${max.toLocaleString('en')} minutes.`).max(max, `Use ${min} to ${max.toLocaleString('en')} minutes.`);
const studioSchema = z.object({ name: z.string().trim().min(2, 'Enter the business name.').max(80), type: z.enum(BUSINESS_TYPES.map((t) => t.value) as [BusinessType, ...BusinessType[]]), timezone: z.string(), currency: z.string(), city: z.string().trim().min(2, 'Enter the town or city.').max(80), offerMinutes: whole(1, 120), holdMinutes: whole(1, 60), minNoticeMinutes: whole(0, 2880), quietStartMin: z.number(), quietEndMin: z.number() });
type StudioValues = z.infer<typeof studioSchema>;

function StudioForm({ studio, owner }: { studio: Studio; owner: boolean }) {
  const { say } = useNotice();
  const client = useQueryClient();
  const { data: options } = useOptions();
  const currencies = [...new Set([studio.currency, ...(options?.currencies.map((c) => c.code) ?? [])])];
  const [problem, setProblem] = useState<string | null>(null);
  const { register, control, handleSubmit, setError, reset, formState: { errors, isDirty } } = useForm<StudioValues>({ resolver: zodResolver(studioSchema), defaultValues: studio });
  const save = useAction((v: StudioValues) => api<Studio>('/studio', { method: 'PATCH', body: v }), (s) => { reset(s); say('Settings saved.'); void client.invalidateQueries({ queryKey: ['me'] }); });
  const number = (name: 'offerMinutes' | 'holdMinutes' | 'minNoticeMinutes') => <Input type="number" inputMode="numeric" {...register(name, { valueAsNumber: true })} />;
  const clock = (name: 'quietStartMin' | 'quietEndMin') => <Controller control={control} name={name} render={({ field }) => <Field label={name === 'quietStartMin' ? 'Quiet hours start' : 'Quiet hours end'} hint={name === 'quietStartMin' ? 'No offers are sent.' : 'Set both to the same time to turn them off.'}><Input type="time" ref={field.ref} value={toInput(field.value)} onBlur={field.onBlur} onChange={(e) => field.onChange(fromInput(e.target.value))} /></Field>} />;
  return (
    <form noValidate onSubmit={handleSubmit((v) => { setProblem(null); save.mutate(v, { onError: (e) => setProblem(applyFieldErrors(e, setError, Object.keys(studioSchema.shape))) }); })}>
      <fieldset disabled={!owner} className="grid gap-4 sm:grid-cols-2">
        <Field label="Business name" error={errors.name?.message}><Input {...register('name')} /></Field><Field label="Type of business" error={errors.type?.message} hint="Changes icons and suggestions only."><Select {...register('type')}>{BUSINESS_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</Select></Field><Field label="Town or city" error={errors.city?.message}><Input {...register('city')} /></Field><Field label="Currency" error={errors.currency?.message} hint="Fixed once you have services."><Select {...register('currency')}>{currencies.map((c) => <option key={c}>{c}</option>)}</Select></Field>
        <Field className="sm:col-span-2" label="Time zone" error={errors.timezone?.message} hint="Fixed once you have bookings."><Select {...register('timezone')}>{[...new Set([studio.timezone, ...ZONES])].map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}</Select></Field>
        <Field label="Time to reply to an offer, minutes" error={errors.offerMinutes?.message} hint="Applies to new offers.">{number('offerMinutes')}</Field><Field label="Time for you to confirm, minutes" error={errors.holdMinutes?.message} hint="After this, the hold ends.">{number('holdMinutes')}</Field>
        <Field className="sm:col-span-2" label="Shortest notice for a replacement, minutes" error={errors.minNoticeMinutes?.message} hint="Later cancellations are not offered to the waitlist.">{number('minNoticeMinutes')}</Field>
        {clock('quietStartMin')}{clock('quietEndMin')}
      </fieldset>
      <p className="mt-4 text-[13px] break-words text-muted">Opening hours are the working hours of your team, under Team & services. Public waitlist page: <a className="font-semibold text-link underline underline-offset-4" href={`/join/${studio.slug}`} target="_blank" rel="noreferrer">/join/{studio.slug}</a></p>
      {problem && <div className="mt-4"><FormError>{problem}</FormError></div>}
      {owner ? <Button variant="primary" type="submit" className="mt-5" busy={save.isPending} disabled={!isDirty}>Save settings</Button> : <p className="mt-4 text-sm text-muted">Only the owner can change these.</p>}
    </form>
  );
}
const profileSchema = z.object({ name: z.string().trim().min(2, 'Enter your name.').max(80), currentPassword: z.string(), newPassword: z.string().refine((v) => !v || v.length >= 10, 'Use at least 10 characters.') }).refine((v) => !v.newPassword || v.currentPassword, { path: ['currentPassword'], message: 'Enter your current password.' });
function ProfileForm() {
  const { user } = useSession();
  const { say } = useNotice();
  const client = useQueryClient();
  const [problem, setProblem] = useState<string | null>(null);
  const { register, handleSubmit, setError, reset, formState: { errors } } = useForm<z.infer<typeof profileSchema>>({ resolver: zodResolver(profileSchema), defaultValues: { name: user.name, currentPassword: '', newPassword: '' } });
  const save = useAction((v: z.infer<typeof profileSchema>) => api('/auth/me', { method: 'PATCH', body: { name: v.name, ...(v.newPassword ? { currentPassword: v.currentPassword, newPassword: v.newPassword } : {}) } }), (_, v) => { reset({ name: v.name, currentPassword: '', newPassword: '' }); say(v.newPassword ? 'Password changed. Other devices were signed out.' : 'Profile saved.'); void client.invalidateQueries({ queryKey: ['me'] }); });
  return (
    <form noValidate className="grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit((v) => { setProblem(null); save.mutate(v, { onError: (e) => setProblem(applyFieldErrors(e, setError, ['name', 'currentPassword', 'newPassword'])) }); })}>
      <Field label="Your name" error={errors.name?.message}><Input autoComplete="name" {...register('name')} /></Field><Field label="Email"><Input value={user.email} disabled readOnly /></Field>
      <Field label="Current password" error={errors.currentPassword?.message}><Input type="password" autoComplete="current-password" {...register('currentPassword')} /></Field><Field label="New password" error={errors.newPassword?.message} hint="Leave empty to keep the current one."><Input type="password" autoComplete="new-password" {...register('newPassword')} /></Field>
      {problem && <div className="sm:col-span-2"><FormError>{problem}</FormError></div>}<div><Button variant="primary" type="submit" busy={save.isPending}>Save profile</Button></div>
    </form>
  );
}
const memberSchema = z.object({ name: z.string().trim().min(2, 'Enter a name.').max(80), email: z.email('Enter a valid email address.'), password: z.string().min(10, 'Use at least 10 characters.'), role: z.enum(['STAFF', 'OWNER']) });
function Members() {
  const { user } = useSession();
  const { say } = useNotice();
  const { data, error, refetch } = useLiveQuery<Member[]>(['members'], '/auth/members');
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Member | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const { register, handleSubmit, setError, reset, formState: { errors } } = useForm<z.infer<typeof memberSchema>>({ resolver: zodResolver(memberSchema), defaultValues: { name: '', email: '', password: '', role: 'STAFF' } });
  const add = useAction((v: z.infer<typeof memberSchema>) => api('/auth/members', { method: 'POST', body: v }), () => { setAdding(false); reset(); say('Account created.'); });
  const remove = useAction((m: Member) => api(`/auth/members/${m.id}`, { method: 'DELETE' }), () => { setRemoving(null); say('Access removed.'); });
  return (
    <>
      {error && !data ? <LoadError error={error} retry={() => void refetch()} /> : !data ? <Skeleton className="h-24" /> : <ul className="divide-y">{data.map((m) => <li key={m.id} className="flex items-center gap-3 py-3"><Avatar name={m.name} /><div className="min-w-0 flex-1"><p className="truncate font-semibold">{m.name}</p><p className="truncate text-[13px] text-muted">{ROLE[m.role]}, {m.email}</p></div>{m.userId !== user.id && <Button variant="quiet" size="icon" aria-label={`Remove access for ${m.name}`} title="Remove access" onClick={() => { remove.reset(); setRemoving(m); }}><UserMinus /></Button>}</li>)}</ul>}
      <Button className="mt-3" onClick={() => setAdding(true)}><Plus />Add account</Button>
      <Dialog open={adding} onOpenChange={setAdding} title="New account" description="Staff accounts run the calendar, waitlist and recoveries. They cannot see reports or change settings." footer={<><Button onClick={() => setAdding(false)}>Cancel</Button><Button variant="primary" type="submit" form="member-form" busy={add.isPending}>Create account</Button></>}>
        <form id="member-form" noValidate className="space-y-4" onSubmit={handleSubmit((v) => { setProblem(null); add.mutate(v, { onError: (e) => setProblem(applyFieldErrors(e, setError, ['name', 'email', 'password', 'role'])) }); })}><Field label="Name" error={errors.name?.message}><Input autoComplete="off" {...register('name')} /></Field><Field label="Email" error={errors.email?.message}><Input type="email" autoComplete="off" {...register('email')} /></Field><Field label="First password" error={errors.password?.message} hint="They can change it in their profile."><Input type="password" autoComplete="new-password" {...register('password')} /></Field><Field label="Role"><Select {...register('role')}><option value="STAFF">Staff</option><option value="OWNER">Owner</option></Select></Field>{problem && <FormError>{problem}</FormError>}</form>
      </Dialog>
      <Confirm open={!!removing} onOpenChange={() => setRemoving(null)} title={`Remove access for ${removing?.name}?`} confirm="Remove access" danger busy={remove.isPending} error={remove.error ? messageOf(remove.error) : null} onConfirm={() => removing && remove.mutate(removing)}><p>They are signed out at once and cannot sign in to this business again. What they recorded stays.</p></Confirm>
    </>
  );
}
export function SettingsScreen() {
  const { role } = useSession();
  const { data, error, refetch } = useStudio();
  const owner = role === 'OWNER';
  return (
    <div className="max-w-3xl"><PageHead title="Settings" />
      <div className="space-y-5">
        <Card className="p-6"><h2 className="mb-5 text-lg font-semibold">Business and offers</h2>{data ? <StudioForm studio={data} owner={owner} /> : error ? <LoadError error={error} retry={() => void refetch()} /> : <Skeleton className="h-60" />}</Card>
        <Card className="scroll-mt-24 p-6" id="profile"><h2 className="mb-5 text-lg font-semibold">Your profile</h2><ProfileForm /></Card>
        {owner && <Card className="p-6"><h2 className="mb-2 text-lg font-semibold">Accounts</h2><Members /></Card>}
      </div>
    </div>
  );
}
