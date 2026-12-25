/**
 * Notices: the feed items worth telling passengers, with short vi/en texts.
 *
 * One feed item yields at most one notice per run it concerns, decided by a
 * significance gate replayed over the feed history, so the same history always
 * gives the same notices with the same ids:
 * - a run's stop → `stopped`, its resume → `resumed` (reports the run ignores give nothing);
 * - a delay report → `delay` once it is 10 min or more from the last delay a
 *   notice told for that run (`delay`, `stopped` and `resumed` notices tell one; it starts at 0);
 * - an incident update that changes the stage → one `incident_stage` notice,
 *   which also tells a new clear time;
 * - an update keeping the stage, or a stop report while stopped, that moves a
 *   stopped run's resume estimate 10 min or more from the last one told (or
 *   gives a first one) → `resume_estimate` for that run.
 */
import {
  kmLabel,
  runKey,
  type Incident,
  type IncidentStage,
  type IncidentUpdate,
  type NoticeDto,
  type RunEvent,
  type RunState,
} from './live-types';
import { applyEvent, resumeEstimate, startTimeline, type OpenStop, type Stamp, type Timeline } from './live';
import { formatVnLocal, type LocalDate } from './time';

const MIN = 60_000;
/** A delay or resume estimate must move this much (minutes) to be told again. */
const STEP_MIN = 10;

/**
 * One item of the operations feed: a run report or an incident update. `id` is
 * unique across the whole feed, both kinds (e.g. `e12`, `u7`): notice ids derive from it.
 */
export type FeedItem =
  | { id: string; at: Date; kind: 'run'; trainCode: string; serviceDate: LocalDate; event: RunEvent }
  | { id: string; at: Date; kind: 'incident'; incident: Incident; update: IncidentUpdate };

type RunRef = { trainCode: string; serviceDate: LocalDate };

export type NoticeContext = {
  /** Every visible feed item up to and including the one being built, in feed order (`compareFeedItems`). */
  history: FeedItem[];
  /** The run's state right after the item. */
  runAfter(trainCode: string, serviceDate: LocalDate): RunState | null;
  /** The runs the incident concerns (`affectedRuns`). */
  affectedBy(incidentId: string): RunRef[];
  stationName(code: string, lang: 'vi' | 'en'): string;
  /** The run's km marker, null on a line without markers. Defaults to `kmLabel`. */
  kmText?: ((state: RunState) => string | null) | undefined;
};

/**
 * Feed order: by time; at the same instant an incident update comes before a
 * run report (so a stop can name the incident announced with it); otherwise
 * the input order is kept (sort is stable).
 */
export function compareFeedItems(a: FeedItem, b: FeedItem): number {
  return a.at.getTime() - b.at.getTime() || (a.kind === b.kind ? 0 : a.kind === 'incident' ? -1 : 1);
}

/** The notices `item` yields, given the feed up to it. */
export function buildNotices(item: FeedItem, ctx: NoticeContext): NoticeDto[] {
  const index = ctx.history.findIndex((h) => h.kind === item.kind && h.id === item.id);
  const feed = [...(index >= 0 ? ctx.history.slice(0, index) : ctx.history), item];

  if (item.kind === 'run') return runNotices(item, { trainCode: item.trainCode, serviceDate: item.serviceDate }, feed, ctx);

  const id = item.incident.id;
  const before = feed.slice(0, -1).filter((h): h is IncidentItem => h.kind === 'incident' && h.incident.id === id);
  if (before[before.length - 1]?.update.stage !== item.update.stage) return [stageNotice(item, ctx)];
  // Only a run it stopped has a resume estimate to revise; news rarely names one.
  if (!feed.some((h) => h.kind === 'run' && h.event.kind === 'stop' && h.event.incidentId === id)) return [];
  return ctx.affectedBy(id).flatMap((run) => runNotices(item, run, feed, ctx));
}

type IncidentItem = Extract<FeedItem, { kind: 'incident' }>;

// ------------------------------------------------------------ gate

