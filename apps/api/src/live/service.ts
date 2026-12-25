/**
 * Live status read model (docs/adr/0003-live-status-simulated-feed.md).
 *
 * Static data (trains, the rail lines and their tracks) is loaded once per
 * service, and again after `reloadStatics`. Every answer is computed from the
 * operations feed visible at `now()`: only rows with `at <= now` (incidents:
 * `announced_at <= now`), so stage, active flag, clear estimates, affected runs
 * and notices never depend on rows written ahead of time. The epoch is the one
 * exception (see `storedScenarioId`).
 */
import {
  addDays,
  candidateServiceDates,
  geoAtKm,
  isOnLine,
  isOperating,
  kmLabel,
  MAIN_LINE_ID,
  noticesFromFeed,
  runsStoppedBy,
  runState,
  sectionAt,
  vnToday,
  type ClockDto,
  type FeedItem,
  type Incident,
  type IncidentDetailDto,
  type IncidentSummaryDto,
  type LinePoint,
  type LiveSnapshotDto,
  type LocalDate,
  type NetworkDto,
  type NetworkLine,
  type NetworkStation,
  type NoticeDto,
  type RailLine,
  type RunDetailDto,
  type RunEvent,
  type RunState,
  type RunSummaryDto,
  type StopEstimate,
  type StopEstimateDto,
  type Train,
  type TrainRunsDto,
} from '@vr/core';
import {
  listNetworkLines,
  listTrains,
  storedScenarioId,
  visibleIncidents,
  visibleIncidentUpdates,
  visibleRunEvents,
  type Db,
} from '@vr/db';
import type { DemoClock } from '../clock';
import { normalizeTrainCode, type ServiceResult } from '../services';
import { placeableTrains } from './placeable';

export type LiveServiceOptions = {
  /** The single time source of every read. */
  now: () => Date;
  /** For `demo` and `speed`; without one the clock is real time at speed 1. */
  clock?: DemoClock | null;
};

/** A rail line with the stations its trains call at. */
type Line = NetworkLine & { track: LinePoint[] };

type Statics = {
  /** Those that can be placed on their line (`placeableTrains`). */
  trains: Train[];
  byCode: Map<string, Train>;
  lines: Map<string, Line>;
  /** The North–South line: incidents are on it only. */
  main: Line;
  /** `line` of `/network`: the main line's stations that the synced timetable calls at. */
  northSouth: NetworkStation[];
};

/** `/live?at=` looks at most this far from now. */
const LOOK_MS = 24 * 60 * 60 * 1000;

/** The feed visible at one instant. */
type Feed = {
  at: Date;
  items: FeedItem[];
  incidents: Incident[];
  incidentsById: Map<string, Incident>;
  eventsByRun: Map<string, RunEvent[]>;
};

const ok = <T>(value: T): ServiceResult<T> => ({ ok: true, value });
const fail = <T>(code: string, message: string): ServiceResult<T> => ({ ok: false, code, message });
const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);
const roundTo = (digits: number) => (n: number) => Math.round(n * 10 ** digits) / 10 ** digits;
const roundKm = roundTo(3);
const roundDegrees = roundTo(5);
const runKeyOf = (code: string, date: string) => `${code}@${date}`;

/** No reopening is expected once the line is open, nor an estimate that has gone by. */
function currentClearAt(incident: Incident, stage: string, now: Date): Date | null {
  if (stage === 'reopened' || stage === 'normal') return null;
  let clear: Date | null = null;
  for (const u of incident.updates) if (u.expectedClearAt) clear = u.expectedClearAt;
  return clear && clear.getTime() >= now.getTime() ? clear : null;
}

/** Scheduled times name a run; its status and delay say how it is doing. Every run has stops. */
const departAt = (r: RunState): string => r.stops[0]!.scheduledAt.toISOString();
const arriveAt = (r: RunState): string => r.stops[r.stops.length - 1]!.scheduledAt.toISOString();

function stopDto(s: StopEstimate): StopEstimateDto {
  return {
    stationCode: s.stationCode,
    km: s.km,
    scheduledAt: s.scheduledAt.toISOString(),
    expectedAt: iso(s.expectedAt),
    notBefore: iso(s.notBefore),
    scheduledArriveAt: s.scheduledArriveAt.toISOString(),
    expectedArriveAt: iso(s.expectedArriveAt),
    arriveNotBefore: iso(s.arriveNotBefore),
    delayMin: s.delayMin,
    passed: s.passed,
  };
}

