import { WEEKDAY_EN, WEEKDAY_VI } from './dates';

/** The weekday tables now live in `dates.ts`; re-exported until T11 deletes this file. */
export { WEEKDAY_EN, WEEKDAY_VI };
const GLYPHS = 'ABCDEFGHKLMNPRSTU0123456789';

const pad = (n: number) => String(n).padStart(2, '0');

/** 24-hour clock for the departure board, e.g. `07:05`. */
export function formatBoardClock(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Board date, e.g. `Thứ Tư, 02/12` (vi) or `Wed, 02/12` (en). Manual table: Hermes Intl is unreliable for vi. */
export function formatBoardDate(d: Date, lang: string): string {
  const names = lang === 'vi' ? WEEKDAY_VI : WEEKDAY_EN;
  return `${names[d.getDay()]}, ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
}

/**
 * One split-flap frame: the first `progress` (0..1) share of characters is settled, the rest shows random glyphs.
 * Spaces are always kept so the layout does not jump.
 */
export function scrambleFrame(final: string, progress: number, rand: () => number = Math.random): string {
  const chars = Array.from(final);
  const settled = Math.floor(chars.length * Math.min(1, Math.max(0, progress)));
  return chars
    .map((c, i) => (i < settled || c === ' ' ? c : GLYPHS[Math.floor(rand() * GLYPHS.length)]))
    .join('');
}
