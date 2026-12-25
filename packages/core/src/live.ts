/**
 * Live run state from the timetable plus the operations feed
 * (docs/adr/0003-live-status-simulated-feed.md). Pure: shared by the API and the app.
 *
 * Model: a run's *schedule time* τ maps to a position. A run stands at a stop's
 * line km from its arrival to its departure (one instant when the timetable has
 * only one of them) and km is linear in τ between stops. The feed moves
 * τ against the clock: running with delay d, τ = t − d; stopped, τ is frozen
 * and the delay grows with the clock.
 */
import {
  DELAYED_FROM_MIN,
  type Incident,
  type IncidentStage,
  type RunEvent,
  type RunPhase,
  type RunState,
  type RunStatus,
  type StationRef,
  type StopEstimate,
} from './live-types';
import type { NetworkStation } from './network';
import type { Train } from './schedule';
import { addDays, isOperating, toInstant, vnToday, type LocalDate } from './time';

const MIN = 60_000;
const HOUR = 60 * MIN;

export type RunInput = {
  train: Train;
  serviceDate: LocalDate;
  /** The train's line in increasing km. */
  line: NetworkStation[];
  /** The run's feed reports, in any order; those after `now` are ignored. */
  events: RunEvent[];
  /** Incidents by id, for resume estimates and stages. */
  incidents?: ReadonlyMap<string, Incident>;
};

/**
 * A line station on the run's route with its schedule times (epoch ms): `t` when
 * it leaves (arrives, at the terminus), `arr` when it arrives, `t` if unknown.
 */
type Point = { code: string; km: number; arr: number; t: number };

type Schedule = {
  /** The train's stops in travel order. */
  stops: Point[];
  /** Every line station from origin to terminus in travel order, stations run through included. */
  points: Point[];
  direction: 'south' | 'north';
};

/** The schedule time at `km` on the leg from `a` to `b`, rounded to the ms. */
function timeOnLeg(a: Point, b: Point, km: number): number {
  return Math.round(a.t + ((b.arr - a.t) * (km - a.km)) / (b.km - a.km));
}

function scheduleOf(train: Train, serviceDate: LocalDate, line: NetworkStation[]): Schedule {
  const kmByCode = new Map(line.map((s) => [s.code, s.km]));
  const stops = train.stops.map((stop): Point => {
    const km = kmByCode.get(stop.stationCode);
    if (km === undefined) throw new RangeError(`${train.code}: station ${stop.stationCode} is not on the line`);
    const minutes = stop.depMin ?? stop.arrMin;
    if (minutes === null) throw new RangeError(`${train.code}: stop ${stop.stationCode} has no time`);
    const at = (min: number) => toInstant(serviceDate, stop.dayOffset, min).getTime();
    return { code: stop.stationCode, km, arr: at(stop.arrMin ?? minutes), t: at(minutes) };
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
      const t = timeOnLeg(a, b, s.km);
      points.push({ code: s.code, km: s.km, arr: t, t });
    }
  });
  return { stops, points, direction };
}

/** The schedule time the run gets to line km `km` (its arrival at a stop), null when km is off the route. */
function scheduleTimeAt(stops: Point[], km: number): number | null {
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1] as Point;
    const b = stops[i] as Point;
    if (a.km !== b.km && (km - a.km) * (b.km - km) >= 0) return timeOnLeg(a, b, km);
  }
  return null;
}

/**
 * Line km at schedule time `tau`, and the km it is heading for with the schedule
 * time there: the origin before departure, the terminus after arrival, and a
 * station's own km while standing there.
 */
function placeAt(stops: Point[], tau: number): { km: number; toKm: number; until: number } {
  const first = stops[0] as Point;
  const last = stops[stops.length - 1] as Point;
  if (tau < first.t) return { km: first.km, toKm: first.km, until: first.t };
  for (let i = 1; i < stops.length; i++) {
    const b = stops[i] as Point;
    if (tau < b.arr) {
      const a = stops[i - 1] as Point;
      return { km: a.km + ((b.km - a.km) * (tau - a.t)) / (b.arr - a.t), toKm: b.km, until: b.arr };
    }
    if (tau < b.t) return { km: b.km, toKm: b.km, until: b.t };
  }
  return { km: last.km, toKm: last.km, until: last.t };
}

// ------------------------------------------------------------ delay timeline
// Shared with notices.ts (not part of the package API).

/** A feed estimate (epoch ms) and when it was given. */
export type Stamp = { value: number; asOf: number };

