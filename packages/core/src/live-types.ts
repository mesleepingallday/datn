/**
 * Live status contract shared by the API and the app (see
 * docs/adr/0003-live-status-simulated-feed.md). Domain types use `Date`;
 * the `*Dto` types are the JSON wire shapes, with instants as ISO strings.
 *
 * Km values are **line km**: distance along the train's rail line from that
 * line's start, whatever the train's direction. On the North–South line (from
 * Hà Nội: HNO = 0, SGO = 1726) this is the railway km marker (lý trình) shown
 * to passengers as `Km 765+200`. Some lines have no markers (`RailLine.kmMarkers`).
 */
import type { LocalDate } from './time';

/** One train code on one service date, written `SE3@2026-12-10`. */
export type RunKey = string;

export function runKey(trainCode: string, serviceDate: LocalDate): RunKey {
  return `${trainCode}@${serviceDate}`;
}

export function parseRunKey(key: RunKey): { trainCode: string; serviceDate: LocalDate } | null {
  const at = key.indexOf('@');
  if (at <= 0 || at === key.length - 1) return null;
  return { trainCode: key.slice(0, at), serviceDate: key.slice(at + 1) };
}

/** `765.2` → `Km 765+200`. Metres are rounded; negative km clamp to 0. */
export function kmLabel(km: number): string {
  const metres = Math.max(0, Math.round(km * 1000));
  const whole = Math.floor(metres / 1000);
  const rest = metres - whole * 1000;
  return `Km ${whole}+${String(rest).padStart(3, '0')}`;
}

export type IncidentKind = 'heavy_rain' | 'flooding' | 'fallen_tree' | 'landslide' | 'technical' | 'other';

/** Announced → being handled → line reopened → normal operations. */
export type IncidentStage = 'announced' | 'handling' | 'reopened' | 'normal';

export const INCIDENT_STAGES: readonly IncidentStage[] = ['announced', 'handling', 'reopened', 'normal'];

/**
 * A report about one run from the operations feed.
 * - `delay`: the run is reported `delayMin` behind its timetable (replaces the previous delay).
 * - `stop`: the run stopped where it is at `at` (on the line or at a station), usually because of an incident.
 * - `resume`: the run moves again; the time spent stopped is added to its delay.
 */
export type RunEvent =
  | { kind: 'delay'; at: Date; delayMin: number }
  | { kind: 'stop'; at: Date; incidentId: string | null; expectedResumeAt: Date | null }
  | { kind: 'resume'; at: Date };

export type IncidentUpdate = {
  at: Date;
  stage: IncidentStage;
  messageVi: string;
  messageEn: string;
  /** The current estimate for reopening the line, if one was given. */
  expectedClearAt: Date | null;
  /**
   * The article behind a news update; null or absent for a scenario's.
   * `dateOnly`: only the VN day of `publishedAt` is known, not its time.
   */
  source?: { name: string; url: string; publishedAt: Date | null; dateOnly?: boolean } | null;
};

/** Who reported an incident: a scripted scenario, or the public news. */
export type IncidentOrigin = 'scenario' | 'news';

export type Incident = {
  id: string;
  kind: IncidentKind;
  /** Line km of the incident point. */
  km: number;
  /** Line km where an incident section ends (e.g. heavy rain over a section), or null for a point. */
  kmEnd: number | null;
  titleVi: string;
  titleEn: string;
  /** Short place name, e.g. "đèo Hải Vân" / "Hải Vân pass". */
  placeVi: string;
  placeEn: string;
  announcedAt: Date;
  /** Visible updates in time order (the first is the announcement). */
  updates: IncidentUpdate[];
  /** Absent: `scenario`. */
  origin?: IncidentOrigin;
  /** From this instant on the incident no longer counts as current; null or absent: never. */
  expiresAt?: Date | null;
};

export type RunPhase = 'not_started' | 'running' | 'stopped' | 'arrived';

/** Passenger-facing status. `delayed` means at least `DELAYED_FROM_MIN` behind. */
export type RunStatus = 'not_started' | 'on_time' | 'delayed' | 'stopped' | 'arrived';

export const DELAYED_FROM_MIN = 5;

/** What a run's status rests on: only the timetable, or also a report about the run. */
export type RunBasis = 'timetable' | 'reported';

/** A point of the line geometry, ordered by increasing `km`. */
export type LinePoint = { lat: number; lng: number; km: number };

