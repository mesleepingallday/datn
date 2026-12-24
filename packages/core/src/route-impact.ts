/**
 * Which runs an incident concerns. A scenario's operations feed names the runs
 * it stops. News names a place on the line and rarely a train, so for news it
 * is every run that still had the place ahead of it when the news came out.
 * News is about the North–South line; the km of the other lines are not its km.
 */
import type { FeedEnv } from './feed';
import { candidateServiceDates, runState, type RunInput } from './live';
import { runKey, type Incident, type RunEvent } from './live-types';
import { MAIN_LINE_ID } from './network';
import type { FeedItem } from './notices';
import type { Train } from './schedule';
import type { LocalDate } from './time';

/** News concerns the runs that leave less than 24 h after it: morning news matters to the evening trains. */
const NEWS_AHEAD_MS = 24 * 3_600_000 - 1;

type RunRef = { trainCode: string; serviceDate: LocalDate };

/**
 * The runs of known trains that a stop report in `items` ties to the
 * incident, deduplicated, in the order of their first such report.
 */
export function runsStoppedBy(items: readonly FeedItem[], incidentId: string, trains: ReadonlyMap<string, Train>): RunRef[] {
  const runs = new Map<string, RunRef>();
  for (const h of items) {
    if (h.kind !== 'run' || h.event.kind !== 'stop' || h.event.incidentId !== incidentId || !trains.has(h.trainCode)) continue;
    const key = runKey(h.trainCode, h.serviceDate);
    if (!runs.has(key)) runs.set(key, { trainCode: h.trainCode, serviceDate: h.serviceDate });
  }
  return [...runs.values()];
}

/**
 * Whether the run has to pass the incident: its route crosses the place, it was
 * not beyond it when the incident was announced (with the reports known then),
 * and it is not at its terminus at `now`. Later positions do not count: they
 * follow the timetable, which the incident may have made wrong.
 */
export function facesIncident(input: RunInput, incident: Incident, now: Date): boolean {
  const start = incident.km;
  const end = incident.kmEnd ?? start;
  const then = runState(input, incident.announcedAt);
  const origin = then.stops[0]?.km ?? 0;
  const terminus = then.stops[then.stops.length - 1]?.km ?? 0;
  const from = Math.max(start, Math.min(origin, terminus));
  const to = Math.min(end, Math.max(origin, terminus));
  // A route that only touches the end of a section does not enter it.
  if (start === end ? from > to : from >= to) return false;
  if (then.phase !== 'not_started' && !(then.direction === 'south' ? then.km < end : then.km > start)) return false;
  return runState(input, now).phase !== 'arrived';
}

/**
 * The runs the incident concerns at `now`. Scenario: those it stopped. News:
 * the runs on the North–South line not yet arrived that leave less than 24 h
 * after `now` and face it, by train and then date; none once it has expired.
 * Reports in `items` after `now` do not count for news.
 */
export function affectedRuns(items: readonly FeedItem[], incident: Incident, env: FeedEnv, now: Date): RunRef[] {
  if (incident.origin !== 'news') return runsStoppedBy(items, incident.id, env.trains);
  if (incident.expiresAt && incident.expiresAt.getTime() <= now.getTime()) return [];

  const eventsByRun = new Map<string, RunEvent[]>();
  for (const h of items) {
    if (h.kind !== 'run') continue;
    const key = runKey(h.trainCode, h.serviceDate);
    const events = eventsByRun.get(key);
    if (events) events.push(h.event);
    else eventsByRun.set(key, [h.event]);
  }
  const trains = [...env.trains.values()].filter((train) => train.lineId === MAIN_LINE_ID);
  return trains.flatMap((train) =>
    candidateServiceDates(train, now, NEWS_AHEAD_MS)
      .filter((serviceDate) => {
        const events = eventsByRun.get(runKey(train.code, serviceDate)) ?? [];
        return facesIncident({ train, serviceDate, line: env.lineOf(train), events }, incident, now);
      })
      .map((serviceDate) => ({ trainCode: train.code, serviceDate })),
  );
}
