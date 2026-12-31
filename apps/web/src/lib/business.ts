import { Activity, BookOpen, CalendarHeart, Car, Scissors, Stethoscope, type LucideIcon } from 'lucide-react';
import type { BusinessType } from './types';

interface Words {
  label: string; icon: LucideIcon;
  /** Editable starting points for an empty service list. Nothing is saved until the owner saves it. */
  ideas: { name: string; minutes: number; buffer?: number }[];
}
/** Wording and icons only. Every business follows the same booking rules. */
export const BUSINESS: Record<BusinessType, Words> = {
  SALON: { label: 'Salon or barber', icon: Scissors, ideas: [{ name: 'Haircut', minutes: 45 }, { name: 'Colour', minutes: 90 }] },
  PHYSIOTHERAPY: { label: 'Physiotherapy (scheduling only)', icon: Activity, ideas: [{ name: 'First appointment', minutes: 60, buffer: 15 }, { name: 'Follow-up', minutes: 30, buffer: 10 }] },
  TUTORING: { label: 'Private lessons', icon: BookOpen, ideas: [{ name: 'Lesson', minutes: 45 }, { name: 'Exam practice', minutes: 90 }] },
  VEHICLE_SERVICE: { label: 'Vehicle service', icon: Car, ideas: [{ name: 'Inspection', minutes: 60 }, { name: 'Oil change', minutes: 45 }] },
  DENTAL: { label: 'Dental (scheduling only)', icon: Stethoscope, ideas: [{ name: 'Appointment', minutes: 30, buffer: 10 }] },
  OTHER: { label: 'Other appointments', icon: CalendarHeart, ideas: [{ name: 'Appointment', minutes: 60 }] },
};
export const BUSINESS_TYPES = Object.entries(BUSINESS).map(([value, { label }]) => ({ value: value as BusinessType, label }));
export const ROLE = { OWNER: 'Owner', STAFF: 'Staff' } as const;