export type OpenStop = {
  /** When the stop was reported. */
  at: number;
  /** When stopped time starts to count as delay: the report, or the due departure for a run held before it. */
  from: number;
  /** The delay when it stopped (ms). */
  d0: number;
  /** The frozen schedule time. */
  tau: number;
  incidentId: string | null;
  /** The latest resume estimate from the run's own stop reports. */
  own: Stamp | null;
};

/** τ moved to `to` with delay `d` in force (a run of the clock, or a jump on a report). */
type Move = { to: number; d: number };

/** A run's delay timeline, folded over its reports in time order. */
export type Timeline = { d: number; open: OpenStop | null; tau: number; moves: Move[] };

export function startTimeline(): Timeline {
  return { d: 0, open: null, tau: -Infinity, moves: [] };
}

function moveTo(tl: Timeline, to: number): void {
  tl.tau = to;
  tl.moves.push({ to, d: tl.d });
}

/** Runs the clock to `t`: τ follows unless the run is stopped. */
function advance(tl: Timeline, t: number): void {
  if (!tl.open) moveTo(tl, t - tl.d);
}

/**
 * Applies one report, after every report before it; false when it is ignored:
 * any report once the run has arrived, a delay while stopped, a resume with no
 * stop. A stop while stopped is news about the same stop (its incident and
 * estimate), not a new stop. `departAt`/`arriveAt`: the scheduled ends (ms).
 */
export function applyEvent(tl: Timeline, e: RunEvent, departAt: number, arriveAt: number): boolean {
  const at = e.at.getTime();
  advance(tl, at);
  if (tl.tau >= arriveAt) return false;
  switch (e.kind) {
    case 'delay':
      if (tl.open) return false;
      tl.d = Math.max(0, e.delayMin) * MIN;
      moveTo(tl, at - tl.d);
      return true;
    case 'stop': {
      const own = e.expectedResumeAt ? { value: e.expectedResumeAt.getTime(), asOf: at } : null;
      if (tl.open) {
        if (e.incidentId !== null) tl.open.incidentId = e.incidentId;
        if (own) tl.open.own = own;
      } else {
        // Held before departure, stopped time only counts once the run is due to leave.
        tl.open = { at, from: Math.max(at, departAt + tl.d), d0: tl.d, tau: tl.tau, incidentId: e.incidentId, own };
      }
      return true;
    }
    case 'resume':
      if (!tl.open) return false;
      tl.d = tl.open.d0 + Math.max(0, at - tl.open.from);
      tl.open = null;
      moveTo(tl, at - tl.d);
      return true;
  }
}

/** The delay (ms) at `t`, after the timeline's last report. */
function delayAt(tl: Timeline, t: number): number {
  return tl.open ? tl.open.d0 + Math.max(0, t - tl.open.from) : tl.d;
}

/**
 * The most recent of a stop's own estimate and its incident's; null when there
 * is none or it is already earlier than `now` (an estimate that has gone by).
 */
export function resumeEstimate(own: Stamp | null, incident: Stamp | null, now: number): number | null {
  const latest = !own ? incident : !incident ? own : incident.asOf > own.asOf ? incident : own;
  return latest !== null && latest.value >= now ? latest.value : null;
}

/** The incident's latest clear estimate visible at `now`. */
function clearEstimate(incident: Incident | undefined, now: number): Stamp | null {
  let best: Stamp | null = null;
  for (const u of incident?.updates ?? []) {
    const asOf = u.at.getTime();
    if (asOf > now || u.expectedClearAt === null) continue;
    if (!best || asOf >= best.asOf) best = { value: u.expectedClearAt.getTime(), asOf };
  }
  return best;
}

/** The incident's stage after its updates visible at `now`, undefined if none. */
function stageAt(incident: Incident | undefined, now: number): IncidentStage | undefined {
  let best: { stage: IncidentStage; at: number } | undefined;
  for (const u of incident?.updates ?? []) {
    const at = u.at.getTime();
    if (at <= now && (!best || at >= best.at)) best = { stage: u.stage, at };
  }
  return best?.stage;
}

/**
 * The delay in force when τ last went past `t` (`reach`: got to it), or null
 * when τ is not past it at the end of the timeline.
 */
function crossedWith(moves: Move[], t: number, reach: boolean): number | null {
  let tau = -Infinity;
  let d: number | null = null;
  for (const m of moves) {
    const was = reach ? tau >= t : tau > t;
    const is = reach ? m.to >= t : m.to > t;
    if (is && !was) d = m.d;
    else if (!is) d = null;
    tau = m.to;
  }
  return d;
}

