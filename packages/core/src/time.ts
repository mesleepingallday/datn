/**
 * Vietnam schedule time model. See docs/adr/0001-schedule-time-model.md.
 *
 * All local times are Asia/Ho_Chi_Minh, a fixed UTC+7 with no DST, so plain
 * offset arithmetic on UTC is exact and no timezone library is needed.
 */

/** A VN calendar date, `YYYY-MM-DD`. */
export type LocalDate = string;

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const MS_PER_MINUTE = 60 * 1000;
const LOCAL_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Midnight UTC of the calendar day `date`, as epoch ms. */
function utcMidnight(date: LocalDate): number {
  const match = LOCAL_DATE.exec(date);
  if (!match) throw new RangeError(`Invalid LocalDate: ${date}`);
  const [, y, m, d] = match;
  return Date.UTC(Number(y), Number(m) - 1, Number(d));
}

/** Whether `s` is a real calendar date written `YYYY-MM-DD` (rejects `2026-02-30`). */
export function isValidLocalDate(s: string): boolean {
  const match = LOCAL_DATE.exec(s);
  if (!match) return false;
  const ms = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return formatUtcDay(ms) === s;
}

/** Formats the UTC calendar day of an epoch ms value as `YYYY-MM-DD`. */
function formatUtcDay(ms: number): LocalDate {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(date: LocalDate, n: number): LocalDate {
  return formatUtcDay(utcMidnight(date) + n * 24 * 60 * MS_PER_MINUTE);
}

/**
 * The UTC instant of a stop time: `minutes` past VN local midnight on
 * `serviceDate + dayOffset`.
 */
export function toInstant(serviceDate: LocalDate, dayOffset: number, minutes: number): Date {
  const localMs = utcMidnight(addDays(serviceDate, dayOffset)) + minutes * MS_PER_MINUTE;
  return new Date(localMs - VN_OFFSET_MS);
}

/** An instant as VN wall-clock time, `YYYY-MM-DD HH:mm` (Asia/Ho_Chi_Minh). */
export function formatVnLocal(d: Date): string {
  return new Date(d.getTime() + VN_OFFSET_MS).toISOString().slice(0, 16).replace('T', ' ');
}

/** Today's VN calendar date at `now` (default: the current time). */
export function vnToday(now: Date = new Date()): LocalDate {
  return formatUtcDay(now.getTime() + VN_OFFSET_MS);
}

/**
 * Whether a train runs on `date`. `operatingDays` is a 7-bit mask with
 * bit 0 = Monday ... bit 6 = Sunday; `127` means daily.
 */
export function isOperating(operatingDays: number, date: LocalDate): boolean {
  const mondayIndex = (new Date(utcMidnight(date)).getUTCDay() + 6) % 7;
  return ((operatingDays >> mondayIndex) & 1) === 1;
}
