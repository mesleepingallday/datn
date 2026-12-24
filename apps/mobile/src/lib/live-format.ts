import { kmLabel, type IncidentUpdateDto, type RunBasis, type RunStatus } from '@vr/core';
import type { TFunction } from 'i18next';

export type Tone = 'ok' | 'warn' | 'danger' | 'muted';

/** `on_time` without any report about the run only means "as the timetable says". */
function scheduledOnly(status: RunStatus, basis: RunBasis | undefined): boolean {
  // An old server or a cached response has no basis: nobody is known to have reported.
  return status === 'on_time' && basis !== 'reported';
}

export function statusTone(status: RunStatus, basis?: RunBasis): Tone {
  if (scheduledOnly(status, basis)) return 'muted';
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
export function statusLabel(t: TFunction, status: RunStatus, delayMin = 0, basis?: RunBasis): string {
  if (scheduledOnly(status, basis)) return t('live.scheduled');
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

/** ISO instant → `HH:mm, dd/mm` in Vietnam time. Empty for an invalid instant. */
export function vnStamp(iso: string): string {
  const time = vnTime(iso);
  return time ? `${time}, ${vnDay(iso)}` : '';
}

/** ISO instant → its `dd/mm` in Vietnam. */
function vnDay(iso: string): string {
  return vnDayMonth(new Date(Date.parse(iso) + VN_OFFSET_MS).toISOString().slice(0, 10));
}

/** A point is `Km a`; a section is `Km a – Km b`, in line order. */
export function sectionLabel(km: number, kmEnd: number | null | undefined): string {
  return kmEnd == null || kmEnd === km ? kmLabel(km) : `${kmLabel(Math.min(km, kmEnd))} – ${kmLabel(Math.max(km, kmEnd))}`;
}

/** `dateOnly`: the source gave a day but no time of day. */
type NewsSource = Omit<NonNullable<IncidentUpdateDto['source']>, 'dateOnly'> & { dateOnly?: boolean | undefined };

/** The source line of a news update and the link it opens (https only); null without a source. */
export function newsSource(t: TFunction, source: NewsSource | null | undefined): { label: string; url: string | null } | null {
  if (!source) return null;
  const { name, url, publishedAt, dateOnly } = source;
  const stamp = publishedAt ? vnStamp(publishedAt) : '';
  const time = stamp && dateOnly ? vnDay(publishedAt!) : stamp;
  return {
    label: time ? t('incident.source', { name, time }) : t('incident.sourceNoTime', { name }),
    url: /^https:\/\//i.test(url) ? url : null,
  };
}
