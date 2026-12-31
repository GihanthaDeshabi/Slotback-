'use client';
import { Controller, type FieldErrors, useWatch, type UseFormReturn } from 'react-hook-form';
import { z } from 'zod';
import { fromInput, toInput } from '@/lib/time';
import { Field, Input, Select } from './ui/field';

export const preferenceShape = {
  serviceId: z.string().min(1, 'Choose a service.'), staffId: z.string(), dateFrom: z.string().min(1, 'Choose a date.'), dateTo: z.string().min(1, 'Choose a date.'),
  timeFromMin: z.number(), timeToMin: z.number(), minNoticeMinutes: z.number(), contact: z.enum(['SMS', 'WHATSAPP', 'EMAIL']),
};
export type Preferences = z.infer<z.ZodObject<typeof preferenceShape>>;
export const PREFERENCE_FIELDS = Object.keys(preferenceShape);
export function checkWindow(v: Pick<Preferences, 'dateFrom' | 'dateTo' | 'timeFromMin' | 'timeToMin'>, context: z.RefinementCtx) {
  if (v.dateFrom && v.dateTo && v.dateTo < v.dateFrom) context.addIssue({ code: 'custom', path: ['dateTo'], message: 'The last date must not be before the first.' });
  if (v.timeToMin <= v.timeFromMin) context.addIssue({ code: 'custom', path: ['timeToMin'], message: 'Choose a later end time.' });
}
export const NOTICE = [[0, 'No notice needed'], [30, '30 minutes'], [60, '1 hour'], [120, '2 hours'], [240, '4 hours'], [1440, '1 day']] as const;

/** Shared by the staff form and the public form, so both collect the same few facts. */
export function PreferenceFields({ form, services, staff, today }: { form: UseFormReturn<Preferences>; services: { id: string; name: string; durationMin: number }[]; staff: { id: string; name: string; serviceIds: string[] }[]; today: string }) {
  const { register, control, formState } = form;
  const errors: FieldErrors<Preferences> = formState.errors;
  const [serviceId, current] = useWatch({ control, name: ['serviceId', 'minNoticeMinutes'] });
  return (
    <div className="grid grid-cols-2 gap-4">
      <Field className="max-sm:col-span-2" label="Service" error={errors.serviceId?.message}><Select {...register('serviceId')}><option value="">Choose a service</option>{services.map((s) => <option key={s.id} value={s.id}>{s.name}, {s.durationMin} min</option>)}</Select></Field>
      <Field className="max-sm:col-span-2" label="With" error={errors.staffId?.message}><Select {...register('staffId')}><option value="">Anyone</option>{staff.filter((s) => !serviceId || s.serviceIds.includes(serviceId)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
      <Field label="First date" error={errors.dateFrom?.message}><Input type="date" min={today} {...register('dateFrom')} /></Field>
      <Field label="Last date" error={errors.dateTo?.message}><Input type="date" min={today} {...register('dateTo')} /></Field>
      <Controller control={control} name="timeFromMin" render={({ field }) => <Field label="Earliest start" error={errors.timeFromMin?.message}><Input type="time" step={900} ref={field.ref} value={toInput(field.value)} onBlur={field.onBlur} onChange={(e) => field.onChange(fromInput(e.target.value))} /></Field>} />
      <Controller control={control} name="timeToMin" render={({ field }) => <Field label="Finished by" error={errors.timeToMin?.message}><Input type="time" step={900} ref={field.ref} value={toInput(field.value)} onBlur={field.onBlur} onChange={(e) => field.onChange(fromInput(e.target.value, true))} /></Field>} />
      <Field className="max-sm:col-span-2" label="Shortest notice" error={errors.minNoticeMinutes?.message}><Select {...register('minNoticeMinutes', { valueAsNumber: true })}>{NOTICE.map(([v, l]) => <option key={v} value={v}>{l}</option>)}{!NOTICE.some(([v]) => v === current) && <option value={current}>{current} minutes</option>}</Select></Field>
      <Field className="max-sm:col-span-2" label="Contact by" error={errors.contact?.message}><Select {...register('contact')}><option value="SMS">SMS</option><option value="WHATSAPP">WhatsApp</option><option value="EMAIL">Email</option></Select></Field>
    </div>
  );
}
