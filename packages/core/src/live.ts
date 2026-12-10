/**
 * Live run state from the timetable plus the operations feed
 * (docs/adr/0003-live-status-simulated-feed.md). Pure: shared by the API and the app.
 *
 * Model: a run's *schedule time* τ maps to a position. Each stop sits at its
 * station's line km at its timetable time (departure; arrival at the terminus)
 * and km is linear in τ between stops (there is no dwell data).
 */
import {
  DELAYED_FROM_MIN,
  type Incident,
  type RunEvent,
  type RunPhase,
  type RunState,
  type RunStatus,
  type StationRef,
  type StopEstimate,
} from './live-types';
import type { NetworkStation } from './network';
import type { Train } from './schedule';
import { toInstant, type LocalDate } from './time';

const MIN = 60_000;

export type RunInput = {
  train: Train;
  serviceDate: LocalDate;
  /** The line in km order, as `lineOrder` returns it. */
  line: NetworkStation[];
  /** The run's feed reports, in any order; those after `now` are ignored. */
  events: RunEvent[];
  /** Incidents by id, for resume estimates and stages. */
  incidents?: ReadonlyMap<string, Incident>;
};

/** A line station on the run's route at its schedule time (epoch ms). */
type Point = { code: string; km: number; t: number };

type Schedule = {
  /** The train's stops in travel order. */
  stops: Point[];
  /** Every line station from origin to terminus in travel order, stations run through included. */
  points: Point[];
  direction: 'south' | 'north';
};

function scheduleOf(train: Train, serviceDate: LocalDate, line: NetworkStation[]): Schedule {
  const kmByCode = new Map(line.map((s) => [s.code, s.km]));
  const stops = train.stops.map((stop): Point => {
    const km = kmByCode.get(stop.stationCode);
    if (km === undefined) throw new RangeError(`${train.code}: station ${stop.stationCode} is not on the line`);
    const minutes = stop.depMin ?? stop.arrMin;
    if (minutes === null) throw new RangeError(`${train.code}: stop ${stop.stationCode} has no time`);
    return { code: stop.stationCode, km, t: toInstant(serviceDate, stop.dayOffset, minutes).getTime() };
  });
  const first = stops[0];
  const last = stops[stops.length - 1];
  if (!first || !last) throw new RangeError(`${train.code}: no stops`);
  const direction = last.km > first.km ? 'south' : 'north';

  const points: Point[] = [];
  stops.forEach((a, i) => {
    points.push(a);
    const b = stops[i + 1];
    if (!b) return;
    const through = line
      .filter((s) => (s.km - a.km) * (b.km - s.km) > 0)
      .sort((x, y) => (direction === 'south' ? x.km - y.km : y.km - x.km));
    for (const s of through) {
      points.push({ code: s.code, km: s.km, t: Math.round(a.t + ((b.t - a.t) * (s.km - a.km)) / (b.km - a.km)) });
    }
  });
  return { stops, points, direction };
}

/** Line km at schedule time `tau`: the origin before departure, the terminus after arrival. */
function kmAt(stops: Point[], tau: number): number {
  const first = stops[0] as Point;
  const last = stops[stops.length - 1] as Point;
  if (tau <= first.t) return first.km;
  if (tau >= last.t) return last.km;
  for (let i = 1; i < stops.length; i++) {
    const b = stops[i] as Point;
    if (tau < b.t) {
      const a = stops[i - 1] as Point;
      return a.km + ((b.km - a.km) * (tau - a.t)) / (b.t - a.t);
    }
  }
  return last.km;
}

const ref = (p: Point | undefined): StationRef | null => (p ? { code: p.code, km: p.km } : null);

/** prev/next/at among the route's line stations. */
function locate(points: Point[], phase: RunPhase, tau: number): Pick<RunState, 'prev' | 'next' | 'atStationCode'> {
  if (phase === 'arrived') return { prev: ref(points[points.length - 1]), next: null, atStationCode: null };
  if (phase === 'not_started') return { prev: null, next: ref(points[0]), atStationCode: null };
  let prev: Point | undefined;
  let next: Point | undefined;
  let at: Point | undefined;
  for (const p of points) {
    if (p.t < tau) prev = p;
    else if (p.t === tau) at = p;
    else if (!next) next = p;
  }
  return { prev: ref(prev), next: ref(next), atStationCode: at?.code ?? null };
}

function statusOf(phase: RunPhase, delayMin: number): RunStatus {
  if (phase !== 'running') return phase;
  return delayMin >= DELAYED_FROM_MIN ? 'delayed' : 'on_time';
}

/** Where the run is at `now` and how late, with expected times at its stops. */
export function runState(input: RunInput, now: Date): RunState {
  const { stops, points, direction } = scheduleOf(input.train, input.serviceDate, input.line);
  const first = stops[0] as Point;
  const last = stops[stops.length - 1] as Point;
  const tau = now.getTime();

  const phase: RunPhase = tau < first.t ? 'not_started' : tau >= last.t ? 'arrived' : 'running';
  const isLast = (i: number) => i === stops.length - 1;
  const estimates = stops.map(
    (s, i): StopEstimate => ({
      stationCode: s.code,
      km: s.km,
      scheduledAt: new Date(s.t),
      expectedAt: new Date(s.t),
      notBefore: null,
      delayMin: 0,
      passed: phase === 'arrived' || (phase !== 'not_started' && !isLast(i) && tau > s.t),
    }),
  );
  const delayMin = 0;

  return {
    trainCode: input.train.code,
    serviceDate: input.serviceDate,
    phase,
    status: statusOf(phase, delayMin),
    delayMin,
    km: kmAt(stops, tau),
    direction,
    ...locate(points, phase, tau),
    nextStop: estimates.find((e) => !e.passed) ?? null,
    stoppedSince: null,
    expectedResumeAt: null,
    incidentIds: [],
    stops: estimates,
    lastReportAt: null,
  };
}
