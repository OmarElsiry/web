import test from 'node:test';
import assert from 'node:assert/strict';
import {
  verifyResetPasscode,
  canUserRunSystemReset,
  isValidResetConfirmation,
} from '../../src/lib/system-reset';

test('verifyResetPasscode requires a configured server passcode', () => {
  assert.equal(verifyResetPasscode('100100', ''), false);
  assert.equal(verifyResetPasscode('123456', ' '), false);
  assert.equal(verifyResetPasscode(null, '123456'), false);
  assert.equal(verifyResetPasscode(123456, '123456'), false);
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

test('isValidResetConfirmation accepts the same RESET word in every locale', () => {
  assert.equal(isValidResetConfirmation('تصفير'), false);
  assert.equal(isValidResetConfirmation('ريسيت'), false);
  assert.equal(isValidResetConfirmation('RESET'), true);
  assert.equal(isValidResetConfirmation('reset'), true);
  assert.equal(isValidResetConfirmation('  RESET  '), true);

  assert.equal(isValidResetConfirmation('delete'), false);
  assert.equal(isValidResetConfirmation('100100'), false);
  assert.equal(isValidResetConfirmation(''), false);
  assert.equal(isValidResetConfirmation(null), false);
});
