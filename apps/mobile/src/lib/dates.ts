import type { LocalDate } from '@vr/core';

/**
 * Weekday names and date helpers on `YYYY-MM-DD` strings. Manual tables: Hermes' Intl is
 * unreliable for vi. Pure: no react-native import; dates are calendar days (UTC arithmetic).
 */
export const WEEKDAY_VI = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
export const WEEKDAY_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** Short names for the week strip. */
export const WEEKDAY_SHORT_VI = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
export const WEEKDAY_SHORT_EN = WEEKDAY_EN;
/** Full English names, for accessibility labels. */
export const WEEKDAY_LONG_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const pad = (n: number) => String(n).padStart(2, '0');

function toUtc(date: LocalDate): Date {
  return new Date(`${date}T00:00:00Z`);
}

/** The date `n` calendar days after `date`. */
export function addDays(date: LocalDate, n: number): LocalDate {
  const d = toUtc(date);
  d.setUTCDate(d.getUTCDate() + n);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** 0 = Sunday … 6 = Saturday. */
export function weekdayIndex(date: LocalDate): number {
  return toUtc(date).getUTCDay();
}

export type StripDay = {
  date: LocalDate;
  /** `T4` / `Wed`. */
  weekday: string;
  /** `02/12`. */
  dayMonth: string;
  /** `Thứ Tư, 02/12/2026` / `Wednesday, 02/12/2026`, for accessibility labels. */
  label: string;
};

/** `count` consecutive days from `start`, for the week strip (14 by default). */
export function stripDays(start: LocalDate, lang: string, count = 14): StripDay[] {
  const vi = lang === 'vi';
  return Array.from({ length: count }, (_, i) => {
    const date = addDays(start, i);
    const w = weekdayIndex(date);
    const [y, m, d] = date.split('-');
    return {
      date,
      weekday: (vi ? WEEKDAY_SHORT_VI : WEEKDAY_SHORT_EN)[w]!,
      dayMonth: `${d}/${m}`,
      label: `${(vi ? WEEKDAY_VI : WEEKDAY_LONG_EN)[w]}, ${d}/${m}/${y}`,
    };
  });
}
