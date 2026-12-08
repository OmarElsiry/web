import crypto from 'node:crypto';

export const ALLOWED_RESET_ROLES = new Set(['ROOT', 'ADMIN']);

const PASSCODE_SALT = 'zone-erp-reset-v1:';

function sha256Digest(value: string): Buffer {
  return crypto.createHash('sha256').update(`${PASSCODE_SALT}${value}`).digest();
}

/**
 * Constant-time server-side verification for the system reset security passcode.
 * The passcode must be configured as a server environment variable.
 */
export function verifyResetPasscode(
  input: unknown,
  configuredOverride: string | undefined = process.env.SYSTEM_RESET_PASSCODE,
): boolean {
  if (typeof input !== 'string') return false;
  const candidate = input.trim();
  if (candidate.length === 0 || candidate.length > 64) return false;

  const override = configuredOverride?.trim();
  if (!override) return false;

  return crypto.timingSafeEqual(sha256Digest(candidate), sha256Digest(override));
}

/**
 * Checks whether the current user role is permitted to run a system data reset.
 */
export function canUserRunSystemReset(role: string | null | undefined): boolean {
  return typeof role === 'string' && ALLOWED_RESET_ROLES.has(role.toUpperCase());
}

/**
 * Validates the explicit confirmation word typed by the user in Step 2.
 * Accepts Arabic "تصفير" or English "RESET" (case-insensitive).
 */
export function isValidResetConfirmation(input: unknown): boolean {
  if (typeof input !== 'string') return false;
  const normalized = input.trim();
  return normalized === 'تصفير' || normalized.toUpperCase() === 'RESET';
}

export interface SystemResetSummary {
  totalDeleted: number;
  preservedUsersCount: number;
  executedAt: string;
}
