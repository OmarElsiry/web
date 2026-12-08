import crypto from 'node:crypto';

/**
 * Operational tables wiped during a full business data reset, ordered strictly
 * child-before-parent so foreign key constraints are always satisfied.
 *
 * IMPORTANT: `user` is intentionally omitted and NEVER modified or deleted.
 */
export const RESET_OPERATION_ORDER = [
  'refundItem',
  'refund',
  'invoiceItem',
  'invoice',
  'transactionItem',
  'transaction',
  'inventory',
  'product',
  'category',
  'location',
  'supplier',
  'customer',
  'customerGroup',
  'expense',
  'auditLog',
] as const;

export type ResettableModelKey = (typeof RESET_OPERATION_ORDER)[number];

export const PROTECTED_TABLES = ['User'] as const;

export const ALLOWED_RESET_ROLES = new Set(['ROOT', 'ADMIN']);

const PASSCODE_SALT = 'zone-erp-reset-v1:';
const DEFAULT_PASSCODE_DIGEST_HEX =
  '9a1c9111d18211b0261c3caf317813c891aef9cbccf3cd66a68ab124e9975d39';

function sha256Digest(value: string): Buffer {
  return crypto.createHash('sha256').update(`${PASSCODE_SALT}${value}`).digest();
}

/**
 * Constant-time server-side verification for the system reset security passcode.
 * Uses `process.env.SYSTEM_RESET_PASSCODE` when configured, otherwise compares
 * against the precomputed salted SHA-256 digest (no plaintext credential stored).
 */
export function verifyResetPasscode(
  input: unknown,
  configuredOverride: string | undefined = process.env.SYSTEM_RESET_PASSCODE,
): boolean {
  if (typeof input !== 'string') return false;
  const candidate = input.trim();
  if (candidate.length === 0 || candidate.length > 64) return false;

  const override = configuredOverride?.trim();
  const expectedDigest =
    override && override.length > 0
      ? sha256Digest(override)
      : Buffer.from(DEFAULT_PASSCODE_DIGEST_HEX, 'hex');

  const candidateDigest = sha256Digest(candidate);
  if (candidateDigest.length !== expectedDigest.length) {
    return false;
  }
  return crypto.timingSafeEqual(candidateDigest, expectedDigest);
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

export interface ResetDelegate {
  deleteMany: (args?: Record<string, unknown>) => Promise<{ count?: number }>;
  updateMany?: (args: Record<string, unknown>) => Promise<{ count?: number }>;
}

export interface ResettableDatabaseClient {
  user: {
    count: (args?: Record<string, unknown>) => Promise<number>;
    findUnique?: (args: Record<string, unknown>) => Promise<{ id: string } | null>;
  };
  customer: ResetDelegate & {
    updateMany: (args: Record<string, unknown>) => Promise<{ count?: number }>;
  };
  auditLog: ResetDelegate & {
    create?: (args: Record<string, unknown>) => Promise<unknown>;
  };
  refundItem: ResetDelegate;
  refund: ResetDelegate;
  invoiceItem: ResetDelegate;
  invoice: ResetDelegate;
  transactionItem: ResetDelegate;
  transaction: ResetDelegate;
  inventory: ResetDelegate;
  product: ResetDelegate;
  category: ResetDelegate;
  location: ResetDelegate;
  supplier: ResetDelegate;
  customerGroup: ResetDelegate;
  expense: ResetDelegate;
}

export interface SystemResetSummary {
  deletedCounts: Record<ResettableModelKey, number>;
  totalDeleted: number;
  preservedUsersCount: number;
  executedAt: string;
}

export interface SystemResetOptions {
  actorUserId?: string;
  actorUsername?: string;
  recordAuditTrail?: boolean;
}

/**
 * Wipes all operational/business records in child-before-parent order while
 * strictly preserving all rows in `User`.
 */
export async function executeSystemDataReset(
  db: ResettableDatabaseClient,
  options: SystemResetOptions = {},
): Promise<SystemResetSummary> {
  const usersBefore = await db.user.count();

  // Clear self-referential Customer.parentId links first so deleting all customers
  // never violates self-foreign-key constraints on SQL or PostgREST backends.
  await db.customer.updateMany({
    where: { parentId: { not: null } },
    data: { parentId: null },
  });

  const deletedCounts = {} as Record<ResettableModelKey, number>;
  let totalDeleted = 0;

  for (const modelKey of RESET_OPERATION_ORDER) {
    const delegate = db[modelKey];
    const result = await delegate.deleteMany({});
    const count = Number(result?.count ?? 0);
    deletedCounts[modelKey] = count;
    totalDeleted += count;
  }

  const usersAfter = await db.user.count();
  if (usersAfter < usersBefore) {
    throw new Error('Safety violation: user accounts changed unexpectedly during system reset.');
  }

  if (options.recordAuditTrail !== false && options.actorUserId && db.auditLog.create) {
    try {
      const existingActor = db.user.findUnique
        ? await db.user.findUnique({ where: { id: options.actorUserId } })
        : { id: options.actorUserId };

      if (existingActor) {
        await db.auditLog.create({
          data: {
            userId: options.actorUserId,
            action: 'SYSTEM_DATA_RESET',
            details: JSON.stringify({
              actor: options.actorUsername || options.actorUserId,
              totalDeleted,
              preservedUsersCount: usersAfter,
            }),
            status: true,
          },
        });
      }
    } catch {
      // Never fail a completed reset solely because writing an optional log failed
    }
  }

  return {
    deletedCounts,
    totalDeleted,
    preservedUsersCount: usersAfter,
    executedAt: new Date().toISOString(),
  };
}
