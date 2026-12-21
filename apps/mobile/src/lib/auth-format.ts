/** Small pure helpers for the sign-in screens: input checks and display formats. */

/** A deliberately loose check (one @, a dot in the domain, no spaces): the server and the mail itself are the real test. */
export function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

export function cleanEmail(value: string): string {
  return value.trim().toLowerCase();
}

export const MIN_PASSWORD = 8;

/** Code countdown as m:ss ("0:59"). */
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Seconds left of a countdown that started at `startedAt` and lasts `total` seconds. */
export function secondsLeft(startedAt: number, now: number, total: number): number {
  return Math.max(0, Math.ceil(total - (now - startedAt) / 1000));
}

/** Initials for an avatar: first letters of the first and last word ("Nguyễn Văn Hải" gives "NH"). */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  const first = words[0]!;
  const last = words.length > 1 ? words[words.length - 1]! : '';
  return (Array.from(first)[0]! + (last ? Array.from(last)[0]! : '')).toLocaleUpperCase('vi');
}