/** The run's reports up to `now` folded into its timeline, the clock run to `now`. */
function replay(events: RunEvent[], now: number, departAt: number, arriveAt: number): { tl: Timeline; applied: RunEvent[] } {
  const tl = startTimeline();
  const applied: RunEvent[] = [];
  const visible = events.filter((e) => e.at.getTime() <= now).sort((a, b) => a.at.getTime() - b.at.getTime());
  for (const e of visible) if (applyEvent(tl, e, departAt, arriveAt)) applied.push(e);
  advance(tl, now);
  return { tl, applied };
}

const wholeMinutes = (ms: number): number => Math.max(0, Math.round(ms / MIN));

// ------------------------------------------------------------ run state

const ref = (p: Point | undefined): StationRef | null => (p ? { code: p.code, km: p.km } : null);

/** prev/next/at among the route's line stations. */
function locate(
  points: Point[],
  phase: RunPhase,
  tau: number,
  heldAtOrigin: boolean,
): Pick<RunState, 'prev' | 'next' | 'atStationCode'> {
  if (phase === 'arrived') return { prev: ref(points[points.length - 1]), next: null, atStationCode: null };
  if (phase === 'not_started') {
    return heldAtOrigin
      ? { prev: null, next: ref(points[1]), atStationCode: points[0]?.code ?? null }
      : { prev: null, next: ref(points[0]), atStationCode: null };
  }
  let prev: Point | undefined;
  let next: Point | undefined;
  let at: Point | undefined;
  for (const p of points) {
    if (p.t < tau) prev = p;
    else if (p.arr <= tau) at = p;
    else if (!next) next = p;
  }
  return { prev: ref(prev), next: ref(next), atStationCode: at?.code ?? null };
}

function statusOf(phase: RunPhase, delayMin: number): RunStatus {
  if (phase !== 'running') return phase;
  return delayMin >= DELAYED_FROM_MIN ? 'delayed' : 'on_time';
}

/**
 * Where the run is at `now` and how late, with times at its stops: when each
 * passed stop was passed (its schedule time plus the delay in force then), and
 * the expected time at each stop ahead.
 */
export function runState(input: RunInput, now: Date): RunState {
  const { stops, points, direction } = scheduleOf(input.train, input.serviceDate, input.line);
  const first = stops[0] as Point;
  const last = stops[stops.length - 1] as Point;
  const t = now.getTime();
  const { tl, applied } = replay(input.events, t, first.t, last.t);
  const { open, tau } = tl;

  const heldAtOrigin = open !== null && open.tau < first.t;
  const phase: RunPhase =
    heldAtOrigin || (!open && tau < first.t) ? 'not_started' : tau >= last.t ? 'arrived' : open ? 'stopped' : 'running';
  const incident = open?.incidentId ? input.incidents?.get(open.incidentId) : undefined;
  const resumeAt = open ? resumeEstimate(open.own, clearEstimate(incident, t), t) : null;
  const delayMs = delayAt(tl, t);
  const { km, toKm, until } = placeAt(stops, tau);

  const isLast = (i: number) => i === stops.length - 1;
  /** The expected time of schedule time `at`, still ahead of the run. */
  const ahead = (at: number): { expectedAt: number | null; notBefore: number | null } => {
    if (!open) return { expectedAt: at + tl.d, notBefore: null };
    if (resumeAt !== null) return { expectedAt: at + open.d0 + Math.max(0, resumeAt - open.from), notBefore: null };
    return { expectedAt: null, notBefore: at + open.d0 + Math.max(0, t - open.from) };
  };
  const estimates = stops.map((s, i): StopEstimate => {
    // A stop is passed once the run is strictly beyond it; the terminus once arrived.
    const passed = phase === 'arrived' || (phase !== 'not_started' && !isLast(i) && tau > s.t);
    const { expectedAt, notBefore } = passed
      ? { expectedAt: s.t + (crossedWith(tl.moves, s.t, isLast(i)) ?? delayMs), notBefore: null }
      : ahead(s.t);
    // One time for both at the origin and where no arrival is published.
    const ownArrival = i > 0 && s.arr !== s.t;
    // A run that got there has arrived: a hold at the station does not move its arrival.
    const arrivedWith = ownArrival && phase !== 'not_started' ? crossedWith(tl.moves, s.arr, true) : null;
    const arrival = !ownArrival
      ? { expectedAt, notBefore }
      : arrivedWith !== null
        ? { expectedAt: s.arr + arrivedWith, notBefore: null }
        : ahead(s.arr);
    return {
      stationCode: s.code,
      km: s.km,
      scheduledAt: new Date(s.t),
      expectedAt: expectedAt === null ? null : new Date(expectedAt),
      notBefore: notBefore === null ? null : new Date(notBefore),
      scheduledArriveAt: new Date(ownArrival ? s.arr : s.t),
      expectedArriveAt: arrival.expectedAt === null ? null : new Date(arrival.expectedAt),
      arriveNotBefore: arrival.notBefore === null ? null : new Date(arrival.notBefore),
      delayMin: wholeMinutes((expectedAt ?? notBefore ?? s.t) - s.t),
      passed,
    };
  });
  // Once arrived no report applies, so this is also the delay it arrived with.
  const delayMin = wholeMinutes(delayMs);

  const stoppedBy = new Set(applied.flatMap((e) => (e.kind === 'stop' && e.incidentId !== null ? [e.incidentId] : [])));
  const lastReport = applied[applied.length - 1];
  return {
    trainCode: input.train.code,
    serviceDate: input.serviceDate,
    phase,
    status: statusOf(phase, delayMin),
    delayMin,
    km,
    motion: phase === 'running' ? { toKm, toAt: new Date(until + tl.d) } : null,
    direction,
    ...locate(points, phase, tau, heldAtOrigin),
    nextStop: estimates.find((e) => !e.passed) ?? null,
    stoppedSince: open ? new Date(open.at) : null,
    expectedResumeAt: resumeAt === null ? null : new Date(resumeAt),
    incidentIds: [...stoppedBy].filter((id) => stageAt(input.incidents?.get(id), t) !== 'normal'),
    stops: estimates,
    lastReportAt: lastReport ? new Date(lastReport.at.getTime()) : null,
  };
}

