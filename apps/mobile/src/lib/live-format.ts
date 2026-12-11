import type { RunStatus } from '@vr/core';
import type { TFunction } from 'i18next';

export type Tone = 'ok' | 'warn' | 'danger' | 'muted';

export function statusTone(status: RunStatus): Tone {
  switch (status) {
    case 'on_time':
      return 'ok';
    case 'delayed':
      return 'warn';
    case 'stopped':
      return 'danger';
    default:
      return 'muted';
  }
}

/** `25` → `+25'`; empty for no delay. */
export function delayText(min: number): string {
  const m = Math.round(min);
  return m > 0 ? `+${m}'` : m < 0 ? `${m}'` : '';
}

/** Words for a run's status; `delayed` reads "Chậm N phút" with N floored at 1. */
export function statusLabel(t: TFunction, status: RunStatus, delayMin = 0): string {
  return status === 'delayed'
    ? t('live.status.delayed', { count: Math.max(1, Math.round(delayMin)) })
    : t(`live.status.${status}`);
}

const VN_OFFSET_MS = 7 * 3_600_000;
const pad = (n: number) => String(n).padStart(2, '0');

/** ISO instant → `HH:mm` in Vietnam time (UTC+7). Empty for an invalid instant. */
export function vnTime(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const d = new Date(t + VN_OFFSET_MS);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** `2026-12-10` → `10/12`. */
export function vnDayMonth(serviceDate: string): string {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(serviceDate);
  return m ? `${m[2]}/${m[1]}` : serviceDate;
}

/** Whole minutes from `fromIso` to `toIso` (rounded; negative when `toIso` is earlier). */
export function minutesBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 60_000);
}
