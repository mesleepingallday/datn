/**
 * A train code as stored: "se-1" -> "SE1". The railway's own pages write HĐ
 * codes with the Icelandic Ð (U+00D0), which looks the same as Đ (U+0110).
 */
export function normalizeTrainCode(code: string): string {
  return code
    .normalize('NFC')
    .replace(/[\s\p{Pd}]+/gu, '')
    .toUpperCase()
    .replace(/\u00d0/g, '\u0110');
}

/** Lowercase, strip Vietnamese diacritics, đ -> d. Used for accent-insensitive search. */
export function normalizeVi(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .trim();
}
