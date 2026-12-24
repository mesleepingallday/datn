/**
 * Live status read model (docs/adr/0003-live-status-simulated-feed.md).
 *
 * Static data (stations, trains, the line and its track) is loaded once per
 * service, and again after `reloadStatics`. Every answer is computed from the
 * operations feed visible at `now()`: only rows with `at <= now` (incidents:
 * `announced_at <= now`), so stage, active flag, clear estimates, affected runs
 * and notices never depend on rows written ahead of time. The epoch is the one
 * exception (see `storedScenarioId`).
 *
 * While the clock is a demo clock, only the rows of a scenario are read: real
 * news has real times, which mean nothing on that clock.
 */
import {
  addDays,
  affectedRuns,
  candidateServiceDates,
  geoAtKm,
  isOnLine,
  isOperating,
  kmLabel,
  lineOrder,
  noticesFromFeed,
  runState,
  sectionAt,
  trackFromStations,
  vnToday,
  type ClockDto,
  type FeedItem,
  type Incident,
  type IncidentDetailDto,
  type IncidentStage,
  type IncidentSummaryDto,
  type LinePoint,
  type LiveSnapshotDto,
  type LocalDate,
  type NetworkStation,
  type NoticeDto,
  type RunBasis,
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
  listLinePoints,
  listStations,
  listTrains,
  storedScenarioId,
  visibleIncidents,
  visibleIncidentUpdates,
  visibleRunEvents,
  type Db,
} from '@vr/db';
import type { DemoClock } from '../clock';
import { normalizeTrainCode, type ServiceResult } from '../services';

export type LiveServiceOptions = {
  /** The single time source of every read. */
  now: () => Date;
  /** For `demo` and `speed`; without one the clock is real time at speed 1. */
  clock?: Pick<DemoClock, 'demo' | 'speed'> | null;
};

type Statics = {
  trains: Train[];
  byCode: Map<string, Train>;
  line: NetworkStation[];
  track: LinePoint[];
};

/** The feed visible at one instant. */
type Feed = {
  at: Date;
  /** Read on the demo clock: scenario rows only. */
  demo: boolean;
  items: FeedItem[];
  incidents: Incident[];
  incidentsById: Map<string, Incident>;
  eventsByRun: Map<string, RunEvent[]>;
  /** `affectedBy` by incident id, filled as it is asked for. */
  affected: Map<string, IncidentSummaryDto['affected']>;
};

const ok = <T>(value: T): ServiceResult<T> => ({ ok: true, value });
const fail = <T>(code: string, message: string): ServiceResult<T> => ({ ok: false, code, message });
const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);
const runKeyOf = (code: string, date: string) => `${code}@${date}`;

/** No reopening is expected once the line is open, nor an estimate that has gone by. */
function currentClearAt(incident: Incident, stage: string, now: Date): Date | null {
  if (stage === 'reopened' || stage === 'normal') return null;
  let clear: Date | null = null;
  for (const u of incident.updates) if (u.expectedClearAt) clear = u.expectedClearAt;
  return clear && clear.getTime() >= now.getTime() ? clear : null;
}

const stageOf = (incident: Incident): IncidentStage => incident.updates[incident.updates.length - 1]?.stage ?? 'announced';
const isExpired = (incident: Incident, now: Date): boolean => !!incident.expiresAt && incident.expiresAt.getTime() <= now.getTime();
/** Not yet reported open. */
const isBlocking = (stage: IncidentStage): boolean => stage === 'announced' || stage === 'handling';
const basisOf = (st: RunState): RunBasis => (st.lastReportAt ? 'reported' : 'timetable');

/** Km closer than this are the same place: incidents are stored in whole metres. */
const HALF_METRE = 0.0005;

/** The stations either side of the point, or of the whole section when there is a `kmEnd`. */
function stationsAround(line: NetworkStation[], km: number, kmEnd: number | null): { prev: NetworkStation; next: NetworkStation } {
  if (kmEnd === null) return sectionAt(line, km);
  const { prev } = sectionAt(line, km + HALF_METRE);
  return { prev, next: line.find((s) => s.km >= kmEnd - HALF_METRE) ?? sectionAt(line, kmEnd).next };
}

function stopDto(s: StopEstimate): StopEstimateDto {
  return {
    stationCode: s.stationCode,
    km: s.km,
    scheduledAt: s.scheduledAt.toISOString(),
    expectedAt: iso(s.expectedAt),
    notBefore: iso(s.notBefore),
    delayMin: s.delayMin,
    passed: s.passed,
  };
}

export type LiveService = ReturnType<typeof createLiveService>;