export type StationRef = { code: string; km: number };

export type StopEstimate = {
  stationCode: string;
  km: number;
  /** Timetable time at this stop: departure, or arrival at the terminus. */
  scheduledAt: Date;
  /**
   * A passed stop: when the run passed it. A stop ahead: the expected time with
   * the current delay; null when it cannot be estimated (stopped with no current
   * resume estimate).
   */
  expectedAt: Date | null;
  /** When `expectedAt` is null: the earliest the run can be there. */
  notBefore: Date | null;
  /** Timetable arrival; `scheduledAt` at the origin and where no arrival is published. */
  scheduledArriveAt: Date;
  /**
   * When the run got to this stop, or is expected to (null as for `expectedAt`).
   * It stays once the run is there, however long it is held; where no arrival is
   * published it is `expectedAt`.
   */
  expectedArriveAt: Date | null;
  /** When `expectedArriveAt` is null: the earliest the run can arrive. */
  arriveNotBefore: Date | null;
  /** Expected minus scheduled, in whole minutes (from `notBefore` when `expectedAt` is null). */
  delayMin: number;
  /** The run is strictly beyond this stop; the terminus counts once the run has arrived. */
  passed: boolean;
};

/** Where a running run is heading in a straight line of km over time, and when it gets there. */
export type RunMotion = {
  toKm: number;
  toAt: Date;
};

export type RunState = {
  trainCode: string;
  serviceDate: LocalDate;
  phase: RunPhase;
  status: RunStatus;
  /** Current delay in whole minutes (grows while stopped). */
  delayMin: number;
  /** Estimated position, line km. */
  km: number;
  /** To the next stop, or standing at a station until it leaves; null unless running. */
  motion: RunMotion | null;
  direction: 'south' | 'north';
  /**
   * The last line station strictly behind the train (stations it runs through
   * included); null before departure, the terminus after arrival.
   */
  prev: StationRef | null;
  /** The next line station strictly ahead, null after arrival. */
  next: StationRef | null;
  /**
   * The station the train is at: from arrival to departure (one instant when
   * the timetable has no arrival), or held there by a stop event
   * (the origin included). Null otherwise and after arrival.
   */
  atStationCode: string | null;
  /** The next stop not yet passed (the stop the train is at, if any). */
  nextStop: StopEstimate | null;
  stoppedSince: Date | null;
  expectedResumeAt: Date | null;
  /** Incidents that stopped this run and are not yet at stage `normal`. */
  incidentIds: string[];
  /** The train's own stops in travel order. */
  stops: StopEstimate[];
  /** Time of the latest feed report for this run, null if none. */
  lastReportAt: Date | null;
};

// ---------------------------------------------------------------- wire DTOs

/** ISO 8601 instant, e.g. `2026-12-11T03:52:00.000Z`. */
export type Iso = string;

export type RunMotionDto = { toKm: number; toAt: Iso };

export type StopEstimateDto = {
  stationCode: string;
  km: number;
  scheduledAt: Iso;
  expectedAt: Iso | null;
  notBefore: Iso | null;
  scheduledArriveAt: Iso;
  expectedArriveAt: Iso | null;
  arriveNotBefore: Iso | null;
  delayMin: number;
  passed: boolean;
};

export type RunSummaryDto = {
  trainCode: string;
  serviceDate: LocalDate;
  /** The rail line `km` is on. */
  lineId: string;
  originCode: string;
  terminusCode: string;
  /** The scheduled departure from the origin, however late the run is. */
  departAt: Iso;
  phase: RunPhase;
  status: RunStatus;
  /** `timetable`: nobody reported on this run, so `on_time` only means "as scheduled". */
  basis: RunBasis;
  delayMin: number;
  km: number;
  /** Null on a line without km markers. */
  kmLabel: string | null;
  lat: number;
  lng: number;
  /** For `positionAt`, read at the snapshot's `at` (not at the moment of the answer); null unless running. */
  motion: RunMotionDto | null;
  direction: 'south' | 'north';
  prev: StationRef | null;
  next: StationRef | null;
  atStationCode: string | null;
  nextStop: StopEstimateDto | null;
  /** Incidents that stopped this run and are not yet at stage `normal`. */
  incidentIds: string[];
  /** Current news incidents (announced or being handled) that the run had ahead of it when they came out; empty off the North–South line. */
  routeIncidentIds: string[];
};

