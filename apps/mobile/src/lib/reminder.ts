import { DELAYED_FROM_MIN, type RunDetailDto, type StopEstimateDto } from '@vr/core';
import { followKey, type Follow } from './follows';
import { vnTime } from './live-format';
import { alertTag, type Alert, type AlertOpts } from './notify';

/** How long before the train leaves their station a passenger is told to pack and go. */
export const REMIND_BEFORE_MIN = 45;

/** An open app reminds this much before the phone's own alarm would, and takes the alarm back. */
export const EARLY_MS = 5_000;

/** Where the passenger gets on: the station they chose, else the run's first. Nobody boards at the last. */
export function boardingStop(stops: readonly StopEstimateDto[], fromCode?: string): StopEstimateDto | undefined {
  return stops.slice(0, -1).find((s) => s.stationCode === fromCode) ?? stops[0];
}

export type Reminder =
  /** The train has left the station. */
  | { state: 'left' }
  /** Nobody knows yet when it will. */
  | { state: 'unknown' }
  /** `at` is when to remind, in server ms. */
  | { state: 'wait' | 'due'; at: number; alert: Alert };

/** The boarding reminder of a followed run, as things stand at `now` (server time). */
export function reminderFor(
  follow: Follow,
  run: Pick<RunDetailDto, 'stops'>,
  { now, t, stationName }: Pick<AlertOpts, 'now' | 't' | 'stationName'>,
): Reminder {
  const stop = boardingStop(run.stops, follow.fromCode);
  if (!stop || stop.passed) return { state: 'left' };
  if (stop.expectedAt === null) return { state: 'unknown' };
  const leaves = Date.parse(stop.expectedAt);
  if (leaves <= now.getTime()) return { state: 'left' };

  const at = leaves - REMIND_BEFORE_MIN * 60_000;
  const { trainCode, serviceDate } = follow;
  const slot = { runKey: followKey(follow), reminder: true } as const;
  const alert: Alert = {
    ...slot,
    id: alertTag(slot),
    // The clock time and not "in 45 minutes": the phone may deliver this late.
    title: t('notify.remindTitle', { train: trainCode, station: stationName(stop.stationCode), time: vnTime(stop.expectedAt) }),
    body: stop.delayMin >= DELAYED_FROM_MIN ? t('notify.remindLate', { min: String(stop.delayMin) }) : t('notify.remindBody', {}),
    trainCode,
    serviceDate,
  };
  return { state: now.getTime() >= at - EARLY_MS ? 'due' : 'wait', at, alert };
}
