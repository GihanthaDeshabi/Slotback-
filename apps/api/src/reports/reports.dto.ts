import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsUUID, Matches, Max, Min } from 'class-validator';
import type { AppointmentsService } from '../booking/appointments.service';
import { RecoveryDetail, RecoverySummary } from '../recovery/recovery.dto';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class OverviewQuery {
  @IsOptional() @Matches(DATE, { message: 'Use YYYY-MM-DD.' }) date?: string;
}
export class ReportQuery {
  @Matches(DATE, { message: 'Choose a date.' }) from: string;
  @Matches(DATE, { message: 'Choose a date.' }) to: string;
  @IsOptional() @IsUUID() staffId?: string;
  /** Share of openings the business would have refilled without SlotBack */
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100) refillPct: number = 30;
  /** Share of each sale left after products and commission */
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100) marginPct: number = 60;
  /** Extra cost per recovered visit, in minor units */
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100_000_000) extraCostMinor: number = 0;
}

export class TrendPoint { date: string; value: number }

export class OverviewView {
  now: Date;
  clockRunning: boolean;
  isDemo: boolean;
  today: string;
  date: string;
  timezone: string;
  metrics: {
    appointments: { value: number; completed: number; trend: TrendPoint[] | null };
    waitlist: { value: number; openOffers: number; trend: TrendPoint[] | null };
    recovered: { value: number; cancellations: number; trend: TrendPoint[] | null };
    sales: { valueMinor: number; trend: TrendPoint[] | null } | null;
  };
  calendar: Awaited<ReturnType<AppointmentsService['calendar']>>;
  /** Most urgent first */
  live: RecoverySummary[];
  lead: RecoveryDetail | null;
}

export class ReportDay {
  date: string;
  cancellations: number;
  eligibleOpenings: number;
  confirmations: number;
  attendedReplacements: number;
  noShows: number;
  recoveredSalesMinor: number;
}
export class ReportView {
  from: string;
  to: string;
  timezone: string;
  currency: string;
 
  totals: {
    visits: number; cancellations: number; eligibleOpenings: number; confirmations: number; attendedReplacements: number; noShows: number;
    allNoShows: number; movedVisits: number; recoveryRate: number | null; recoveredSalesMinor: number; totalSalesMinor: number;
  };
  estimate: { refillPct: number; marginPct: number; extraCostMinor: number; contributionMinor: number };
  days: ReportDay[];
}