/** The stations of `line` where one of `trains` stops. */
function servedBy(trains: Train[], line: NetworkLine): NetworkStation[] {
  const codes = new Set(trains.filter((t) => t.lineId === line.id).flatMap((t) => t.stops.map((x) => x.stationCode)));
  return line.stations.filter((x) => codes.has(x.code));
}

export type LiveService = ReturnType<typeof createLiveService>;

export function createLiveService(db: Db, opts: LiveServiceOptions) {
  const { now, clock = null } = opts;

  let statics: Promise<Statics> | null = null;
  function loadStatics(): Promise<Statics> {
    if (statics) return statics;
    const loading = (async () => {
      const [stored, synced, all] = await Promise.all([
        listTrains(db),
        listTrains(db, { source: 'thongnhat' }),
        listNetworkLines(db),
      ]);
      const trains = placeableTrains(stored, all);
      const lines = new Map(all.map((line): [string, Line] => [line.id, { ...line, stations: servedBy(trains, line) }]));
      const main = lines.get(MAIN_LINE_ID);
      if (!main) throw new Error(`No rail line ${MAIN_LINE_ID} in the database`);
      return { trains, byCode: new Map(trains.map((t) => [t.code, t])), lines, main, northSouth: servedBy(synced, main) };
    })().catch((err: unknown) => {
      if (statics === loading) statics = null; // retry on the next request
      throw err;
    });
    statics = loading;
    return loading;
  }

  async function loadFeed(at: Date): Promise<Feed> {
    const [events, incidents, updates] = await Promise.all([
      visibleRunEvents(db, at),
      visibleIncidents(db, at),
      visibleIncidentUpdates(db, at),
    ]);
    const incidentsById = new Map(incidents.map((i) => [i.id, i]));
    const items: FeedItem[] = [];
    for (const u of updates) {
      const incident = incidentsById.get(u.incidentId);
      if (incident) items.push({ id: `u${u.id}`, at: u.update.at, kind: 'incident', incident, update: u.update });
    }
    const eventsByRun = new Map<string, RunEvent[]>();
    for (const e of events) {
      // A stop never names an incident before it is announced.
      const event: RunEvent =
        e.event.kind === 'stop' && e.event.incidentId !== null && !incidentsById.has(e.event.incidentId)
          ? { ...e.event, incidentId: null }
          : e.event;
      items.push({ id: `e${e.id}`, at: event.at, kind: 'run', trainCode: e.trainCode, serviceDate: e.serviceDate, event });
      const key = runKeyOf(e.trainCode, e.serviceDate);
      eventsByRun.set(key, [...(eventsByRun.get(key) ?? []), event]);
    }
    return { at, items, incidents, incidentsById, eventsByRun };
  }

  function lineOf(s: Statics, train: Train): Line {
    const line = s.lines.get(train.lineId);
    if (!line) throw new Error(`${train.code}: no rail line ${train.lineId}`);
    return line;
  }

  const kmText = (line: Line, km: number): string | null => (line.kmMarkers ? kmLabel(km) : null);

  /**
   * The run at `at`, from what `feed` knows. When `at` is after the feed, a
   * stopped run is taken to move again at its current resume estimate.
   */
  function stateOf(s: Statics, feed: Feed, train: Train, serviceDate: LocalDate, at: Date = feed.at): RunState {
    const input = {
      train,
      serviceDate,
      line: lineOf(s, train).stations,
      events: feed.eventsByRun.get(runKeyOf(train.code, serviceDate)) ?? [],
      incidents: feed.incidentsById,
    };
    if (at > feed.at && input.events.length > 0) {
      const resumeAt = runState(input, feed.at).expectedResumeAt;
      if (resumeAt && resumeAt <= at) input.events = [...input.events, { kind: 'resume', at: resumeAt }];
    }
    return runState(input, at);
  }

  function summary(s: Statics, train: Train, st: RunState): RunSummaryDto {
    const line = lineOf(s, train);
    const { lat, lng } = geoAtKm(line.track, st.km);
    return {
      trainCode: st.trainCode,
      serviceDate: st.serviceDate,
      lineId: line.id,
      originCode: train.stops[0]?.stationCode ?? '',
      terminusCode: train.stops[train.stops.length - 1]?.stationCode ?? '',
      departAt: departAt(st),
      phase: st.phase,
      status: st.status,
      delayMin: st.delayMin,
      km: roundKm(st.km),
      kmLabel: kmText(line, st.km),
      lat,
      lng,
      motion: st.motion && { toKm: roundKm(st.motion.toKm), toAt: st.motion.toAt.toISOString() },
      direction: st.direction,
      prev: st.prev,
      next: st.next,
      atStationCode: st.atStationCode,
      nextStop: st.nextStop ? stopDto(st.nextStop) : null,
      // From stop events, which loadFeed cleared of incidents not yet announced.
      incidentIds: st.incidentIds,
    };
  }

  function incidentSummary(s: Statics, feed: Feed, incident: Incident): IncidentSummaryDto {
    const last = incident.updates[incident.updates.length - 1];
    const stage = last?.stage ?? 'announced';
    const { lat, lng } = geoAtKm(s.main.track, incident.km);
    const { prev, next } = sectionAt(s.main.stations, incident.km);
    const clear = currentClearAt(incident, stage, feed.at);
    return {
      id: incident.id,
      kind: incident.kind,
      stage,
      active: stage !== 'normal',
      km: incident.km,
      kmLabel: kmLabel(incident.km),
      kmEnd: incident.kmEnd,
      lat,
      lng,
      prevStationCode: prev.code,
      nextStationCode: next.code,
      titleVi: incident.titleVi,
      titleEn: incident.titleEn,
      placeVi: incident.placeVi,
      placeEn: incident.placeEn,
      announcedAt: incident.announcedAt.toISOString(),
      updatedAt: (last?.at ?? incident.announcedAt).toISOString(),
      expectedClearAt: iso(clear),
      affected: runsStoppedBy(feed.items, incident.id, s.byCode),
    };
  }

  /** Newest announced first. */
  const incidentList = (s: Statics, feed: Feed, active?: boolean): IncidentSummaryDto[] =>
    [...feed.incidents]
      .reverse()
      .map((i) => incidentSummary(s, feed, i))
      .filter((i) => !active || i.active);

  /** Candidate runs of `train` at `at`, oldest service date first. */
  const candidates = (s: Statics, feed: Feed, train: Train, at: Date = feed.at): RunState[] =>
    candidateServiceDates(train, at).map((d) => stateOf(s, feed, train, d, at));

  /**
   * Explicit dates accepted by `trainLive`: days the train runs, from today
   * minus (its largest day offset + 1) to tomorrow, the window
   * `candidateServiceDates` scans.
   */
  function inRange(train: Train, date: LocalDate, at: Date): boolean {
    const today = vnToday(at);
    const lookback = Math.max(...train.stops.map((x) => x.dayOffset)) + 1;
    return date >= addDays(today, -lookback) && date <= addDays(today, 1) && isOperating(train.operatingDays, date);
  }

  /**
   * The run shown when no date is given: the run on the line that departed
   * most recently (what a passenger asking about "SE1" means), else the next
   * departure, else the run that arrived last.
   */
  function defaultRun(runs: RunState[]): RunState | undefined {
    return (
      [...runs].reverse().find(isOnLine) ??
      runs.find((r) => r.phase === 'not_started') ??
      [...runs].reverse().find((r) => r.phase === 'arrived')
    );
  }

  async function epoch(): Promise<string> {
    return (await storedScenarioId(db)) ?? '';
  }

  return {
    epoch,

    /** Call after the timetable changed: the next read loads it again. A load in progress serves only its own readers. */
    reloadStatics(): void {
      statics = null;
    },

    async clock(): Promise<ClockDto> {
      return { now: now().toISOString(), demo: clock?.demo ?? false, speed: clock?.speed ?? 1, epoch: await epoch() };
    },

    async network(): Promise<NetworkDto> {
      const s = await loadStatics();
      return {
        line: s.northSouth,
        track: s.main.track.map((p) => [p.lng, p.lat]),
        lines: [...s.lines.values()].map((line) => ({
          ...line,
          track: line.track.map((p) => [roundDegrees(p.lng), roundDegrees(p.lat), roundKm(p.km)]),
        })),
      };
    },

    /** The line's names and how its km are shown. */
    async railLine(id: string): Promise<RailLine | undefined> {
      return (await loadStatics()).lines.get(id);
    },

    /** Every run on the line now, or at `at`, without any feed row the clock has not reached. */
    async snapshot(at?: Date): Promise<ServiceResult<LiveSnapshotDto>> {
      const s = await loadStatics();
      const current = now();
      const shown = at ?? current;
      if (Math.abs(shown.getTime() - current.getTime()) > LOOK_MS) {
        return fail('TIME_OUT_OF_RANGE', 'at must be within 24 hours of now');
      }
      const feed = await loadFeed(shown < current ? shown : current);
      const runs = s.trains.flatMap((t) =>
        candidates(s, feed, t, shown)
          .filter(isOnLine)
          .map((st) => summary(s, t, st)),
      );
      return ok({
        now: current.toISOString(),
        at: shown.toISOString(),
        demo: clock?.demo ?? false,
        runs,
        incidents: incidentList(s, feed, true),
      });
    },

    async trainRuns(code: string): Promise<ServiceResult<TrainRunsDto>> {
      const s = await loadStatics();
      const train = s.byCode.get(normalizeTrainCode(code));
      if (!train) return fail('TRAIN_NOT_FOUND', 'Train not found');
      const feed = await loadFeed(now());
      const runs = candidates(s, feed, train);
      const next = runs.find((r) => r.phase === 'not_started');
      return ok({
        trainCode: train.code,
        runs: runs
          .filter((r) => isOnLine(r) || r === next)
          .map((r) => ({
            serviceDate: r.serviceDate,
            phase: r.phase,
            status: r.status,
            delayMin: r.delayMin,
            departAt: departAt(r),
            arriveAt: arriveAt(r),
          })),
      });
    },

    async trainLive(code: string, date?: LocalDate): Promise<ServiceResult<RunDetailDto>> {
      const s = await loadStatics();
      const train = s.byCode.get(normalizeTrainCode(code));
      if (!train) return fail('TRAIN_NOT_FOUND', 'Train not found');
      const feed = await loadFeed(now());
      const runs = candidates(s, feed, train);
      let chosen: RunState | undefined;
      if (date !== undefined) {
        if (!inRange(train, date, feed.at)) return fail('RUN_NOT_FOUND', `${train.code} has no run on ${date}`);
        chosen = stateOf(s, feed, train, date);
      } else chosen = defaultRun(runs);
      if (!chosen) return fail('RUN_NOT_FOUND', `${train.code} has no run near now`);
      const picked = chosen;
      return ok({
        ...summary(s, train, picked),
        stops: picked.stops.map(stopDto),
        stoppedSince: iso(picked.stoppedSince),
        expectedResumeAt: iso(picked.expectedResumeAt),
        lastReportAt: iso(picked.lastReportAt),
        incidents: picked.incidentIds.flatMap((id) => {
          const incident = feed.incidentsById.get(id);
          return incident ? [incidentSummary(s, feed, incident)] : [];
        }),
        otherLiveDates: runs.filter((r) => isOnLine(r) && r.serviceDate !== picked.serviceDate).map((r) => r.serviceDate),
      });
    },

    async incidents(active?: boolean): Promise<IncidentSummaryDto[]> {
      const s = await loadStatics();
      return incidentList(s, await loadFeed(now()), active);
    },

    async incident(id: string): Promise<ServiceResult<IncidentDetailDto>> {
      const s = await loadStatics();
      const feed = await loadFeed(now());
      const incident = feed.incidentsById.get(id);
      if (!incident) return fail('INCIDENT_NOT_FOUND', 'Incident not found');
      const base = incidentSummary(s, feed, incident);
      return ok({
        ...base,
        updates: incident.updates.map((u) => ({
          at: u.at.toISOString(),
          stage: u.stage,
          messageVi: u.messageVi,
          messageEn: u.messageEn,
          expectedClearAt: iso(u.expectedClearAt),
        })),
        affectedRuns: base.affected.flatMap(({ trainCode, serviceDate }) => {
          const train = s.byCode.get(trainCode);
          return train ? [summary(s, train, stateOf(s, feed, train, serviceDate))] : [];
        }),
      });
    },

    /** Notices with `since < at <= until`, built over the feed visible at `until`. */
    async notices(since: Date, until: Date = now()): Promise<NoticeDto[]> {
      const s = await loadStatics();
      const feed = await loadFeed(until);
      const from = since.getTime();
      const to = until.getTime();
      const all = noticesFromFeed(feed.items, {
        trains: s.byCode,
        lineOf: (train) => lineOf(s, train).stations,
        kmText: (st) => {
          const train = s.byCode.get(st.trainCode);
          return train ? kmText(lineOf(s, train), st.km) : null;
        },
      });
      return all.filter((n) => {
        const at = Date.parse(n.at);
        return at > from && at <= to;
      });
    },
  };
}
