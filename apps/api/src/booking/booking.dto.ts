import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsISO8601, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min } from 'class-validator';
import { trim } from '../auth/auth.dto';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class CreateAppointmentDto {
  @IsUUID() staffId: string;
  @IsUUID() serviceId: string;
  @IsUUID('all', { message: 'Choose a customer.' }) customerId: string;
  /** ISO 8601 instant with an offset */
  @IsISO8601({ strict: true }) startsAt: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) notes?: string;
  /** Withdraw an offer that is out for this time. */
  @IsOptional() @IsBoolean() withdrawOffer?: boolean;
}

export class UpdateAppointmentDto {
  /** The version you loaded. A mismatch means somebody else saved first. */
  @IsInt() version: number;
  @IsOptional() @IsUUID() staffId?: string;
  @IsOptional() @IsUUID() serviceId?: string;
  @IsOptional() @IsISO8601({ strict: true }) startsAt?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) notes?: string;
  @IsOptional() @IsBoolean() withdrawOffer?: boolean;
}

export class CancelDto {
  @IsBoolean() findReplacement: boolean;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) reason?: string;
}

export class OutcomeDto {
  @IsIn(['ATTENDED', 'NO_SHOW']) outcome: 'ATTENDED' | 'NO_SHOW';
  /** For an attended visit: the customer has paid. */
  @IsOptional() @IsBoolean() paid?: boolean;
}

export class RangeQuery {
  @Matches(DATE, { message: 'Use YYYY-MM-DD.' }) from: string;
  @Matches(DATE, { message: 'Use YYYY-MM-DD.' }) to: string;
  @IsOptional() @IsUUID() staffId?: string;
}

export class FreeTimesQuery {
  @IsUUID() staffId: string;
  @IsUUID() serviceId: string;
  @Matches(DATE, { message: 'Use YYYY-MM-DD.' }) date: string;
  @IsOptional() @IsUUID() ignoreAppointmentId?: string;
}

export class BlockDto {
  @IsUUID() staffId: string;
  @IsISO8601({ strict: true }) startsAt: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(5) @Max(1440) minutes: number = 60;
  @Transform(trim) @IsString() @Length(2, 80, { message: 'Say why, for example “Lunch”.' }) label: string;
}

export class AppointmentView {
  id: string;
  staffId: string;
  staffName: string;
  serviceId: string;
  serviceName: string;
  color: string;
  customerId: string;
  customerName: string;
  customerPhone: string | null;
  startsAt: Date;
  endsAt: Date;
  durationMin: number;
  /** Clean-up time after the visit. Only the provider is busy then. */
  bufferMin: number;
  priceMinor: number;
  status: 'BOOKED' | 'COMPLETED' | 'NO_SHOW' | 'CANCELLED';
  source: 'STAFF' | 'RECOVERY';
  openingId: string | null;
  paidMinor: number | null;
  notes: string | null;
  version: number;
}
