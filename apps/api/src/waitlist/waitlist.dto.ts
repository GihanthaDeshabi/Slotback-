import { OmitType, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { Equals, IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { trim } from '../auth/auth.dto';
import { PageQuery } from '../core/paging.dto';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const CONTACTS = ['SMS', 'WHATSAPP', 'EMAIL'] as const;
type Contact = (typeof CONTACTS)[number];

export class PreferencesDto {
  @IsUUID('all', { message: 'Choose a service.' }) serviceId: string;
  /** Leave out for any provider */
  @IsOptional() @IsUUID() staffId?: string | null;
  @Matches(DATE, { message: 'Choose a date.' }) dateFrom: string;
  @Matches(DATE, { message: 'Choose a date.' }) dateTo: string;
  @IsInt() @Min(0) @Max(1435) timeFromMin: number;
  @IsInt() @Min(5) @Max(1440) timeToMin: number;
  @IsInt({ message: 'Enter whole minutes.' }) @Min(0, { message: 'Use 0 to 2,880 minutes.' }) @Max(2880, { message: 'Use 0 to 2,880 minutes.' }) minNoticeMinutes: number;
  @IsIn(CONTACTS) contact: Contact;
}

export class StaffEntryDto extends PreferencesDto {
  @IsUUID('all', { message: 'Choose a customer.' }) customerId: string;
  /** Minutes needed, if longer than the service */
  @IsOptional() @IsInt() @Min(5) @Max(720) durationMin?: number;
  @Equals(true, { message: 'Record that the customer agreed to receive offers.' }) consent: boolean;
}

export class EntryPatchDto extends PartialType(OmitType(StaffEntryDto, ['customerId', 'consent'] as const)) {}

export class EntryActionDto {
  @IsIn(['PAUSE', 'RESUME', 'LEAVE', 'REJOIN']) action: 'PAUSE' | 'RESUME' | 'LEAVE' | 'REJOIN';
  /** Needed to rejoin */
  @ValidateIf((o: EntryActionDto) => o.action === 'REJOIN') @Equals(true, { message: 'Record that the customer agreed again.' }) consent?: boolean;
}

export class PublicEntryDto extends PreferencesDto {
  @Transform(trim) @IsString() @Length(2, 80, { message: 'Enter your name.' }) name: string;
  @ValidateIf((o: PublicEntryDto) => o.contact !== 'EMAIL')
  @Transform(trim) @Matches(/^\+?[0-9 ()-]{7,20}$/, { message: 'Enter a valid phone number.' }) phone?: string;
  @ValidateIf((o: PublicEntryDto) => o.contact === 'EMAIL')
  @Transform(trim) @IsEmail({}, { message: 'Enter a valid email address.' }) @MaxLength(200) email?: string;
  @Equals(true, { message: 'Please agree so we can send you offers.' }) consent: boolean;
}

export class WaitlistQuery extends PageQuery {
  @IsOptional() @IsIn(['ACTIVE', 'PAUSED', 'BOOKED', 'LEFT']) status?: 'ACTIVE' | 'PAUSED' | 'BOOKED' | 'LEFT';
  @IsOptional() @IsUUID() serviceId?: string;
  @IsOptional() @IsUUID() staffId?: string;
}
