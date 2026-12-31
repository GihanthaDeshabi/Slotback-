import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import type { Response } from 'express';
import { constraintName, pgCode } from './database';

/** The one error shape clients receive. `code` is stable; `message` is safe to show. */
export class ErrorBody {
  @ApiProperty({ example: 'SLOT_TAKEN' }) code: string;
  @ApiProperty({ example: 'Anu Silva already has a booking at that time.' }) message: string;
  @ApiProperty({ required: false, description: 'Messages by field name for invalid input' }) fields?: Record<string, string>;
}

export class AppError extends HttpException {
  constructor(status: HttpStatus, readonly code: string, message: string, readonly fields?: Record<string, string>) {
    super({ code, message, ...(fields ? { fields } : {}) }, status);
  }
}
export const notFound = (what: string) => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', `${what} was not found.`);
export const conflict = (code: string, message: string) => new AppError(HttpStatus.CONFLICT, code, message);
export const gone = (code: string, message: string) => new AppError(HttpStatus.GONE, code, message);
export const invalid = (field: string, message: string) =>
  new AppError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', message, { [field]: message });

const HTTP_CODES: Record<number, string> = {
  400: 'BAD_REQUEST', 401: 'UNAUTHENTICATED', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 413: 'TOO_LARGE', 429: 'RATE_LIMITED',
};

/** Database guards that fired after our own checks passed, i.e. somebody else won a race. */
export function fromDatabase(error: unknown): AppError | null {
  const constraint = constraintName(error);
  if (constraint === 'reservation_no_staff_overlap') return conflict('SLOT_TAKEN', 'That time was just taken. Choose another time.');
  if (constraint === 'reservation_no_customer_overlap') return conflict('CUSTOMER_BUSY', 'This customer already has a visit at that time.');
  if (constraint === 'waitlist_one_place') return conflict('ALREADY_WAITING', 'This customer is already on the waitlist for that service.');
  if (pgCode(error) === '23505') return conflict('DUPLICATE', 'That record already exists.');
  return null;
}

@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly log = new Logger('Error');

  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    const known = error instanceof HttpException ? error : fromDatabase(error);
    if (!known) {
      // Never log the request: headers may carry an offer token.
      this.log.error(error instanceof Error ? error.stack : String(error));
      response.status(500).json({ code: 'INTERNAL', message: 'Something went wrong. Nothing was changed.' });
      return;
    }
    if (known instanceof AppError) {
      response.status(known.getStatus()).json(known.getResponse());
      return;
    }
    const status = known.getStatus();
    const message = status === 429 ? 'Too many attempts. Wait a minute and try again.' : known.message;
    response.status(status).json({ code: HTTP_CODES[status] ?? 'ERROR', message });
  }
}
