/** One rail line's track from the OpenStreetMap graph, with its checks. */
import {
  buildPath,
  calibrateKm,
  cumulative,
  haversine,
  simplify,
  validateTrackQuality,
  type AnchorStation,
  type Graph,
  type LatLng,
  type LinePoint,
  type RawPath,
  type TrackReport,
} from './osm-track';

const TOLERANCE_M = 25;
const MIN_TURN_DEG = 150;
/** Headings are taken over this distance: switches put vertices a few metres apart. */
const HEADING_M = 50;
/** Sharp vertices closer than this along the path are one reversal. */
const SAME_REVERSAL_M = 200;
/** A train changes direction in the station yard, not at the platform's coordinates. */
const AT_STATION_M = 2000;

export type Reversal = LatLng & { degrees: number };

/** Heading in degrees, on a local flat projection. */
function heading(a: LatLng, b: LatLng): number {
  const dx = (b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180);
  return (Math.atan2(dx, b.lat - a.lat) * 180) / Math.PI;
}

/** Places where the path turns back on itself, which a railway only does at a dead end. */
export function findReversals(points: LatLng[]): Reversal[] {
  const s = cumulative(points);
  const found: (Reversal & { s: number })[] = [];
  let before = 0;
  let after = 0;
  for (let i = 1; i + 1 < points.length; i++) {
    while (before + 1 < i && s[i]! - s[before + 1]! >= HEADING_M) before++;
    while (after + 1 < points.length && (after <= i || s[after]! - s[i]! < HEADING_M)) after++;
    const p = points[i]!;
    const diff = Math.abs(heading(points[before]!, p) - heading(p, points[after]!));
    const degrees = Math.min(diff, 360 - diff);
    if (degrees <= MIN_TURN_DEG) continue;
    const last = found[found.length - 1];
    if (last && s[i]! - last.s < SAME_REVERSAL_M) {
      if (degrees > last.degrees) found[found.length - 1] = { ...p, degrees, s: s[i]! };
    } else {
      found.push({ ...p, degrees, s: s[i]! });
    }
  }
  return found.map(({ lat, lng, degrees }) => ({ lat, lng, degrees }));
}

export type LineTrack = {
  points: LinePoint[];
  errors: string[];
  report: TrackReport;
  reversals: (Reversal & { near: string; known: boolean })[];
  /** Stations the path goes past on another track than their nearest one. */
  passed: string[];
};

/**
 * The path through the stations. Those in `passing` do not steer it: they are anchored to the
 * nearest vertex between their neighbours, because their own nearest track is a siding.
 */
function route(graph: Graph, stations: AnchorStation[], passing: Set<string>): Pick<RawPath, 'points' | 'anchorIdx'> {
  const { points, anchorIdx: routed } = buildPath(
    graph,
    stations.filter((s) => !passing.has(s.code)),
  );
  const anchorIdx: number[] = [];
  let next = 0;
  for (const s of stations) {
    if (!passing.has(s.code)) {
      anchorIdx.push(routed[next++]!);
      continue;
    }
    let best = anchorIdx[anchorIdx.length - 1]! + 1;
    for (let i = best + 1; i < routed[next]!; i++) {
      if (haversine(points[i]!, s) < haversine(points[best]!, s)) best = i;
    }
    anchorIdx.push(best);
  }
  return { points, anchorIdx };
}

/** @param knownReversals stations where trains of the line really change direction */
export function buildLineTrack(graph: Graph, stations: AnchorStation[], knownReversals: string[] = []): LineTrack {
  const reversalsOf = (points: LatLng[]): LineTrack['reversals'] =>
    findReversals(points).map((r) => {
      const near = stations.reduce((a, b) => (haversine(r, b) < haversine(r, a) ? b : a));
      return { ...r, near: near.code, known: knownReversals.includes(near.code) && haversine(r, near) <= AT_STATION_M };
    });
  const canPass = new Set(stations.slice(1, -1).map((s) => s.code));
  const passing = new Set<string>();
  let raw = route(graph, stations, passing);
  let reversals = reversalsOf(raw.points);
  for (;;) {
    const snagged = reversals.filter((r) => !r.known && canPass.has(r.near) && !passing.has(r.near));
    if (snagged.length === 0) break;
    for (const r of snagged) passing.add(r.near);
    raw = route(graph, stations, passing);
    reversals = reversalsOf(raw.points);
  }
  const full = calibrateKm(
    raw.points,
    raw.anchorIdx,
    stations.map((s) => s.km),
  );
  const points = simplify(full, raw.anchorIdx, TOLERANCE_M);
  const report = validateTrackQuality({ full, stations, anchorIdx: raw.anchorIdx, output: points });
  const errors = [
    ...report.errors,
    ...reversals
      .filter((r) => !r.known)
      .map((r) => `turns back by ${r.degrees.toFixed(0)}° at ${r.lat.toFixed(5)}, ${r.lng.toFixed(5)}, near ${r.near}`),
  ];
  return { points, errors, report, reversals, passed: [...passing] };
}

/** The branch up to the junction, then exactly the main line's own points, on the branch's km. */
export function joinMainLine(branch: LinePoint[], junctionKm: number, main: LinePoint[], mainJunctionKm: number): LinePoint[] {
  return [
    ...branch.filter((p) => p.km <= junctionKm),
    ...main.filter((p) => p.km > mainJunctionKm).map((p) => ({ ...p, km: p.km - mainJunctionKm + junctionKm })),
  ];
}

export const straightTrack = (stations: AnchorStation[]): LinePoint[] =>
  stations.map(({ lat, lng, km }) => ({ lat, lng, km }));
