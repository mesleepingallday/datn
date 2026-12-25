import { vnToday, type LiveSnapshotDto } from '@vr/core';
import { vnDayMonth, vnTime } from '../live-format';

/** The time slider's sums. Pure: no react-native import. A moment is a `Date`, null for now. */

const MIN = 60_000;
/** How far the slider goes from now, both ways. */
export const RANGE_MS = 12 * 60 * MIN;
/** The slider stands on whole steps of the clock: 19:05, not 19:03. */
export const STEP_MS = 5 * MIN;
const PAGE_MS = 60 * MIN;
/** The server answers for 24 h from its now; a little less, for the way there and a fast demo clock. */
const ASKABLE_MS = 24 * 60 * MIN - 10 * MIN;

/** The whole step nearest to `ms` inside the range; null for now, when `ms` or that step is within half a step of it. */
function stepAt(ms: number, nowMs: number): Date | null {
  const step = Math.min(
    Math.floor((nowMs + RANGE_MS) / STEP_MS),
    Math.max(Math.ceil((nowMs - RANGE_MS) / STEP_MS), Math.round(ms / STEP_MS)),
  );
  const isNow = (x: number) => Math.abs(x - nowMs) < STEP_MS / 2;
  return isNow(ms) || isNow(step * STEP_MS) ? null : new Date(step * STEP_MS);
}

/** The moment at `share` (0 to 1) of the track. */
export function momentAt(share: number, now: Date): Date | null {
  return stepAt(now.getTime() + (share * 2 - 1) * RANGE_MS, now.getTime());
}

/** Where on the track (0 to 1) `at` is; the clock may have left it behind. */
export function shareOf(at: Date | null, now: Date): number {
  if (!at) return 0.5;
  return Math.min(1, Math.max(0, 0.5 + (at.getTime() - now.getTime()) / (2 * RANGE_MS)));
}

/** `byMs` further from `at`, as far as the range goes. */
export function stepBy(at: Date | null, byMs: number, now: Date): Date | null {
  const from = (at ?? now).getTime();
  const next = stepAt(from + byMs, now.getTime());
  // Behind the start of the range a step back would lead forward, to that start.
  return (next ?? now).getTime() > from === byMs > 0 ? next : at;
}

/** What a key does to the slider: a step in ms, or back to now. */
export function keyMove(key: string): number | 'now' | null {
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowDown':
      return -STEP_MS;
    case 'ArrowRight':
    case 'ArrowUp':
      return STEP_MS;
    case 'PageDown':
      return -PAGE_MS;
    case 'PageUp':
      return PAGE_MS;
    case 'Home':
      return 'now';
    default:
      return null;
  }
}

/** Whether the server would answer for `at`: not once its clock has gone on too far, or to another day. */
export function canAsk(at: Date, now: Date): boolean {
  return Math.abs(at.getTime() - now.getTime()) < ASKABLE_MS;
}

/** "19:05, 24/12", in Vietnam's time. */
export function momentText(at: Date): string {
  return `${vnTime(at.toISOString())}, ${vnDayMonth(vnToday(at))}`;
}

/** Now, or how far the answer for the chosen moment is. */
export type TravelPhase = 'now' | 'loading' | 'ready' | 'failed';

/** `asked`: the moment the query is for, null while the slider still moves. */
export function travelPhase(p: { at: Date | null; asked: Date | null; hasData: boolean; isError: boolean }): TravelPhase {
  if (!p.at) return 'now';
  if (!p.asked) return 'loading';
  // An error beside data: asking again failed, and what is there may be out of date.
  return p.isError ? 'failed' : p.hasData ? 'ready' : 'loading';
}

/** Whether a snapshot is of a moment still to come: worked out from what is known now. */
export function isForecast({ now, at }: Pick<LiveSnapshotDto, 'now' | 'at'>): boolean {
  return Date.parse(at) > Date.parse(now);
}

/** Whether the clock has reached the moment of a forecast: what the server says of it now is no longer one. */
export function hasCome(snapshot: Pick<LiveSnapshotDto, 'now' | 'at'>, now: Date): boolean {
  return isForecast(snapshot) && now.getTime() >= Date.parse(snapshot.at);
}
