/** Normalize for comparison only. Keep the original phone number for display and editing. */
export function normalizeSearch(input: string): string {
  return input
    .replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15))
    .replace(/[\u061c\u200e\u200f]/g, '')
    .trim().replace(/\s+/g, ' ').toLowerCase();
}

export function phoneSearchKey(input: string): string {
  const value = normalizeSearch(input);
  if (!/^[+\d ().\-/]+$/.test(value)) return '';
  const digits = value.replace(/\D/g, '');
  // Egyptian international prefixes replace the local trunk zero.
  if (/^(?:0020|20)0?1\d/.test(digits) || /^(?:\+20|0020)/.test(value)) {
    return digits.replace(/^(?:0020|20)0?(?=\d)/, '0');
  }
  return /^1[0125]\d{8}$/.test(digits) ? '0' + digits : digits;
}

export function matchesPhone(phone: string | null | undefined, query: string): boolean {
  const key = phoneSearchKey(query);
  return Boolean(key && phone && phoneSearchKey(phone).includes(key));
}
