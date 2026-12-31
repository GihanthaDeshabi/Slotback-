import { Transform } from 'class-transformer';
import { IsEmail, IsEnum, IsIn, IsOptional, IsString, IsTimeZone, Length, MaxLength, MinLength } from 'class-validator';
import { CURRENCY_CODES } from '../core/money';
import { BusinessType } from '../generated/prisma/enums';

export const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const lower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);

export class LoginDto {
  @Transform(lower) @IsEmail({}, { message: 'Enter a valid email address.' }) email: string;
  @IsString() @MinLength(1, { message: 'Enter your password.' }) @MaxLength(200) password: string;
}

export class RegisterDto {
  @Transform(trim) @IsString() @Length(2, 80, { message: 'Enter the business name.' }) studioName: string;
  /** Chooses wording and icons. Leave out for a general business. */
  @IsOptional() @IsEnum(BusinessType, { message: 'Choose a type of business.' }) type?: BusinessType;
  @Transform(trim) @IsString() @Length(2, 80, { message: 'Enter the town or city.' }) city: string;
  @Transform(trim) @IsString() @Length(2, 80, { message: 'Enter your name.' }) name: string;
  @Transform(lower) @IsEmail({}, { message: 'Enter a valid email address.' }) email: string;
  @IsString() @MinLength(10, { message: 'Use at least 10 characters.' }) @MaxLength(200) password: string;
  @IsOptional() @IsTimeZone({ message: 'Choose a valid time zone.' }) timezone?: string;
  @IsOptional() @IsIn(CURRENCY_CODES, { message: `Choose a supported currency: ${CURRENCY_CODES.join(', ')}.` }) currency?: string;
}

export class ProfileDto {
  @IsOptional() @Transform(trim) @IsString() @Length(2, 80, { message: 'Enter your name.' }) name?: string;
  @IsOptional() @IsString() @MaxLength(200) currentPassword?: string;
  @IsOptional() @IsString() @MinLength(10, { message: 'Use at least 10 characters.' }) @MaxLength(200) newPassword?: string;
}

export class MemberDto {
  @Transform(trim) @IsString() @Length(2, 80, { message: 'Enter a name.' }) name: string;
  @Transform(lower) @IsEmail({}, { message: 'Enter a valid email address.' }) email: string;
  @IsString() @MinLength(10, { message: 'Use at least 10 characters.' }) @MaxLength(200) password: string;
  @IsIn(['OWNER', 'STAFF']) role: 'OWNER' | 'STAFF';
}

export class MeView {
  user: { id: string; name: string; email: string };
  role: 'OWNER' | 'STAFF';
  /** The signed-in business. The field is called "studio" for older clients. */
  studio: { id: string; slug: string; name: string; type: BusinessType; city: string; timezone: string; currency: string; isDemo: boolean };
  /** Send as the x-csrf-token header on every change. */
  csrfToken: string;
}
