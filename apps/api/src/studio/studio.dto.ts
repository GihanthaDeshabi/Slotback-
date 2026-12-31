import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEnum, IsIn, IsInt, IsOptional, IsString, IsTimeZone, IsUUID, Length, Max, Min, ValidateNested } from 'class-validator';
import { trim } from '../auth/auth.dto';
import { CURRENCY_CODES } from '../core/money';
import { BusinessType } from '../generated/prisma/enums';

export const COLORS = ['sage', 'lilac', 'peach', 'blue'] as const;

export class StudioDto {
  @IsOptional() @Transform(trim) @IsString() @Length(2, 80, { message: 'Enter the business name.' }) name?: string;
  @IsOptional() @IsEnum(BusinessType, { message: 'Choose a type of business.' }) type?: BusinessType;
  @IsOptional() @Transform(trim) @IsString() @Length(2, 80, { message: 'Enter the town or city.' }) city?: string;
  @IsOptional() @IsTimeZone({ message: 'Choose a valid time zone.' }) timezone?: string;
  /** Can change only while there are no services and no bookings, because stored prices depend on it */
  @IsOptional() @IsIn(CURRENCY_CODES, { message: `Choose a supported currency: ${CURRENCY_CODES.join(', ')}.` }) currency?: string;
  @IsOptional() @IsInt() @Min(1, { message: 'Use 1 to 120 minutes.' }) @Max(120, { message: 'Use 1 to 120 minutes.' }) offerMinutes?: number;
  @IsOptional() @IsInt() @Min(1, { message: 'Use 1 to 60 minutes.' }) @Max(60, { message: 'Use 1 to 60 minutes.' }) holdMinutes?: number;
  @IsOptional() @IsInt() @Min(0, { message: 'Use 0 to 2,880 minutes.' }) @Max(2880, { message: 'Use 0 to 2,880 minutes.' }) minNoticeMinutes?: number;
  /** Local minutes from midnight */
  @IsOptional() @IsInt() @Min(0) @Max(1439) quietStartMin?: number;
  @IsOptional() @IsInt() @Min(0) @Max(1439) quietEndMin?: number;
}

export class HoursDto {
  /** 1 = Monday, 7 = Sunday */
  @IsInt() @Min(1) @Max(7) weekday: number;
  @IsInt() @Min(0) @Max(1439) startMin: number;
  @IsInt() @Min(1) @Max(1440) endMin: number;
}

export class StaffDto {
  @Transform(trim) @IsString() @Length(2, 80, { message: 'Enter a name.' }) name: string;
  @IsOptional() @IsIn(COLORS) color?: string;
  @IsArray() @ArrayMaxSize(100) @IsUUID('all', { each: true }) serviceIds: string[];
  /** One row per working period. Two rows on a weekday make a split shift. */
  @IsArray() @ArrayMaxSize(28) @ValidateNested({ each: true }) @Type(() => HoursDto) hours: HoursDto[];
}

export class ServiceDto {
  @Transform(trim) @IsString() @Length(2, 80, { message: 'Enter a service name.' }) name: string;
  @IsInt({ message: 'Enter whole minutes.' }) @Min(5, { message: 'Use 5 to 720 minutes.' }) @Max(720, { message: 'Use 5 to 720 minutes.' }) durationMin: number;
  /** Minutes the provider needs after each visit to clean up or prepare */
  @IsOptional() @IsInt({ message: 'Enter whole minutes.' }) @Min(0, { message: 'Use 0 to 240 minutes.' }) @Max(240, { message: 'Use 0 to 240 minutes.' }) bufferMin?: number;
  /** Integer minor units: LKR 3,000 is 300000 */
  @IsInt({ message: 'Enter a price.' }) @Min(0, { message: 'Enter a price of zero or more.' }) @Max(1_000_000_000) priceMinor: number;
  @IsOptional() @IsIn(COLORS) color?: string;
}
