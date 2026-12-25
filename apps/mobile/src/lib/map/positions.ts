import { geoAtKm, positionAt, runKey, type LinePoint, type LiveSnapshotDto, type NetworkLineDto, type RunSummaryDto } from '@vr/core';

/** A run at the place it is drawn. `km` is on the run's own line. */
export type PlacedTrain = { key: string; run: RunSummaryDto; lat: number; lng: number; km: number };
type Lines = ReadonlyMap<string, NetworkLineDto>;

/** A new reading this far off or more is a jump; nearer, the dot moves there. */
const JUMP_KM = 3;
/** Less than this cannot be seen. */
const SAME_KM = 0.02;

// A track has up to 1,850 points and is read for every train every second; lines live for the session.
const tracks = new WeakMap<NetworkLineDto, LinePoint[]>();
function trackOf(lines: Lines, id: string): LinePoint[] | null {
  const line = lines.get(id);
  if (!line || line.track.length === 0) return null;
  let track = tracks.get(line);
  if (!track) {
    track = line.track.map(([lng, lat, km]) => ({ lat, lng, km }));
    tracks.set(line, track);
  }
  return track;
}

/** The moment a snapshot's positions are for; an old server sends only `now`. */
export function readAt(snapshot: LiveSnapshotDto): Date {
  return new Date(snapshot.at ?? snapshot.now);
}

/** Every run at `now`. Without a motion, or a line the app knows, it stays where the server put it. */
export function placeTrains(snapshot: LiveSnapshotDto, lines: Lines, now: Date): PlacedTrain[] {
  const asOf = readAt(snapshot);
  return snapshot.runs.map((run) => {
    const track = run.motion ? trackOf(lines, run.lineId) : null;
    const place = track ? positionAt(run, asOf, track, now) : { km: run.km, lat: run.lat, lng: run.lng };
    return { key: runKey(run.trainCode, run.serviceDate), run, ...place };
  });
}

/** By key, how many km each shown dot is from its new place, for those near enough to move there. */
export function corrections(shown: readonly PlacedTrain[], next: readonly PlacedTrain[], lines: Lines): Map<string, number> {
  const before = new Map(shown.map((t) => [t.key, t.km]));
  const off = new Map<string, number>();
  for (const t of next) {
    const km = (before.get(t.key) ?? t.km) - t.km;
    if (Math.abs(km) > SAME_KM && Math.abs(km) < JUMP_KM && trackOf(lines, t.run.lineId)) off.set(t.key, km);
  }
  return off;
}

/** The trains with `share` (1 to 0) of their correction still to go, along the track. */
export function moveBack(trains: PlacedTrain[], off: ReadonlyMap<string, number>, share: number, lines: Lines): PlacedTrain[] {
  return trains.map((t) => {
    const by = off.get(t.key);
    const track = by === undefined ? null : trackOf(lines, t.run.lineId);
    if (by === undefined || !track) return t;
    const km = t.km + by * share;
    return { ...t, km, ...geoAtKm(track, km) };
  });
}

/** `prev` itself when nothing in `next` differs, so that nothing is drawn again. */
export function keepIfSame(prev: PlacedTrain[], next: PlacedTrain[]): PlacedTrain[] {
  const same =
    prev.length === next.length &&
    prev.every((p, i) => {
      const n = next[i]!;
      return p.run === n.run && p.km === n.km && p.lat === n.lat && p.lng === n.lng;
    });
  return same ? prev : next;
}

const TICK_MS = 1000;
/** A correction by the server is worked off in this time, in steps small enough to look smooth. */
const GLIDE_MS = 1000;
const GLIDE_STEP_MS = 100;
/** How far the server's clock may be from where the snapshot says it should be: a slow answer, not a step. */
const CLOCK_SLACK_MS = 5000;

export type Tick = {
  /** The moment to place the trains at; null holds them where they are. */
  at: Date | null;
  /** How much of a correction is still to go, for `moveBack`. */
  share: number;
  /** When to look again. */
  delayMs: number;
};

/**
 * What to draw now. A demo clock can step by minutes at once: the snapshot says nothing about that
 * moment, so the trains wait for the next one.
 */
export function nextTick(p: {
  snapshot: LiveSnapshotDto;
  /** Local time the snapshot came. */
  receivedMs: number;
  /** Not drawn yet. */
  isNew: boolean;
  /** The server's clock now; null until it is known. */
  clock: { serverMs: number; speed: number } | null;
  localMs: number;
  /** Local time a correction began, if there is one. */
  glideFromMs: number | null;
}): Tick {
  const left = p.glideFromMs === null ? 0 : Math.max(0, 1 - (p.localMs - p.glideFromMs) / GLIDE_MS);
  const timing = { share: left, delayMs: left > 0 ? GLIDE_STEP_MS : TICK_MS };
  if (p.clock) {
    const { serverMs, speed } = p.clock;
    const expected = Date.parse(p.snapshot.now) + (p.localMs - p.receivedMs) * speed;
    if (Math.abs(serverMs - expected) <= CLOCK_SLACK_MS * Math.max(1, speed)) return { at: new Date(serverMs), ...timing };
  }
  return { at: p.isNew || !p.clock ? readAt(p.snapshot) : null, ...timing };
}

/** Whether an answer was already older than one poll when the tab was shown again. */
export function isStale(receivedMs: number, shownSinceMs: number, pollMs: number): boolean {
  return shownSinceMs - receivedMs > pollMs;
}