/** The notice one item earns for a run, with the resume estimate it tells. */
type Decision =
  | { kind: 'delay' | 'resumed'; incidentId: string | null }
  | { kind: 'stopped'; incidentId: string | null; estimate: number | null }
  | { kind: 'resume_estimate'; incidentId: string | null; estimate: number };

type IncidentTrack = { incident: Incident; stage: IncidentStage; clear: Stamp | null };

type Gate = {
  tl: Timeline;
  /** The last delay (min) a notice told. */
  told: number;
  /** The last resume estimate (ms) a notice told in the current stop. */
  toldEstimate: number | null;
};

function estimateOf(open: OpenStop, incidents: Map<string, IncidentTrack>, now: number): number | null {
  const clear = open.incidentId === null ? null : (incidents.get(open.incidentId)?.clear ?? null);
  return resumeEstimate(open.own, clear, now);
}

function revised(gate: Gate, estimate: number | null, incidentId: string | null): Decision | null {
  if (estimate === null) return null;
  if (gate.toldEstimate !== null && Math.abs(estimate - gate.toldEstimate) < STEP_MIN * MIN) return null;
  gate.toldEstimate = estimate;
  return { kind: 'resume_estimate', estimate, incidentId };
}

/** Folds one feed item into `run`'s gate: the notice it earns for that run, if any. */
function step(
  gate: Gate,
  incidents: Map<string, IncidentTrack>,
  item: FeedItem,
  run: RunRef,
  departAt: number,
  arriveAt: number,
): Decision | null {
  if (item.kind === 'incident') {
    const { incident, update } = item;
    const before = incidents.get(incident.id);
    const clear = update.expectedClearAt
      ? { value: update.expectedClearAt.getTime(), asOf: update.at.getTime() }
      : (before?.clear ?? null);
    incidents.set(incident.id, { incident, stage: update.stage, clear });
    const open = gate.tl.open;
    if (!open || open.incidentId !== incident.id) return null;
    const estimate = estimateOf(open, incidents, item.at.getTime());
    if (before?.stage !== update.stage) {
      // The stage notice tells the new clear time.
      if (update.expectedClearAt !== null && estimate !== null) gate.toldEstimate = estimate;
      return null;
    }
    return revised(gate, estimate, open.incidentId);
  }

  if (item.trainCode !== run.trainCode || item.serviceDate !== run.serviceDate) return null;
  const stoppedBefore = gate.tl.open;
  if (!applyEvent(gate.tl, item.event, departAt, arriveAt)) return null;
  switch (item.event.kind) {
    case 'delay': {
      const delayMin = Math.round(gate.tl.d / MIN);
      if (Math.abs(delayMin - gate.told) < STEP_MIN) return null;
      gate.told = delayMin;
      return { kind: 'delay', incidentId: null };
    }
    case 'stop': {
      const open = gate.tl.open as OpenStop;
      const estimate = estimateOf(open, incidents, item.event.at.getTime());
      if (stoppedBefore) return revised(gate, estimate, open.incidentId);
      gate.told = Math.round(open.d0 / MIN);
      gate.toldEstimate = estimate;
      return { kind: 'stopped', estimate, incidentId: open.incidentId };
    }
    case 'resume':
      gate.told = Math.round(gate.tl.d / MIN);
      gate.toldEstimate = null;
      return { kind: 'resumed', incidentId: stoppedBefore?.incidentId ?? null };
  }
}

