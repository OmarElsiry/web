import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RESET_OPERATION_ORDER,
  PROTECTED_TABLES,
  verifyResetPasscode,
  canUserRunSystemReset,
  isValidResetConfirmation,
  executeSystemDataReset,
  type ResettableDatabaseClient,
} from '../../src/lib/system-reset';

test('verifyResetPasscode accepts default 6-digit passcode and rejects invalid inputs', () => {
  assert.equal(verifyResetPasscode('100100', ''), true);
  assert.equal(verifyResetPasscode(' 100100 ', ''), true);

  assert.equal(verifyResetPasscode('000000', ''), false);
  assert.equal(verifyResetPasscode('10010', ''), false);
  assert.equal(verifyResetPasscode('1001001', ''), false);
  assert.equal(verifyResetPasscode('', ''), false);
  assert.equal(verifyResetPasscode(null, ''), false);
  assert.equal(verifyResetPasscode(undefined, ''), false);
  assert.equal(verifyResetPasscode(100100, ''), false);
});

test('verifyResetPasscode respects env override cleanly', () => {
  assert.equal(verifyResetPasscode('998877', '998877'), true);
  assert.equal(verifyResetPasscode('100100', '998877'), false);
});

test('canUserRunSystemReset restricts execution to ROOT and ADMIN only', () => {
  assert.equal(canUserRunSystemReset('ROOT'), true);
  assert.equal(canUserRunSystemReset('ADMIN'), true);
  assert.equal(canUserRunSystemReset('admin'), true);

  assert.equal(canUserRunSystemReset('ACCOUNTANT'), false);
  assert.equal(canUserRunSystemReset('SALESPERSON'), false);
  assert.equal(canUserRunSystemReset('READ_ONLY'), false);
  assert.equal(canUserRunSystemReset(null), false);
  assert.equal(canUserRunSystemReset(undefined), false);
});

test('isValidResetConfirmation accepts Arabic and English reset phrases only', () => {
  assert.equal(isValidResetConfirmation('تصفير'), true);
  assert.equal(isValidResetConfirmation('  تصفير  '), true);
  assert.equal(isValidResetConfirmation('RESET'), true);
  assert.equal(isValidResetConfirmation('reset'), true);

  assert.equal(isValidResetConfirmation('delete'), false);
  assert.equal(isValidResetConfirmation('100100'), false);
  assert.equal(isValidResetConfirmation(''), false);
  assert.equal(isValidResetConfirmation(null), false);
});

test('RESET_OPERATION_ORDER covers all business models and excludes User', () => {
  assert.ok(!RESET_OPERATION_ORDER.includes('user' as never));
  assert.deepEqual(PROTECTED_TABLES, ['User']);

  const idx = (key: (typeof RESET_OPERATION_ORDER)[number]) => RESET_OPERATION_ORDER.indexOf(key);
  assert.ok(idx('refundItem') < idx('refund'));
  assert.ok(idx('refund') < idx('invoice'));
  assert.ok(idx('invoiceItem') < idx('invoice'));
  assert.ok(idx('invoice') < idx('customer'));
  assert.ok(idx('customer') < idx('customerGroup'));
  assert.ok(idx('transactionItem') < idx('transaction'));
  assert.ok(idx('transaction') < idx('location'));
  assert.ok(idx('transaction') < idx('supplier'));
  assert.ok(idx('inventory') < idx('product'));
  assert.ok(idx('inventory') < idx('location'));
  assert.ok(idx('product') < idx('category'));
});

test('executeSystemDataReset deletes operational records in FK order and preserves User accounts', async () => {
  const operations: string[] = [];
  const counts: Record<string, number> = {
    refundItem: 2,
    refund: 1,
    invoiceItem: 5,
    invoice: 3,
    transactionItem: 4,
    transaction: 2,
    inventory: 6,
    product: 4,
    category: 2,
    location: 2,
    supplier: 1,
    customer: 7,
    customerGroup: 2,
    expense: 3,
    auditLog: 9,
  };

  let auditCreated = false;
  let userDeleteCalled = false;

  const makeDelegate = (name: string) => ({
    deleteMany: async () => {
      operations.push(`delete:${name}`);
      const removed = counts[name] ?? 0;
      counts[name] = 0;
      return { count: removed };
    },
  });

  const mockDb: ResettableDatabaseClient & {
    user: ResettableDatabaseClient['user'] & {
      deleteMany: () => Promise<{ count: number }>;
      delete: () => Promise<never>;
    };
  } = {
    user: {
      count: async () => 4,
      findUnique: async ({ where }: Record<string, unknown>) =>
        (where as { id?: string })?.id === 'user-root-1' ? { id: 'user-root-1' } : null,
      deleteMany: async () => {
        userDeleteCalled = true;
        return { count: 4 };
      },
      delete: async () => {
        userDeleteCalled = true;
        throw new Error('User must never be deleted');
      },
    },
    customer: {
      ...makeDelegate('customer'),
      updateMany: async () => {
        operations.push('clear:customer.parentId');
        return { count: 2 };
      },
    },
    auditLog: {
      ...makeDelegate('auditLog'),
      create: async (args: Record<string, unknown>) => {
        operations.push('create:auditLog:SYSTEM_DATA_RESET');
        auditCreated = true;
        return args;
      },
    },
    refundItem: makeDelegate('refundItem'),
    refund: makeDelegate('refund'),
    invoiceItem: makeDelegate('invoiceItem'),
    invoice: makeDelegate('invoice'),
    transactionItem: makeDelegate('transactionItem'),
    transaction: makeDelegate('transaction'),
    inventory: makeDelegate('inventory'),
    product: makeDelegate('product'),
    category: makeDelegate('category'),
    location: makeDelegate('location'),
    supplier: makeDelegate('supplier'),
    customerGroup: makeDelegate('customerGroup'),
    expense: makeDelegate('expense'),
  };

  const summary = await executeSystemDataReset(mockDb, {
    actorUserId: 'user-root-1',
    actorUsername: 'omar',
  });

  assert.equal(userDeleteCalled, false);
  assert.equal(summary.preservedUsersCount, 4);
  assert.equal(summary.totalDeleted, 53);
  assert.equal(summary.deletedCounts.customer, 7);
  assert.equal(summary.deletedCounts.invoice, 3);
  assert.equal(auditCreated, true);
  assert.equal(operations[0], 'clear:customer.parentId');
  assert.equal(operations[operations.length - 1], 'create:auditLog:SYSTEM_DATA_RESET');

  // Verify every operational bucket is zeroed in mock state
  for (const key of RESET_OPERATION_ORDER) {
    assert.equal(counts[key], 0);
  }
});
