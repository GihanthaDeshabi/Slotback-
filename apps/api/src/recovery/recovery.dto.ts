import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { trim } from '../auth/auth.dto';

export class RecoveryQuery {
  /** live = needs attention now */
  @IsOptional() @IsIn(['live', 'filled', 'exhausted', 'closed', 'all']) view: 'live' | 'filled' | 'exhausted' | 'closed' | 'all' = 'all';
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page: number = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize: number = 25;
}
export class ConflictDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(80) reason?: string;
}

export type OpeningState = 'WAITING' | 'OFFERING' | 'HELD' | 'FILLED' | 'EXHAUSTED' | 'CLOSED';

export class TimelineItem {
  id: string;
  type: string;
  title: string;
  detail: string | null;
  actorName: string;
  at: Date;
}
export class CandidateItem {
  id: string;
  customerName: string;
  offered: boolean;
  code: string;
  reason: string;
  decidedAt: Date;
}
export class RecoverySummary {
  id: string;
  status: OpeningState;
  closeReason: string | null;
  serviceName: string;
  staffId: string;
  staffName: string;
  startsAt: Date;
  endsAt: Date;
  durationMin: number;
  priceMinor: number;
  createdAt: Date;
  /** The person now holding or considering the time, or who took it. */
  customerName: string | null;
  /** When the current offer or hold began and ends. */
  windowStart: Date | null;
  deadline: Date | null;
  resumeAt: Date | null;
}
export class RecoveryDetail extends RecoverySummary {
  originalCustomerName: string;
  /** Only while a hold needs a decision. */
  diary: { clear: boolean; message: string } | null;
  replacement: { appointmentId: string; status: string; paidMinor: number | null } | null;
  timeline: TimelineItem[];
  candidates: CandidateItem[];
}
