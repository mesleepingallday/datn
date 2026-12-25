/**
 * A run's position between two readings, for a map that moves trains more
 * often than it asks the server. Estimates from the timetable, not GPS.
 */
import { geoAtKm } from './line';
import type { LinePoint, RunMotionDto } from './live-types';

export type Moving = { km: number; motion: RunMotionDto | null };

/** Where a run is at `now`, from a reading taken at `asOf`: linear to `motion.toKm`, then it waits there. */
export function kmAtTime(run: Moving, asOf: Date, now: Date): number {
  const from = asOf.getTime();
  const t = now.getTime();
  if (!run.motion || t <= from) return run.km;
  const { toKm, toAt } = run.motion;
  const until = Date.parse(toAt);
  if (t >= until) return toKm;
  return run.km + ((toKm - run.km) * (t - from)) / (until - from);
}

/** `kmAtTime` with its point on `track`, the track of the run's line. */
export function positionAt(run: Moving, asOf: Date, track: LinePoint[], now: Date): { km: number; lat: number; lng: number } {
  const km = kmAtTime(run, asOf, now);
  return { km, ...geoAtKm(track, km) };
}
