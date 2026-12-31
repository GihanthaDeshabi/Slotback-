/** The API's response shapes. Instants are ISO strings, prices are integer minor units. */
export type Role = 'OWNER' | 'STAFF';
export type BusinessType = 'SALON' | 'PHYSIOTHERAPY' | 'TUTORING' | 'VEHICLE_SERVICE' | 'DENTAL' | 'OTHER';
export interface Me {
  user: { id: string; name: string; email: string }; role: Role; csrfToken: string;
  studio: { id: string; slug: string; name: string; type: BusinessType; city: string; timezone: string; currency: string; isDemo: boolean };
}
export type Tone = 'sage' | 'lilac' | 'peach' | 'blue';
export interface Hours { weekday: number; startMin: number; endMin: number }
export type AppointmentStatus = 'BOOKED' | 'COMPLETED' | 'NO_SHOW' | 'CANCELLED';
export interface Appointment {
  id: string; staffId: string; staffName: string; serviceId: string; serviceName: string; color: Tone; customerId: string; customerName: string; customerPhone: string | null;
  startsAt: string; endsAt: string; durationMin: number; bufferMin: number; priceMinor: number; status: AppointmentStatus; source: 'STAFF' | 'RECOVERY'; openingId: string | null;
  paidMinor: number | null; notes: string | null; version: number;
}
export interface AppointmentDetail extends Appointment { recoveryId: string | null; history: { id: string; title: string; detail: string | null; actorName: string; at: string }[] }
export type OpeningStatus = 'WAITING' | 'OFFERING' | 'HELD' | 'FILLED' | 'EXHAUSTED' | 'CLOSED';
export interface CalendarOpening { id: string; staffId: string; serviceName: string; durationMin: number; bufferMin: number; startsAt: string; endsAt: string; status: OpeningStatus }
export interface CalendarBlock { id: string; staffId: string; startsAt: string; endsAt: string; label: string }
export interface CalendarStaff { id: string; name: string; color: Tone; hours: Hours[] }
export interface CalendarData { now: string; staff: CalendarStaff[]; appointments: Appointment[]; openings: CalendarOpening[]; blocks: CalendarBlock[] }
export interface RecoverySummary {
  id: string; status: OpeningStatus; closeReason: string | null; serviceName: string; staffId: string; staffName: string; startsAt: string; endsAt: string; durationMin: number;
  priceMinor: number; createdAt: string; customerName: string | null; windowStart: string | null; deadline: string | null; resumeAt: string | null;
}
export interface TimelineItem { id: string; type: string; title: string; detail: string | null; actorName: string; at: string }
export interface RecoveryDetail extends RecoverySummary {
  originalCustomerName: string; diary: { clear: boolean; message: string } | null;
  replacement: { appointmentId: string; status: AppointmentStatus; paidMinor: number | null } | null;
  timeline: TimelineItem[]; candidates: { id: string; customerName: string; offered: boolean; code: string; reason: string; decidedAt: string }[];
}
export interface TrendPoint { date: string; value: number }
export interface Overview {
  now: string; clockRunning: boolean; isDemo: boolean; today: string; date: string; timezone: string;
  metrics: {
    appointments: { value: number; completed: number; trend: TrendPoint[] | null }; waitlist: { value: number; openOffers: number; trend: TrendPoint[] | null };
    recovered: { value: number; cancellations: number; trend: TrendPoint[] | null }; sales: { valueMinor: number; trend: TrendPoint[] | null } | null;
  };
  calendar: CalendarData; live: RecoverySummary[]; lead: RecoveryDetail | null;
}
export interface Page<T> { items: T[]; total: number; page: number; pageSize: number }
export interface Customer { id: string; name: string; phone: string | null; email: string | null; notes: string | null; optedOut: boolean }
export interface CustomerRow extends Customer { visits: number; lastVisit: string | null; nextVisit: string | null }
export interface CustomerDetail extends Customer { appointments: Appointment[]; waitlist: { id: string; serviceName: string; status: string }[] }
export interface Service { id: string; name: string; durationMin: number; bufferMin: number; priceMinor: number; color: Tone }
export interface StaffMember { id: string; name: string; color: Tone; serviceIds: string[]; hours: Hours[] }
export interface Studio {
  id: string; slug: string; name: string; type: BusinessType; city: string; timezone: string; currency: string; offerMinutes: number; holdMinutes: number; minNoticeMinutes: number;
  quietStartMin: number; quietEndMin: number;
}
export type WaitlistStatus = 'ACTIVE' | 'PAUSED' | 'BOOKED' | 'LEFT';
export type Contact = 'SMS' | 'WHATSAPP' | 'EMAIL';
export interface WaitlistEntry {
  id: string; customerId: string; customerName: string; customerPhone: string | null; serviceId: string; serviceName: string; staffId: string | null; staffName: string | null;
  durationMin: number; dateFrom: string; dateTo: string; timeFromMin: number; timeToMin: number; minNoticeMinutes: number; contact: Contact; status: WaitlistStatus;
  joinedAt: string; consentAt: string; consentSource: string; position: number | null; hasOffer: boolean;
}
export interface PublicVisit {
  studioName: string; type: BusinessType; city: string; timezone: string; currency: string; firstName: string; serviceName: string; staffName: string; startsAt: string; endsAt: string;
  durationMin: number; priceMinor: number; now: string; clockRunning: boolean; expiresAt: string;
}
export interface PublicOffer extends PublicVisit { state: 'OPEN' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED' | 'WITHDRAWN'; sentAt: string }
export interface PublicReceipt extends PublicVisit { heldAt: string; state: 'PENDING' | 'CONFIRMED' | 'NOT_CONFIRMED' | 'UNAVAILABLE' | 'CANCELLED' }
export interface PublicStudio {
  name: string; type: BusinessType; city: string; timezone: string; currency: string; today: string; services: Omit<Service, 'color' | 'bufferMin'>[]; staff: { id: string; name: string; serviceIds: string[] }[];
}
export interface ReportDay {
  date: string; cancellations: number; eligibleOpenings: number; confirmations: number; attendedReplacements: number; noShows: number; recoveredSalesMinor: number;
}
export interface Report {
  from: string; to: string; timezone: string; currency: string; days: ReportDay[];
  totals: {
    visits: number; cancellations: number; eligibleOpenings: number; confirmations: number; attendedReplacements: number; noShows: number; allNoShows: number;
    movedVisits: number; recoveryRate: number | null; recoveredSalesMinor: number; totalSalesMinor: number;
  };
  estimate: { refillPct: number; marginPct: number; extraCostMinor: number; contributionMinor: number };
}
export interface Inbox {
  now: string; actionable: number;
  messages: {
    id: string; kind: string; customerName: string; subject: string; body: string; createdAt: string; status: 'PENDING' | 'CAPTURED' | 'SENT' | 'FAILED'; attempts: number;
    recoveryId: string | null; offerState: PublicOffer['state'] | 'OPEN' | null; expiresAt: string | null; actionable: boolean;
  }[];
}
export interface ClockState { now: string; mode: 'PAUSED' | 'RUNNING'; visitEnd: string | null }
export interface Member { id: string; userId: string; name: string; email: string; role: Role }
