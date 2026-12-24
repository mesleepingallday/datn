/** RFC 2606 reserves `.invalid`: a phone-only account's placeholder email can never receive mail. */
export const PHONE_EMAIL_DOMAIN = 'phone.invalid';

/** Whether an address is the placeholder of a phone-only account, which nobody may see and no mail may go to. */
export const isPlaceholderEmail = (email: string): boolean => email.toLowerCase().endsWith(`@${PHONE_EMAIL_DOMAIN}`);

/**
 * Vietnamese mobile number to E.164 (`+84XXXXXXXXX`), or null.
 * Accepts a leading 0, 84 or +84 and spaces, dots and dashes. The first digit after the
 * country code is 3, 5, 7, 8 or 9, followed by exactly 8 more digits.
 */
export function normalizeVnPhone(input: string): string | null {
  const compact = input.trim().replace(/[\s.-]/g, '');
  if (!/^\+?\d+$/.test(compact)) return null;
  let national: string;
  if (compact.startsWith('+84')) national = compact.slice(3);
  else if (compact.startsWith('+')) return null;
  else if (compact.startsWith('84')) national = compact.slice(2);
  else if (compact.startsWith('0')) national = compact.slice(1);
  else return null;
  return /^[35789]\d{8}$/.test(national) ? `+84${national}` : null;
}

/** "+84912345678" -> "0912 345 678". Anything that is not a +84 mobile number is returned as given. */
export function formatVnPhone(e164: string): string {
  const m = /^\+84([35789]\d{2})(\d{3})(\d{3})$/.exec(e164);
  return m ? `0${m[1]} ${m[2]} ${m[3]}` : e164;
}

/**
 * Whether what was typed names the account to delete: its email, in any letter case, or, only if it has none,
 * its phone number in any form `normalizeVnPhone` reads. `phone` is E.164.
 */
export function confirmsAccount(typed: string, { email, phone }: { email: string | null; phone: string | null }): boolean {
  if (email !== null) return typed.trim().toLowerCase() === email.toLowerCase();
  return phone !== null && normalizeVnPhone(typed) === phone;
}

/** "nguyen@gmail.com" -> "ng•••@gmail.com". Without an "@", returned as given. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at < 1) return email;
  const local = email.slice(0, at);
  const keep = local.length > 2 ? 2 : 1;
  return `${local.slice(0, keep)}•••${email.slice(at)}`;
}