/** The notice the last item of `feed` earns for `run` (none or one). */
function runNotices(item: FeedItem, run: RunRef, feed: FeedItem[], ctx: NoticeContext): NoticeDto[] {
  const state = ctx.runAfter(run.trainCode, run.serviceDate);
  const departAt = state?.stops[0]?.scheduledAt.getTime();
  const arriveAt = state?.stops[state.stops.length - 1]?.scheduledAt.getTime();
  if (!state || departAt === undefined || arriveAt === undefined) return [];

  const gate: Gate = { tl: startTimeline(), told: 0, toldEstimate: null };
  const incidents = new Map<string, IncidentTrack>();
  let decision: Decision | null = null;
  for (const it of feed) decision = step(gate, incidents, it, run, departAt, arriveAt);
  if (!decision) return [];

  const track = decision.incidentId === null ? undefined : incidents.get(decision.incidentId);
  return [
    {
      id: `${item.id}:${decision.kind}:${runKey(run.trainCode, run.serviceDate)}`,
      at: item.at.toISOString(),
      kind: decision.kind,
      trainCode: run.trainCode,
      serviceDate: run.serviceDate,
      incidentId: decision.incidentId,
      stage: track?.stage ?? null,
      delayMin: state.delayMin,
      affected: [{ trainCode: run.trainCode, serviceDate: run.serviceDate }],
      ...runText(decision, state, track?.incident, ctx),
      expected: state.stops
        .filter((s) => !s.passed)
        .map((s) => ({
          stationCode: s.stationCode,
          expectedAt: s.expectedAt?.toISOString() ?? null,
          expectedArriveAt: s.expectedArriveAt?.toISOString() ?? null,
          here: s.stationCode === state.atStationCode,
        })),
    },
  ];
}

// ------------------------------------------------------------ texts

type Text = Pick<NoticeDto, 'titleVi' | 'titleEn' | 'bodyVi' | 'bodyEn'>;
type Both = { vi: string; en: string };

const STAGE_LABEL: Record<IncidentStage, Both> = {
  announced: { vi: 'Đã ghi nhận', en: 'Announced' },
  handling: { vi: 'Đang khắc phục', en: 'Being handled' },
  reopened: { vi: 'Đã thông tuyến', en: 'Line reopened' },
  normal: { vi: 'Chạy tàu bình thường', en: 'Normal operations' },
};

/** VN wall-clock `HH:mm`. */
const hhmm = (at: number | Date): string => formatVnLocal(new Date(at)).slice(11);
const join = (...parts: (string | null | undefined)[]): string => parts.filter(Boolean).join(' ');
/** Ends `s` with a full stop unless it already ends a sentence. */
const sentence = (s: string): string => (/[.!?…]$/.test(s) ? s : `${s}.`);

const kmTextOf = (state: RunState, ctx: NoticeContext): string | null => (ctx.kmText ? ctx.kmText(state) : kmLabel(state.km));

/** Where the run is: at a station, between two, or at a km; empty when none can be told. */
function placeOf(state: RunState, ctx: NoticeContext): Both {
  const { atStationCode: at, prev, next } = state;
  if (at) return { vi: `tại ${ctx.stationName(at, 'vi')}`, en: `at ${ctx.stationName(at, 'en')}` };
  if (prev && next) {
    return {
      vi: `giữa ${ctx.stationName(prev.code, 'vi')} và ${ctx.stationName(next.code, 'vi')}`,
      en: `between ${ctx.stationName(prev.code, 'en')} and ${ctx.stationName(next.code, 'en')}`,
    };
  }
  const km = kmTextOf(state, ctx);
  return km === null ? { vi: '', en: '' } : { vi: `tại ${km}`, en: `at ${km}` };
}

/**
 * The expected departure, or the expected arrival at the next stop the run is not
 * at. Notices that use it come with a running run or a resume estimate, so the
 * time is known.
 */
function aheadOf(state: RunState, ctx: NoticeContext): Both | null {
  if (state.phase === 'not_started') {
    const at = state.stops[0]?.expectedAt;
    return at ? { vi: `Dự kiến khởi hành ${hhmm(at)}.`, en: `Expected to depart at ${hhmm(at)}.` } : null;
  }
  const stop = state.stops.find((s) => !s.passed && s.stationCode !== state.atStationCode);
  if (!stop?.expectedArriveAt) return null;
  const at = hhmm(stop.expectedArriveAt);
  return {
    vi: `Dự kiến đến ${ctx.stationName(stop.stationCode, 'vi')} ${at}.`,
    en: `Expected at ${ctx.stationName(stop.stationCode, 'en')} ${at}.`,
  };
}

