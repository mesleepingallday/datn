/**
 * Width of the fixed slot a time sits in. Be Vietnam Pro has no tabular digits, so `07:05` and
 * `11:11` differ in width; a slot of about 3.2 em (the widest `HH:mm`) keeps columns aligned, and
 * `—` (no time) fits the same slot. An estimate's `~` gets its own gutter so the digits still line up.
 * Pure: no react-native import.
 */
export const TIME_EM = 3.2;
export const TILDE_EM = 0.6;

/**
 * - `fontSize`: the variant's size in dp.
 * - `fontScale`: the OS font scale (`useWindowDimensions().fontScale`), capped by `maxScale` (the
 *   Text's `maxFontSizeMultiplier`, where the glyphs stop growing too) and never below 1.
 * - `tilde`: also reserve the `~` gutter.
 */
export function timeSlotWidth(
  fontSize: number,
  fontScale: number,
  opts: { maxScale?: number; tilde?: boolean } = {},
): number {
  const scale = Math.max(1, Math.min(fontScale || 1, opts.maxScale ?? Infinity));
  return Math.ceil(fontSize * scale * (TIME_EM + (opts.tilde ? TILDE_EM : 0)));
}
