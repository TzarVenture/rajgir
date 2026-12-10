import { ArgumentsHost, Catch, ExceptionFilter, HttpStatus, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';

/** snake_case / camelCase column name -> "Field name" for user-facing messages. */
export function fieldLabel(raw: unknown): string | null {
  const name = Array.isArray(raw) ? raw[0] : raw;
  if (typeof name !== 'string' || !name.trim()) return null;
  // Prisma reports a field/column ("first_name", "email") or sometimes a constraint name
  // ("users_email_key") or "(not available)". Constraint names don't say where the table name
  // ends, so those fall back to the generic message.
  const cleaned = name.replace(/^.*\./, '');
  if (/_(key|idx|fkey|pkey)$/i.test(cleaned) || !/^[A-Za-z_]+$/.test(cleaned)) return null;
  const words = cleaned
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .trim()
    .toLowerCase();
  return words ? words[0].toUpperCase() + words.slice(1) : null;
}

export interface MappedPrismaError {
  status: number;
  code: string;
  message: string;
}

/**
 * Maps the database errors a request can trigger to a proper HTTP answer instead of a 500.
 * Services still handle the cases they expect (e.g. duplicate email); this is the safety net
 * for anything that slips through, such as a value longer than its column.
 */
export function mapPrismaError(err: Prisma.PrismaClientKnownRequestError): MappedPrismaError | null {
  const meta = (err.meta ?? {}) as Record<string, unknown>;
  switch (err.code) {
    case 'P2000': {
      const field = fieldLabel(meta.column_name);
      return {
        status: HttpStatus.BAD_REQUEST,
        code: 'VALUE_TOO_LONG',
        message: field ? `${field} is too long. Please shorten it and try again.` : 'One of the values is too long. Please shorten it and try again.',
      };
    }
    case 'P2002': {
      const field = fieldLabel(meta.target);
      return {
        status: HttpStatus.CONFLICT,
        code: 'DUPLICATE',
        message: field ? `${field} is already in use.` : 'This record already exists.',
      };
    }
    case 'P2003':
      return { status: HttpStatus.CONFLICT, code: 'IN_USE', message: 'This record is linked to other data and cannot be changed this way.' };
    case 'P2025':
      return { status: HttpStatus.NOT_FOUND, code: 'NOT_FOUND', message: 'The record was not found. It may have been removed.' };
    default:
      return null;
  }
}

@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('PrismaError');

  catch(err: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const mapped = mapPrismaError(err);
    if (!mapped) {
      this.logger.error(`Unhandled database error ${err.code}: ${err.message}`);
      res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({ statusCode: 500, message: 'Internal server error' });
      return;
    }
    this.logger.warn(`Database error ${err.code} mapped to ${mapped.status} (${JSON.stringify(err.meta ?? {})})`);
    res.status(mapped.status).json({ statusCode: mapped.status, code: mapped.code, message: mapped.message });
  }
}
