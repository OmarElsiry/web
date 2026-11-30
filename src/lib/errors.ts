import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'AUTHENTICATION_ERROR'
  | 'AUTHORIZATION_ERROR'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMIT_EXCEEDED'
  | 'DATABASE_ERROR'
  | 'CONFIGURATION_ERROR'
  | 'INTERNAL_ERROR';

export interface ErrorDetail {
  field?: string;
  issue: string;
}

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly retryable: boolean;
  public readonly details?: ErrorDetail[];
  public readonly exposeMessage: boolean;

  constructor(params: {
    code: ErrorCode;
    message: string;
    statusCode: number;
    retryable?: boolean;
    details?: ErrorDetail[];
    exposeMessage?: boolean;
    cause?: unknown;
  }) {
    super(params.message, params.cause ? { cause: params.cause } : undefined);
    this.name = 'AppError';
    this.code = params.code;
    this.statusCode = params.statusCode;
    this.retryable = params.retryable ?? false;
    this.details = params.details;
    this.exposeMessage = params.exposeMessage ?? params.statusCode < 500;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: ErrorDetail[]) {
    super({ code: 'VALIDATION_ERROR', message, statusCode: 400, details, exposeMessage: true });
    this.name = 'ValidationError';
  }
}

export class AuthenticationError extends AppError {
  constructor(message = 'Authentication is required.') {
    super({ code: 'AUTHENTICATION_ERROR', message, statusCode: 401, exposeMessage: true });
    this.name = 'AuthenticationError';
  }
}

export class AuthorizationError extends AppError {
  constructor(message = 'You do not have permission to perform this action.') {
    super({ code: 'AUTHORIZATION_ERROR', message, statusCode: 403, exposeMessage: true });
    this.name = 'AuthorizationError';
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Requested resource was not found.') {
    super({ code: 'NOT_FOUND', message, statusCode: 404, exposeMessage: true });
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends AppError {
  constructor(message = 'A conflicting record already exists.') {
    super({ code: 'CONFLICT', message, statusCode: 409, exposeMessage: true });
    this.name = 'ConflictError';
  }
}

export class RateLimitError extends AppError {
  public readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number) {
    super({
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many requests. Please try again shortly.',
      statusCode: 429,
      retryable: true,
      exposeMessage: true,
    });
    this.name = 'RateLimitError';
    this.retryAfterSeconds = Math.max(1, Math.ceil(retryAfterSeconds));
  }
}

export class DatabaseError extends AppError {
  constructor(message = 'A database error occurred.', retryable = false, cause?: unknown) {
    super({
      code: 'DATABASE_ERROR',
      message,
      statusCode: retryable ? 503 : 500,
      retryable,
      exposeMessage: false,
      cause,
    });
    this.name = 'DatabaseError';
  }
}

export class ConfigurationError extends AppError {
  constructor(message: string) {
    super({
      code: 'CONFIGURATION_ERROR',
      message,
      statusCode: 503,
      retryable: false,
      exposeMessage: true,
    });
    this.name = 'ConfigurationError';
  }
}

export interface DbLikeError {
  code?: string;
  message?: string;
  status?: number;
}

/**
 * Normalizes both Prisma (P2002, P2003, P2025) and PostgreSQL/PostgREST error codes
 * into consistent, safe AppError instances.
 */
export function normalizeDatabaseError(err: DbLikeError): AppError {
  const code = err.code ?? '';

  if (code === 'P2002' || code === '23505') {
    return new ConflictError('A record with this unique value already exists.');
  }
  if (code === 'P2025' || code === 'PGRST116') {
    return new NotFoundError('Requested record was not found.');
  }
  if (code === 'P2003' || code === '23503' || code === '22P02' || code === '23514') {
    return new ValidationError('Invalid reference or constraint violation.');
  }
  if (code === '42501' || err.status === 403) {
    return new AuthorizationError('Database Row-Level Security denied access.');
  }
  if (code === 'PGRST301' || code === 'PGRST302' || err.status === 401) {
    return new AuthenticationError('Database session is invalid or expired.');
  }
  if (code === '57014' || code === '53300' || code === '08006' || (err.status ?? 0) >= 500) {
    return new DatabaseError('Database is temporarily busy. Please retry.', true, err);
  }

  return new DatabaseError(err.message || 'Database query failed.', false, err);
}

export function normalizeError(err: unknown): AppError {
  if (err instanceof AppError) {
    return err;
  }
  if (err instanceof ZodError) {
    return new ValidationError(
      'Request validation failed.',
      err.issues.map((i) => ({
        field: i.path.length > 0 ? i.path.join('.') : undefined,
        issue: i.message,
      })),
    );
  }
  if (err && typeof err === 'object' && 'code' in err && typeof (err as DbLikeError).code === 'string') {
    const code = (err as DbLikeError).code!;
    if (code.startsWith('P2') || code.startsWith('PGRST') || /^[0-9A-Z]{5}$/.test(code)) {
      return normalizeDatabaseError(err as DbLikeError);
    }
  }
  return new AppError({
    code: 'INTERNAL_ERROR',
    message: err instanceof Error ? err.message : 'Unexpected server error.',
    statusCode: 500,
    exposeMessage: false,
    cause: err,
  });
}

export function formatErrorEnvelope(
  err: unknown,
  requestId: string = crypto.randomUUID(),
  isProduction = process.env.NODE_ENV === 'production',
) {
  const normalized = normalizeError(err);
  const safeMessage =
    normalized.exposeMessage || !isProduction
      ? normalized.message
      : 'An internal server error occurred. Reference the requestId when reporting this issue.';

  return {
    statusCode: normalized.statusCode,
    requestId,
    retryAfterSeconds: normalized instanceof RateLimitError ? normalized.retryAfterSeconds : undefined,
    body: {
      error: safeMessage,
      code: normalized.code,
      statusCode: normalized.statusCode,
      requestId,
      retryable: normalized.retryable,
      ...(normalized.details && normalized.details.length > 0 ? { details: normalized.details } : {}),
    },
  };
}

export function jsonErrorResponse(err: unknown, requestId?: string): NextResponse {
  const { statusCode, requestId: resolvedId, retryAfterSeconds, body } = formatErrorEnvelope(
    err,
    requestId,
  );
  const headers: Record<string, string> = { 'X-Request-Id': resolvedId };
  if (retryAfterSeconds !== undefined) {
    headers['Retry-After'] = String(retryAfterSeconds);
  }
  if (statusCode >= 500) {
    console.error(`[${resolvedId}] API Error ${statusCode} (${body.code}):`, err);
  }
  return NextResponse.json(body, { status: statusCode, headers });
}
