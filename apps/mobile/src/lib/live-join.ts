import { runKey, type RunDetailDto, type RunSummaryDto, type StopEstimateDto } from '@vr/core';
import type { TFunction } from 'i18next';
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
 * What a timeline row tells of its stop: the train is `here` (for a passenger who gets off), `one`
 * expected time next to the row's one timetable time, `both` for a row with an arrival and a
 * departure, or only the time it will `leave`. A null time cannot be estimated.
 */
export type StopTimes =
  | { kind: 'here' }
  | { kind: 'one'; time: string | null }
  | { kind: 'both'; arrive: string; leave: string }
  | { kind: 'leave'; time: string | null };

export function stopTimesText(t: TFunction, x: StopTimes): string {
  switch (x.kind) {
    case 'here':
      return t('train.atThisStation');
    case 'one':
      return x.time ? `${t('live.expected')} ${x.time}` : t('live.unknown');
    case 'both':
      return t('train.expectedBoth', { arrive: x.arrive, leave: x.leave });
    case 'leave':
      return x.time ? t('train.expectedLeave', { time: x.time }) : t('train.leaveUnknown');
  }
}

const timeOrNull = (iso: string | null): string | null => (iso ? vnTime(iso) || null : null);

/** The arrival times at a stop; an API from before they were given apart has one time per stop. */
export function arrivalTimes(stop: StopEstimateDto): { scheduled: string; expected: string | null } {
  return {
    scheduled: vnTime(stop.scheduledArriveAt ?? stop.scheduledAt),
    expected: timeOrNull(stop.expectedArriveAt ?? stop.expectedAt),
  };
}

function stopTimes(row: StopRow, est: StopEstimateDto, here: boolean): StopTimes | null {
  if (est.passed) return null;
  if (row.role === 'alight' && here) return { kind: 'here' };
  if (est.delayMin === 0 && est.expectedAt !== null) return null;
  if (row.role === 'alight') return { kind: 'one', time: arrivalTimes(est).expected };
  const leave = timeOrNull(est.expectedAt);
  if (row.arrival === null) return { kind: 'one', time: leave };
  if (here) return { kind: 'leave', time: leave };
  if (leave === null) return { kind: 'one', time: null };
  const arrive = timeOrNull(est.expectedArriveAt ?? null);
  return arrive === null ? { kind: 'leave', time: leave } : { kind: 'both', arrive, leave };
}

/**
 * Fills the timeline's live slots from a run: `passed` for stops behind the train, `expected`
 * for stops ahead that run late (nothing when on time, so the list stays quiet), and a `here`
 * row where the train is between stops.
 */
export function applyLive(
  rows: TimelineRow[],
  run: RunDetailDto | undefined,
  expectedLabel: (times: StopTimes) => string,
): TimelineRow[] {
  if (!run) return rows;
  const byStation = new Map(run.stops.map((s) => [s.stationCode, s]));
  const out: TimelineRow[] = rows.map((row) => {
    if (row.kind !== 'stop') return row;
    const est = byStation.get(row.stop.stationCode);
    if (!est) return row;
    const next: StopRow = { ...row, passed: est.passed };
    const times = stopTimes(row, est, run.atStationCode === est.stationCode);
    if (times) next.expected = expectedLabel(times);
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

/** The line about the passenger's arrival (at `to`, else the terminus); null once the run has arrived. */
export function arrivalText(
  t: TFunction,
  run: Pick<RunDetailDto, 'phase' | 'atStationCode' | 'stops'>,
  to: string | undefined,
  nameOf: (code: string) => string,
): string | null {
  const stop = arrivalStop(run.stops, to);
  if (!stop || run.phase === 'arrived') return null;
  const station = nameOf(stop.stationCode);
  if (run.atStationCode === stop.stationCode) return t('live.trainAt', { station });
  const { scheduled, expected } = arrivalTimes(stop);
  return expected ? t('live.arriveAt', { station, time: expected, scheduled }) : t('live.arriveAtUnknown', { station, scheduled });
}