export function createLiveService(db: Db, opts: LiveServiceOptions) {
  const { now, clock = null } = opts;

  let statics: Promise<Statics> | null = null;
  function loadStatics(): Promise<Statics> {
    if (statics) return statics;
    const loading = (async () => {
      const [stations, trains, points] = await Promise.all([listStations(db), listTrains(db), listLinePoints(db)]);
      const line = lineOrder(trains, stations);
      const track = points.length >= 2 ? points : trackFromStations(line);
      return { trains, byCode: new Map(trains.map((t) => [t.code, t])), line, track };
    })().catch((err: unknown) => {
      if (statics === loading) statics = null; // retry on the next request
      throw err;
    });
    statics = loading;
    return loading;
  }

  const isDemo = (): boolean => clock?.demo ?? false;

  async function loadFeed(at: Date, demo: boolean): Promise<Feed> {
    const rows = { scenarioOnly: demo, skipOldNews: true };
    const [events, incidents, updates] = await Promise.all([
      visibleRunEvents(db, at, rows),
      visibleIncidents(db, at, rows),
      visibleIncidentUpdates(db, at, rows),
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
    return { at, demo, items, incidents, incidentsById, eventsByRun, affected: new Map() };
  }

  /** The feed right now. The time and the kind of clock are taken together: a scenario may start meanwhile. */
  const currentFeed = (): Promise<Feed> => loadFeed(now(), isDemo());

  /** The runs the incident concerns now. News of an open line concerns none (its notice still told the runs it had held up). */
  function affectedBy(s: Statics, feed: Feed, incident: Incident): IncidentSummaryDto['affected'] {
    if (incident.origin === 'news' && !isBlocking(stageOf(incident))) return [];
    let runs = feed.affected.get(incident.id);
    if (!runs) {
      runs = affectedRuns(feed.items, incident, { trains: s.byCode, line: s.line }, feed.at);
      feed.affected.set(incident.id, runs);
    }
    return runs;
  }

  const routeIncidentIds = (s: Statics, feed: Feed, run: RunState): string[] =>
    feed.incidents
      .filter((i) => i.origin === 'news' && isBlocking(stageOf(i)) && !isExpired(i, feed.at))
      .filter((i) => affectedBy(s, feed, i).some((r) => r.trainCode === run.trainCode && r.serviceDate === run.serviceDate))
      .map((i) => i.id);

  const stateOf = (s: Statics, feed: Feed, train: Train, serviceDate: LocalDate): RunState =>
    runState(
      {
        train,
        serviceDate,
        line: s.line,
        events: feed.eventsByRun.get(runKeyOf(train.code, serviceDate)) ?? [],
        incidents: feed.incidentsById,
      },
      feed.at,
    );

  function summary(s: Statics, feed: Feed, train: Train, st: RunState): RunSummaryDto {
    const { lat, lng } = geoAtKm(s.track, st.km);
    return {
      trainCode: st.trainCode,
      serviceDate: st.serviceDate,
      originCode: train.stops[0]?.stationCode ?? '',
      terminusCode: train.stops[train.stops.length - 1]?.stationCode ?? '',
      phase: st.phase,
      status: st.status,
      basis: basisOf(st),
      delayMin: st.delayMin,
      km: Math.round(st.km * 1000) / 1000,
      kmLabel: kmLabel(st.km),
      lat,
      lng,
      direction: st.direction,
      prev: st.prev,
      next: st.next,
      atStationCode: st.atStationCode,
      nextStop: st.nextStop ? stopDto(st.nextStop) : null,
      // From stop events, which loadFeed cleared of incidents not yet announced.
      incidentIds: st.incidentIds,
      routeIncidentIds: routeIncidentIds(s, feed, st),
    };
  }

  function incidentSummary(s: Statics, feed: Feed, incident: Incident): IncidentSummaryDto {
    const last = incident.updates[incident.updates.length - 1];
    const stage = stageOf(incident);
    const expired = isExpired(incident, feed.at);
    // A section is shown at its start, the place its km label names.
    const { lat, lng } = geoAtKm(s.track, incident.km);
    const { prev, next } = stationsAround(s.line, incident.km, incident.kmEnd);
    const clear = currentClearAt(incident, stage, feed.at);
    return {
      id: incident.id,
      origin: incident.origin ?? 'scenario',
      kind: incident.kind,
      stage,
      active: stage !== 'normal' && !expired,
      stale: expired && isBlocking(stage),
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
      affected: affectedBy(s, feed, incident),
    };
  }

  /** Newest announced first. */
  const incidentList = (s: Statics, feed: Feed, active?: boolean): IncidentSummaryDto[] =>
    [...feed.incidents]
      .reverse()
      .map((i) => incidentSummary(s, feed, i))
      .filter((i) => !active || i.active);

  /** Candidate runs of `train`, oldest service date first. */
  const candidates = (s: Statics, feed: Feed, train: Train): RunState[] =>
    candidateServiceDates(train, feed.at).map((d) => stateOf(s, feed, train, d));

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

    async network(): Promise<{ line: NetworkStation[]; track: [number, number][] }> {
      const s = await loadStatics();
      return { line: s.line, track: s.track.map((p) => [p.lng, p.lat]) };
    },

    async snapshot(): Promise<LiveSnapshotDto> {
      const s = await loadStatics();
      const feed = await currentFeed();
      const runs = s.trains.flatMap((t) =>
        candidates(s, feed, t)
          .filter(isOnLine)
          .map((st) => summary(s, feed, t, st)),
      );
      return {
        now: feed.at.toISOString(),
        demo: feed.demo,
        runs,
        incidents: incidentList(s, feed, true),
      };
    },

    async trainRuns(code: string): Promise<ServiceResult<TrainRunsDto>> {
      const s = await loadStatics();
      const train = s.byCode.get(normalizeTrainCode(code));
      if (!train) return fail('TRAIN_NOT_FOUND', 'Train not found');
      const feed = await currentFeed();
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
            basis: basisOf(r),
            delayMin: r.delayMin,
            // Scheduled times: they name the run; status and delay say how it is doing.
            departAt: (r.stops[0]?.scheduledAt ?? feed.at).toISOString(),
            arriveAt: (r.stops[r.stops.length - 1]?.scheduledAt ?? feed.at).toISOString(),
          })),
      });
    },

    async trainLive(code: string, date?: LocalDate): Promise<ServiceResult<RunDetailDto>> {
      const s = await loadStatics();
      const train = s.byCode.get(normalizeTrainCode(code));
      if (!train) return fail('TRAIN_NOT_FOUND', 'Train not found');
      const feed = await currentFeed();
      const runs = candidates(s, feed, train);
      let chosen: RunState | undefined;
      if (date !== undefined) {
        if (!inRange(train, date, feed.at)) return fail('RUN_NOT_FOUND', `${train.code} has no run on ${date}`);
        chosen = stateOf(s, feed, train, date);
      } else chosen = defaultRun(runs);
      if (!chosen) return fail('RUN_NOT_FOUND', `${train.code} has no run near now`);
      const picked = chosen;
      const base = summary(s, feed, train, picked);
      return ok({
        ...base,
        stops: picked.stops.map(stopDto),
        stoppedSince: iso(picked.stoppedSince),
        expectedResumeAt: iso(picked.expectedResumeAt),
        lastReportAt: iso(picked.lastReportAt),
        incidents: [...new Set([...base.incidentIds, ...base.routeIncidentIds])].flatMap((id) => {
          const incident = feed.incidentsById.get(id);
          return incident ? [incidentSummary(s, feed, incident)] : [];
        }),
        otherLiveDates: runs.filter((r) => isOnLine(r) && r.serviceDate !== picked.serviceDate).map((r) => r.serviceDate),
      });
    },

    async incidents(active?: boolean): Promise<IncidentSummaryDto[]> {
      const s = await loadStatics();
      return incidentList(s, await currentFeed(), active);
    },

    async incident(id: string): Promise<ServiceResult<IncidentDetailDto>> {
      const s = await loadStatics();
      const feed = await currentFeed();
      // Old news is not in the feed, but links to it still work.
      const incident = feed.incidentsById.get(id) ?? (await visibleIncidents(db, feed.at, { id, scenarioOnly: feed.demo }))[0];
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
          source: u.source ? { ...u.source, publishedAt: iso(u.source.publishedAt), dateOnly: u.source.dateOnly ?? false } : null,
        })),
        affectedRuns: base.affected.flatMap(({ trainCode, serviceDate }) => {
          const train = s.byCode.get(trainCode);
          return train ? [summary(s, feed, train, stateOf(s, feed, train, serviceDate))] : [];
        }),
      });
    },

    /** Notices with `since < at <= until`, built over the feed visible at `until`. */
    async notices(since: Date, until: Date = now()): Promise<NoticeDto[]> {
      const demo = isDemo();
      const s = await loadStatics();
      const feed = await loadFeed(until, demo);
      return noticesFromFeed(feed.items, { trains: s.byCode, line: s.line }, since);
    },
  };
}
