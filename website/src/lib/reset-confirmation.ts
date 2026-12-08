export const RESET_CONFIRMATION_WORD = 'RESET';

export function isValidResetConfirmation(input: unknown): boolean {
  return typeof input === 'string' && input.trim().toUpperCase() === RESET_CONFIRMATION_WORD;
}
