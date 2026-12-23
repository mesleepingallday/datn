import { runKey, type RunDetailDto, type RunSummaryDto, type StopEstimateDto } from '@vr/core';
import { runPlace, vnTime } from './live-format';
import type { HereRow, Seg, StopRow, TimelineRow } from './timeline';

/**
 * Joins live data onto the static screens. Pure: no react-native import.
 */

/** `/live` runs by `SE1@2026-12-10`, to look up a result's live status. */
export function liveByRun(runs: readonly RunSummaryDto[]): Map<string, RunSummaryDto> {
  return new Map(runs.map((r) => [runKey(r.trainCode, r.serviceDate), r]));
}

/**
 * Fills the timeline's live slots from a run: `passed` for stops behind the train, `expected`
 * for stops ahead that run late (nothing when on time, so the list stays quiet), and a `here`
 * row where the train is between stops. `expectedLabel(null)` is the text for "cannot estimate".
 */
export function applyLive(
  rows: TimelineRow[],
  run: RunDetailDto | undefined,
  expectedLabel: (time: string | null) => string,
): TimelineRow[] {
  if (!run) return rows;
  const byStation = new Map(run.stops.map((s) => [s.stationCode, s]));
  const out: TimelineRow[] = rows.map((row) => {
    if (row.kind !== 'stop') return row;
    const est = byStation.get(row.stop.stationCode);
    if (!est) return row;
    const next: StopRow = { ...row, passed: est.passed };
    if (!est.passed && (est.delayMin !== 0 || est.expectedAt === null)) {
      next.expected = expectedLabel(est.expectedAt ? vnTime(est.expectedAt) || null : null);
    }
    return next;
  });

  if ((run.phase !== 'running' && run.phase !== 'stopped') || run.atStationCode !== null) return out;
  const place = runPlace(run);
  const at = out.findIndex((r) => r.kind === 'stop' && !r.passed);
  if (at === -1 || !place) return out;
  const insertAt = out[at - 1]?.kind === 'day' ? at - 1 : at;
  const target = out[at] as StopRow;
  const seg: Seg = target.above === 'none' ? 'idle' : target.above;
  const here: HereRow = { kind: 'here', key: 'here', place, seg };
  return [...out.slice(0, insertAt), here, ...out.slice(insertAt)];
}

/** The stop the passenger rides to (`to`), else the last stop of the run. */
export function arrivalStop(stops: readonly StopEstimateDto[], to?: string): StopEstimateDto | null {
  if (stops.length === 0) return null;
  return (to ? stops.find((s) => s.stationCode === to) : undefined) ?? stops[stops.length - 1]!;
}