export type IncidentUpdateDto = {
  at: Iso;
  stage: IncidentStage;
  messageVi: string;
  messageEn: string;
  expectedClearAt: Iso | null;
  /** The article behind a news update; null for a scenario's. With `dateOnly`, show the day of `publishedAt` without a time. */
  source: { name: string; url: string; publishedAt: Iso | null; dateOnly: boolean } | null;
};

export type IncidentSummaryDto = {
  id: string;
  origin: IncidentOrigin;
  kind: IncidentKind;
  stage: IncidentStage;
  /** False once the stage is `normal`, or the incident has expired. */
  active: boolean;
  /** Expired while still announced or being handled: how it ended is not known. */
  stale: boolean;
  km: number;
  kmLabel: string;
  kmEnd: number | null;
  lat: number;
  lng: number;
  /** The line stations either side of `km`, or of the whole section when there is a `kmEnd`. */
  prevStationCode: string;
  nextStationCode: string;
  titleVi: string;
  titleEn: string;
  placeVi: string;
  placeEn: string;
  announcedAt: Iso;
  updatedAt: Iso;
  expectedClearAt: Iso | null;
  /** Runs stopped by this incident; for news, the runs that had it ahead of them when it came out (they may have passed it since), none once it is reopened or expired. */
  affected: { trainCode: string; serviceDate: LocalDate }[];
};

export type IncidentDetailDto = IncidentSummaryDto & {
  /** Visible updates, oldest first. */
  updates: IncidentUpdateDto[];
  /** Live state of every affected run. */
  affectedRuns: RunSummaryDto[];
};

export type RunDetailDto = RunSummaryDto & {
  stops: StopEstimateDto[];
  stoppedSince: Iso | null;
  expectedResumeAt: Iso | null;
  lastReportAt: Iso | null;
  incidents: IncidentSummaryDto[];
  /** Service dates of this train's other runs on the line now (for a picker). */
  otherLiveDates: LocalDate[];
};

/** `GET /live`. */
export type LiveSnapshotDto = {
  /** The server's clock. */
  now: Iso;
  /** The moment shown: `?at=`, else `now`. */
  at: Iso;
  demo: boolean;
  runs: RunSummaryDto[];
  /** Active incidents. */
  incidents: IncidentSummaryDto[];
};

/** `GET /trains/:code/runs`: runs on the line now, plus the next departure. */
export type TrainRunsDto = {
  trainCode: string;
  runs: {
    serviceDate: LocalDate;
    phase: RunPhase;
    status: RunStatus;
    basis: RunBasis;
    delayMin: number;
    departAt: Iso;
    arriveAt: Iso;
  }[];
};

/** `epoch`: id of the current scenario run, `''` when none; it changes when a scenario starts or resets. */
export type ClockDto = { now: Iso; demo: boolean; speed: number; epoch: string };

export type NoticeKind = 'delay' | 'stopped' | 'resumed' | 'resume_estimate' | 'incident_stage';

/**
 * A significant change worth telling passengers. Run notices carry the run's
 * expected times so the app can name the passenger's own station.
 */
export type NoticeDto = {
  /** Stable id: the same change always yields the same id (dedupe key). */
  id: string;
  at: Iso;
  kind: NoticeKind;
  trainCode: string | null;
  serviceDate: LocalDate | null;
  incidentId: string | null;
  stage: IncidentStage | null;
  delayMin: number | null;
  /** Runs this notice is about: the run itself, or every run the incident concerns (`affectedRuns`). */
  affected: { trainCode: string; serviceDate: LocalDate }[];
  titleVi: string;
  titleEn: string;
  bodyVi: string;
  bodyEn: string;
  /**
   * For run notices: the expected times at each stop not yet passed (see
   * `StopEstimate`). `here`: the train stands at this stop.
   */
  expected: { stationCode: string; expectedAt: Iso | null; expectedArriveAt: Iso | null; here: boolean }[];
};

/**
 * SSE events on `GET /live/stream`: `clock` (ClockDto; sent first on connect and
 * on every clock change, e.g. a scenario start, step or reset), `notice`
 * (NoticeDto, SSE id = notice id) and `heartbeat` (this, every 15 s). Fields as
 * in `ClockDto`.
 */
export type HeartbeatDto = { now: Iso; speed: number; epoch: string };
