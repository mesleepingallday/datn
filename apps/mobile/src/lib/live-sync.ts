import type { NoticeDto } from '@vr/core';

/** No stream event (heartbeats come every 15 s) for this long means the connection is dead. */
export const WATCHDOG_MS = 30_000;

export function watchdogExpired(lastEventMs: number, nowMs: number, timeoutMs: number = WATCHDOG_MS): boolean {
  return nowMs - lastEventMs > timeoutMs;
}

/** A server time reading taken at local time `localMs`; server time runs `speed`× local time, and stands still at 0. */
export type ClockSample = { serverMs: number; localMs: number; speed: number };

export function clockSample(serverIso: string, speed: number, localMs: number): ClockSample | null {
  const serverMs = Date.parse(serverIso);
  if (Number.isNaN(serverMs)) return null;
  return {
    serverMs,
    localMs,
    speed: Number.isFinite(speed) && speed >= 0 ? speed : 1,
  };
}

/** Server "now" (ms) at local time `localMs`, extrapolated from the sample. */
export function serverNowMs(s: ClockSample, localMs: number): number {
  return Math.round(s.serverMs + (localMs - s.localMs) * s.speed);
}

/** Notices up to `since` (server time) have been handled, in this epoch. */
export type NoticeCursor = { since: string; epoch: string };

/**
 * The cursor to use once the server's epoch is known. A missing cursor, or one
 * from another epoch (the demo clock was reset), restarts at server now.
 */
export function syncCursor(
  cursor: NoticeCursor | null,
  epoch: string,
  serverNowIso: string,
): { cursor: NoticeCursor; epochChanged: boolean } {
  if (cursor && cursor.epoch === epoch) return { cursor, epochChanged: false };
  return {
    cursor: { since: serverNowIso, epoch },
    epochChanged: cursor !== null,
  };
}

/**
 * What a server reading's epoch means: null when it carries none. An empty epoch is a real one (no
 * scenario), so a demo reset counts as a change and the alerts shown so far are cleared.
 */
export function epochStep(
  epoch: string | undefined,
  prev: string | null,
  cursor: NoticeCursor | null,
  serverNowIso: string,
): { cursor: NoticeCursor; changed: boolean } | null {
  if (epoch === undefined) return null;
  const s = syncCursor(cursor, epoch, serverNowIso);
  return { cursor: s.cursor, changed: s.epochChanged || (prev !== null && prev !== epoch) };
}

/** Moves the cursor to `atIso` if that is later; otherwise returns it unchanged. */
export function advanceCursor(cursor: NoticeCursor, atIso: string): NoticeCursor {
  const at = Date.parse(atIso);
  if (Number.isNaN(at) || at <= Date.parse(cursor.since)) return cursor;
  return { ...cursor, since: atIso };
}

/** Notices not in `seen` and not repeated in the list, oldest first. Does not modify `seen`. */
export function freshNotices(seen: ReadonlySet<string>, notices: readonly NoticeDto[]): NoticeDto[] {
  const ids = new Set(seen);
  const out: NoticeDto[] = [];
  for (const x of notices) {
    if (ids.has(x.id)) continue;
    ids.add(x.id);
    out.push(x);
  }
  return out.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}
