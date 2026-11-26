import type { LocalDate, Stop } from '@vr/core';

const DASH = '—';
const pad = (n: number) => String(n).padStart(2, '0');

/** Minutes past midnight as `HH:mm`; null as an em dash. */
export function formatMinutes(min: number | null): string {
  if (min === null) return DASH;
  return `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;
}

export function stopTimes(stop: Stop): { arr: string; dep: string } {
  return { arr: formatMinutes(stop.arrMin), dep: formatMinutes(stop.depMin) };
}

export function durationParts(min: number): { hours: number; minutes: number } {
  return { hours: Math.floor(min / 60), minutes: min % 60 };
}

/** Splits a VN wall-clock `YYYY-MM-DD HH:mm` string. */
export function splitLocal(local: string): { date: LocalDate; time: string } {
  const [date = '', time = ''] = local.split(' ');
  return { date, time };
}

/** `YYYY-MM-DD` as `DD/MM/YYYY`. */
export function formatDate(date: LocalDate): string {
  const [y, m, d] = date.split('-');
  return `${d}/${m}/${y}`;
}

/** Whole calendar days from `from` to `to`. */
export function dayDiff(from: LocalDate, to: LocalDate): number {
  const ms = (d: LocalDate) => Date.parse(`${d}T00:00:00Z`);
  return Math.round((ms(to) - ms(from)) / 86_400_000);
}
