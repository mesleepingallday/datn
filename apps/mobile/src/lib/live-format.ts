import type { RunStatus, RunSummaryDto } from '@vr/core';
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

/** Where a run is, in the words a passenger can be shown: codes, to be named by `placeLabel`. */
export type Place =
  | { kind: 'km'; label: string }
  | { kind: 'station'; code: string }
  | { kind: 'section'; a: string; b: string };

/** The km marker; on a line without markers the station or section instead. Null when neither is known. */
export function runPlace(run: Pick<RunSummaryDto, 'kmLabel' | 'prev' | 'next' | 'atStationCode'>): Place | null {
  if (run.kmLabel) return { kind: 'km', label: run.kmLabel };
  if (run.atStationCode) return { kind: 'station', code: run.atStationCode };
  if (!run.prev) return null;
  // Past the last station there is no next one: the train has arrived there.
  return run.next ? { kind: 'section', a: run.prev.code, b: run.next.code } : { kind: 'station', code: run.prev.code };
}

/** `Km 765+200`, "tại ga Bình Thuận" or "giữa Bình Thuận và Suối Kiết", for the middle of a sentence. */
export function placeLabel(t: TFunction, place: Place, nameOf: (code: string) => string): string {
  switch (place.kind) {
    case 'km':
      return place.label;
    case 'station':
      return t('live.atStation', { name: nameOf(place.code) });
    case 'section':
      return t('live.between', { a: nameOf(place.a), b: nameOf(place.b) });
  }
}

/** The same text as a heading. */
export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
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

/** The day and month of a run the page picked itself (no `service` asked for), when it is not today's. */
export function unaskedDate(serviceDate: string, service: string | undefined, today: string): string | null {
  return service === undefined && serviceDate !== today ? vnDayMonth(serviceDate) : null;
}

/** Whole minutes from `fromIso` to `toIso` (rounded; negative when `toIso` is earlier). */
export function minutesBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 60_000);
}
