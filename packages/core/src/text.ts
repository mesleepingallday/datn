/** Lowercase, strip Vietnamese diacritics, đ -> d. Used for accent-insensitive search. */
export function normalizeVi(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .trim();
}