/** Whether the run is out on the line: running or stopped. */
export function isOnLine(state: RunState): boolean {
  return state.phase === 'running' || state.phase === 'stopped';
}

/**
 * VN service dates whose run of `train` could be on the line at `now` or leave
 * within `aheadMs` (12 h, at most 24 h), allowing up to 24 h of delay: operating
 * dates D, oldest first, with scheduled departure − ahead ≤ now ≤ scheduled arrival + 24 h. D ranges
 * from today − (max day offset + 1) to tomorrow (a run leaving before noon
 * tomorrow is within 12 h this evening). Callers compute `runState` and filter.
 */
export function candidateServiceDates(train: Train, now: Date, aheadMs = 12 * HOUR): LocalDate[] {
  const first = train.stops[0];
  const last = train.stops[train.stops.length - 1];
  const departMin = first?.depMin ?? first?.arrMin ?? null;
  const arriveMin = last?.arrMin ?? last?.depMin ?? null;
  if (!first || !last || departMin === null || arriveMin === null) return [];

  const t = now.getTime();
  const today = vnToday(now);
  const lookback = Math.max(...train.stops.map((s) => s.dayOffset)) + 1;
  const dates: LocalDate[] = [];
  for (let k = -lookback; k <= 1; k++) {
    const date = addDays(today, k);
    if (!isOperating(train.operatingDays, date)) continue;
    const departAt = toInstant(date, first.dayOffset, departMin).getTime();
    const arriveAt = toInstant(date, last.dayOffset, arriveMin).getTime();
    if (departAt - aheadMs <= t && t <= arriveAt + 24 * HOUR) dates.push(date);
  }
  return dates;
}

/**
 * When the run gets to line km `km` under its delay timeline: the time it got
 * there if it has, else the expected time (the delay in force; while stopped,
 * after the resume estimate). Null when km is off the route, or while the run
 * is stopped short of it with no current estimate. Without `now`, every report
 * counts and no estimate is treated as gone by.
 */
export function timeAtKm(input: RunInput, km: number, now?: Date): Date | null {
  const { stops } = scheduleOf(input.train, input.serviceDate, input.line);
  const target = scheduleTimeAt(stops, km);
  if (target === null) return null;
  const first = stops[0] as Point;
  const last = stops[stops.length - 1] as Point;
  const until = now ? now.getTime() : Infinity;
  const { tl } = replay(input.events, until, first.t, last.t);

  const reachedWith = crossedWith(tl.moves, target, true);
  if (reachedWith !== null) return new Date(target + reachedWith);
  const { open } = tl;
  if (!open) return new Date(target + tl.d);
  const incident = open.incidentId ? input.incidents?.get(open.incidentId) : undefined;
  const resumeAt = resumeEstimate(open.own, clearEstimate(incident, until), now ? until : -Infinity);
  return resumeAt === null ? null : new Date(target + open.d0 + Math.max(0, resumeAt - open.from));
}
