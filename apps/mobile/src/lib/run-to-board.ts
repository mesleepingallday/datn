import { addDays, isOperating, toInstant, vnToday, type LocalDate, type Train, type TrainRunsDto } from '@vr/core';

type Run = Pick<TrainRunsDto['runs'][number], 'serviceDate' | 'delayMin'>;

/**
 * The run to board at `from`, for a train opened without a date: the first one that has not left there at `now`,
 * a late one included. The server's own choice for such a train is the run that left its origin last, which has
 * often left `from` as well. Undefined when none leaves there up to tomorrow's run. `runs` are the server's, for their delays.
 */
export function runToBoard(
  train: Pick<Train, 'stops' | 'operatingDays'>,
  from: string,
  runs: readonly Run[],
  now: Date,
): LocalDate | undefined {
  const stop = train.stops.find((s) => s.stationCode === from);
  const leaves = stop?.depMin ?? stop?.arrMin ?? null;
  if (!stop || leaves === null) return undefined;
  const today = vnToday(now);
  for (let day = -stop.dayOffset - 1; day <= 1; day++) {
    const date = addDays(today, day);
    if (!isOperating(train.operatingDays, date)) continue;
    // A minute more: the delay is in whole minutes, and a train held at this very station has not left.
    const late = (runs.find((r) => r.serviceDate === date)?.delayMin ?? 0) + 1;
    if (toInstant(date, stop.dayOffset, leaves + late) > now) return date;
  }
  return undefined;
}

/** The service dates to choose from: the runs the server lists (out, or leaving within 12 hours) and the one shown. */
export function runChoices(runs: readonly Pick<Run, 'serviceDate'>[], shown: LocalDate | undefined): LocalDate[] {
  const dates = new Set(runs.map((r) => r.serviceDate));
  if (shown) dates.add(shown);
  return [...dates].sort();
}