function incidentKm(incident: Incident): string {
  return incident.kmEnd === null ? kmLabel(incident.km) : `${kmLabel(incident.km)}–${kmLabel(incident.kmEnd)}`;
}

function runText(decision: Decision, state: RunState, incident: Incident | undefined, ctx: NoticeContext): Text {
  const code = state.trainCode;
  const ahead = aheadOf(state, ctx);
  switch (decision.kind) {
    case 'stopped': {
      const where = placeOf(state, ctx);
      const km = kmTextOf(state, ctx);
      const cause: Both | null = incident
        ? {
            vi: `${incident.titleVi} tại ${incidentKm(incident)}${incident.placeVi ? ` (${incident.placeVi})` : ''}.`,
            en: `${incident.titleEn} at ${incidentKm(incident)}${incident.placeEn ? ` (${incident.placeEn})` : ''}.`,
          }
        : km === null
          ? null // the title names the section
          : { vi: `Tàu dừng tại ${km}.`, en: `Stopped at ${km}.` };
      const restart: Both =
        decision.estimate === null
          ? { vi: 'Chưa có giờ chạy lại.', en: 'No restart time yet.' }
          : { vi: `Dự kiến chạy lại ${hhmm(decision.estimate)}.`, en: `Expected to restart at ${hhmm(decision.estimate)}.` };
      return {
        titleVi: join(`${code} đang dừng`, where.vi),
        titleEn: join(`${code} stopped`, where.en),
        bodyVi: join(cause?.vi, restart.vi),
        bodyEn: join(cause?.en, restart.en),
      };
    }
    case 'resumed': {
      const late: Both =
        state.delayMin > 0
          ? { vi: `Chậm ${state.delayMin} phút.`, en: `${state.delayMin} min late.` }
          : { vi: 'Đúng giờ.', en: 'On time.' };
      return {
        titleVi: `${code} đã chạy lại`,
        titleEn: `${code} is moving again`,
        bodyVi: join(late.vi, ahead?.vi),
        bodyEn: join(late.en, ahead?.en),
      };
    }
    case 'delay':
      return {
        titleVi: state.delayMin > 0 ? `${code} chậm ${state.delayMin} phút` : `${code} đã chạy đúng giờ`,
        titleEn: state.delayMin > 0 ? `${code} running ${state.delayMin} min late` : `${code} back on time`,
        bodyVi: ahead?.vi ?? '',
        bodyEn: ahead?.en ?? '',
      };
    case 'resume_estimate': {
      const at = hhmm(decision.estimate);
      return {
        titleVi: `${code} dự kiến chạy lại lúc ${at}`,
        titleEn: `${code} expected to restart at ${at}`,
        bodyVi: ahead?.vi ?? '',
        bodyEn: ahead?.en ?? '',
      };
    }
  }
}

function stageNotice(item: IncidentItem, ctx: NoticeContext): NoticeDto {
  const { incident, update } = item;
  const label = STAGE_LABEL[update.stage];
  const clear = update.expectedClearAt;
  return {
    id: `${item.id}:incident_stage`,
    at: item.at.toISOString(),
    kind: 'incident_stage',
    trainCode: null,
    serviceDate: null,
    incidentId: incident.id,
    stage: update.stage,
    delayMin: null,
    affected: ctx.affectedBy(incident.id),
    titleVi: incident.titleVi,
    titleEn: incident.titleEn,
    bodyVi: join(
      sentence(update.messageVi ? `${label.vi}: ${update.messageVi}` : label.vi),
      clear && `Dự kiến thông tuyến ${hhmm(clear)}.`,
    ),
    bodyEn: join(
      sentence(update.messageEn ? `${label.en}: ${update.messageEn}` : label.en),
      clear && `Line expected to reopen at ${hhmm(clear)}.`,
    ),
    expected: [],
  };
}
