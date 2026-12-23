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
