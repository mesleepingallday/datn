import { formatVnLocal, type IncidentSummaryDto, type LocalDate, type StopEstimateDto } from '@vr/core';
import { listStations, visibleIncidents, type Db } from '@vr/db';
import { createLiveService } from '../live/service';
import { z } from 'zod';
import { nearestStations, searchTrips, stationDetail, trainByCode, type Candidate, type ServiceError } from '../services';
import type { JsonSchema, LlmToolDecl } from './llm';

/**
 * Per-request context; `today` and `now` are injected so results are
 * deterministic in tests. `now` is the app's clock (the demo clock when set);
 * with `demo` the live tools read the scenario only, no real news.
 * With `publishesNews` false nothing reports incidents, so that none are known says nothing.
 */
export type ToolContext = { today: LocalDate; now: Date; demo: boolean; publishesNews: boolean };

export type ToolErrorCode = 'UNKNOWN_TOOL' | 'INVALID_ARGS' | (string & {});
/** Expected failures are returned to the model as data, never thrown. */
export type ToolError = { error: { code: ToolErrorCode; message: string; candidates?: Candidate[] } };

export type ToolSpec<S extends z.ZodObject = z.ZodObject> = {
  name: string;
  description: string;
  input: S;
  run(db: Db, args: z.infer<S>, ctx: ToolContext): Promise<unknown>;
};

const BOOKING_URL = 'https://dsvn.vn';
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const stationArg = (role: string) =>
  z.string().min(1).describe(`${role} station: a station name (Vietnamese or English, accents optional), alias or code`);

/** Minutes past VN local midnight as `HH:mm`; null stays null. */
function hhmm(min: number | null): string | null {
  if (min === null) return null;
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** 7-bit operating-day mask (bit 0 = Monday) as "daily" or "Mon, Wed, Fri". */
function operatingDaysText(mask: number): string {
  if ((mask & 127) === 127) return 'daily';
  const days = WEEKDAYS.filter((_, i) => (mask >> i) & 1);
  return days.length ? days.join(', ') : 'no regular days';
}

const toolError = (e: Pick<ServiceError, 'code' | 'message' | 'candidates'>): ToolError => ({
  error: e.candidates ? { code: e.code, message: e.message, candidates: e.candidates } : { code: e.code, message: e.message },
});

const names = (s: Candidate): Candidate => ({ code: s.code, nameVi: s.nameVi, nameEn: s.nameEn });

/** Keeps the type of each spec's `run` args while storing them in one registry. */
const defineTool = <S extends z.ZodObject>(spec: ToolSpec<S>): ToolSpec => spec as unknown as ToolSpec;

const searchTrains = defineTool({
  name: 'search_trains',
  description:
    'Find direct trains between two stations on a date. Returns each train with its departure and arrival as ' +
    'Vietnam local date and HH:mm, duration in minutes and distance. arrivalIsEstimate=true means the timetable ' +
    'publishes no arrival time there and the departure time is shown instead.',
  input: z.object({
    from: stationArg('Departure'),
    to: stationArg('Arrival'),
    date: z
      .string()
      .optional()
      .describe('Boarding date at the departure station, YYYY-MM-DD in Vietnam local time. Defaults to today.'),
  }),
  async run(db, args, ctx) {
    const r = await searchTrips(db, { from: args.from, to: args.to, date: args.date || ctx.today });
    if (!r.ok) return toolError(r);
    const { from, to, date, journeys } = r.value;
    return {
      from: names(from),
      to: names(to),
      date,
      journeys: journeys.map((j) => {
        const [departDate, departTime] = j.departLocal.split(' ');
        const [arriveDate, arriveTime] = j.arriveLocal.split(' ');
        return {
          train: j.trainCode,
          departDate,
          departTime,
          arriveDate,
          arriveTime,
          durationMin: j.durationMin,
          arrivalIsEstimate: j.arrivalIsEstimate,
          distanceKm: j.distanceKm,
          intermediateStops: j.intermediateStops,
        };
      }),
      ...(journeys.length === 0 && { note: 'No direct train between these stations departs on this date.' }),
    };
  },
});

const getTrain = defineTool({
  name: 'get_train',
  description:
    'Get the full timetable of one train: operating days and every stop with arrival/departure as Vietnam local ' +
    'HH:mm. dayOffset is days after the date the train left its origin; null times are not published.',
  input: z.object({
    code: z.string().min(1).describe('Train code, e.g. "SE1" (spaces and dashes are ignored, case-insensitive)'),
  }),
  async run(db, args) {
    const r = await trainByCode(db, args.code);
    if (!r.ok) return toolError(r);
    const train = r.value;
    const byCode = new Map((await listStations(db)).map((s) => [s.code, s]));
    return {
      code: train.code,
      nameVi: train.nameVi,
      nameEn: train.nameEn,
      operatingDays: operatingDaysText(train.operatingDays),
      stops: train.stops.map((s) => {
        const st = byCode.get(s.stationCode);
        return {
          code: s.stationCode,
          nameVi: st?.nameVi ?? s.stationCode,
          nameEn: st?.nameEn ?? s.stationCode,
          dayOffset: s.dayOffset,
          arr: hhmm(s.arrMin),
          dep: hhmm(s.depMin),
          km: s.km,
        };
      }),
    };
  },
});

const getStation = defineTool({
  name: 'get_station',
  description:
    'Get a station: names, province, facilities and every train calling there with arrival/departure as Vietnam ' +
    'local HH:mm. dayOffset is days after the date the train left its origin; null times are not published. ' +
    'operatingDays (the days it leaves its origin) is given only for a train that is not daily.',
  input: z.object({ code_or_name: stationArg('The') }),
  async run(db, args) {
    const r = await stationDetail(db, args.code_or_name);
    if (!r.ok) return toolError(r);
    const { station, calls } = r.value;
    return {
      code: station.code,
      nameVi: station.nameVi,
      nameEn: station.nameEn,
      province: station.province,
      facilities: station.facilities,
      calls: calls.map((c) => ({
        train: c.trainCode,
        origin: c.originCode,
        terminus: c.terminusCode,
        dayOffset: c.dayOffset,
        arr: hhmm(c.arrMin),
        dep: hhmm(c.depMin),
        ...((c.operatingDays & 127) !== 127 && { operatingDays: operatingDaysText(c.operatingDays) }),
      })),
    };
  },
});

const nearestStationsTool = defineTool({
  name: 'nearest_stations',
  description: 'Find the railway stations closest to a location, nearest first, with straight-line distance in km.',
  input: z.object({
    lat: z.number().min(-90).max(90).describe('Latitude in decimal degrees'),
    lng: z.number().min(-180).max(180).describe('Longitude in decimal degrees'),
    limit: z.number().int().min(1).max(10).optional().describe('How many stations to return (1-10). Defaults to 3.'),
  }),
  async run(db, args) {
    const ranked = await nearestStations(db, args.lat, args.lng, args.limit ?? 3);
    return { stations: ranked.map((s) => ({ ...names(s), distanceKm: s.distanceKm })) };
  },
});

const bookingLink = defineTool({
  name: 'booking_link',
  description:
    'Get the official Vietnam Railways booking website. This app cannot book tickets; call this when the user ' +
    'wants to buy a ticket and tell them to book there.',
  input: z.object({
    from: z.string().optional().describe('Departure station the user wants to book from, as they named it'),
    to: z.string().optional().describe('Arrival station the user wants to book to, as they named it'),
    date: z.string().optional().describe('Travel date, YYYY-MM-DD in Vietnam local time'),
  }),
  async run(_db, args) {
    return {
      url: BOOKING_URL,
      ...(args.from && { from: args.from }),
      ...(args.to && { to: args.to }),
      ...(args.date && { date: args.date }),
      note:
        'Tickets are sold on the official Vietnam Railways site dsvn.vn. Open it and enter the stations and date ' +
        'there; this app cannot book or check seat availability.',
    };
  },
});

/**
 * An ISO instant as Vietnam local `dd/MM HH:mm`; null stays null. The date is
 * always given: a run's times span several days, so `HH:mm` alone is ambiguous.
 */
const vnTime = (iso: string | null): string | null => {
  if (!iso) return null;
  const s = formatVnLocal(new Date(iso)); // YYYY-MM-DD HH:mm
  return `${s.slice(8, 10)}/${s.slice(5, 7)} ${s.slice(11, 16)}`;
};

const ESTIMATES_NOTE = 'Positions are estimates (ước tính) and expected times are forecasts (dự kiến), not guarantees.';
const NOT_TRACKED =
  'Incidents and delays are not being tracked at the moment: that none is listed does not mean there is none.';
const liveNote = (ctx: ToolContext): string =>
  ctx.demo
    ? `Simulated operations feed for the demo. ${ESTIMATES_NOTE}`
    : ctx.publishesNews
      ? 'Vietnam Railways publishes no live positions: this is computed from the public timetable and the reports ' +
        `received, such as news articles. ${ESTIMATES_NOTE}`
      : `Vietnam Railways publishes no live positions: this is computed from the public timetable only. ${NOT_TRACKED} ${ESTIMATES_NOTE}`;

const liveService = (db: Db, ctx: ToolContext) => createLiveService(db, { now: () => ctx.now, clock: { demo: ctx.demo, speed: 1 } });

type NewsSource = { outlet: string; url: string; publishedAt: string | null };

/** The articles behind each news incident, oldest first. Scenario incidents have none. */
async function newsSources(db: Db, ctx: ToolContext): Promise<Map<string, NewsSource[]>> {
  const incidents = await visibleIncidents(db, ctx.now, { scenarioOnly: ctx.demo, skipOldNews: true });
  return new Map(
    incidents.map((i) => {
      const byUrl = new Map<string, NewsSource>();
      for (const { source } of i.updates) {
        if (!source) continue;
        const time = vnTime(source.publishedAt?.toISOString() ?? null);
        // `dd/MM HH:mm`, or the day alone when the article gives no time.
        const publishedAt = source.dateOnly ? (time?.slice(0, 5) ?? null) : time;
        byUrl.set(source.url, { outlet: source.name, url: source.url, publishedAt });
      }
      return [i.id, [...byUrl.values()]];
    }),
  );
}

type NameOf = (code: string | null | undefined) => string | null;

async function stationNamer(db: Db): Promise<NameOf> {
  const byCode = new Map((await listStations(db)).map((s) => [s.code, s.nameVi]));
  return (code) => (code ? (byCode.get(code) ?? code) : null);
}

function incidentBrief(i: IncidentSummaryDto, name: NameOf, sources: ReadonlyMap<string, NewsSource[]>) {
  return {
    id: i.id,
    origin: i.origin,
    ...(i.origin === 'news' && { sources: sources.get(i.id) ?? [] }),
    kind: i.kind,
    title: i.titleVi,
    place: i.placeVi,
    kmLabel: i.kmLabel,
    section: { prev: name(i.prevStationCode), next: name(i.nextStationCode) },
    stage: i.stage,
    active: i.active,
    stale: i.stale,
    expectedClearAt: vnTime(i.expectedClearAt),
    affected: i.affected.map((a) => ({ train: a.trainCode, serviceDate: a.serviceDate })),
  };
}

const forecast = (scheduled: string, expected: string | null, notBefore: string | null) => ({
  scheduled: vnTime(scheduled),
  expected: vnTime(expected),
  ...(expected === null && notBefore !== null && { notBefore: vnTime(notBefore) }),
});

/** `here`: the train stands at this stop. */
function stopBrief(s: StopEstimateDto, here: boolean, name: NameOf) {
  const departure = forecast(s.scheduledAt, s.expectedAt, s.notBefore);
  return {
    station: name(s.stationCode),
    ...(here && { trainIsHere: true }),
    ...(s.scheduledArriveAt === s.scheduledAt
      ? departure // one published time
      : {
          arrival: here
            ? { scheduled: vnTime(s.scheduledArriveAt), arrived: vnTime(s.expectedArriveAt) }
            : forecast(s.scheduledArriveAt, s.expectedArriveAt, s.arriveNotBefore),
          departure,
        }),
    delayMin: s.delayMin,
  };
}

/** Next stops listed in `train_status`. */
const NEXT_STOPS = 3;

const trainStatus = defineTool({
  name: 'train_status',
  description:
    'Live status of one train run now: its rail line, status (on_time, delayed, stopped, not_started, arrived), delay in minutes, ' +
    'estimated position as a km marker (on lines that have them) and the section between two stations (or the station it is at), the next ' +
    'stops with scheduled and expected Vietnam local times (dd/MM HH:mm), incidents that stopped it or that the news ' +
    'reported ahead of it, and the time of the last report. ' +
    'A stop gives arrival and departure apart when the timetable has both, else one time; trainIsHere=true means the train stands ' +
    'there now, so do not say it is expected to arrive. ' +
    'basis=timetable means nobody reported on this run: status, position and times are ' +
    'only the schedule. basis=reported means a report about the run is included. ' +
    'Use for "where is the train", "is it late", "when will it arrive".',
  input: z.object({
    code: z.string().min(1).describe('Train code, e.g. "SE1" (spaces and dashes are ignored, case-insensitive)'),
    date: z
      .string()
      .optional()
      .describe(
        'Service date the run left its origin, YYYY-MM-DD in Vietnam local time. Omit to get the run on the line now ' +
          '(else the next departure).',
      ),
  }),
  async run(db, args, ctx) {
    const live = liveService(db, ctx);
    const r = await live.trainLive(args.code, args.date || undefined);
    if (!r.ok) return toolError(r);
    const v = r.value;
    const [name, sources, line] = await Promise.all([stationNamer(db), newsSources(db, ctx), live.railLine(v.lineId)]);
    const at = name(v.atStationCode);
    return {
      train: v.trainCode,
      line: line?.nameVi ?? v.lineId,
      serviceDate: v.serviceDate,
      from: name(v.originCode),
      to: name(v.terminusCode),
      status: v.status,
      basis: v.basis,
      phase: v.phase,
      delayMin: v.delayMin,
      ...(v.kmLabel !== null && { kmLabel: v.kmLabel }),
      ...(at ? { atStation: at } : { section: { prev: name(v.prev?.code), next: name(v.next?.code) } }),
      ...(v.phase === 'stopped' && {
        stoppedSince: vnTime(v.stoppedSince),
        expectedResumeAt: vnTime(v.expectedResumeAt),
      }),
      nextStops: v.stops
        .filter((s) => !s.passed)
        .slice(0, NEXT_STOPS)
        .map((s) => stopBrief(s, s.stationCode === v.atStationCode, name)),
      incidents: v.incidents.map((i) => incidentBrief(i, name, sources)),
      lastReportAt: vnTime(v.lastReportAt),
      ...(v.otherLiveDates.length > 0 && { otherRunsOnLine: v.otherLiveDates }),
      note: liveNote(ctx),
    };
  },
});

/** Incidents listed in `incidents`: the list goes into the model's prompt. */
const MAX_INCIDENTS = 10;

const incidentsTool = defineTool({
  name: 'incidents',
  description:
    'Incidents on the North–South line; incidents on other lines are not tracked. Each has its kind (fallen tree, ' +
    'landslide, flooding, heavy rain, technical), place, km marker, stage (announced, handling, reopened, normal), expected reopening as Vietnam ' +
    'local dd/MM HH:mm and the affected train runs. ' +
    'origin=news: taken from the press, with sources (outlet, article url, publication time); its affected runs are those that ' +
    'had the place ahead of them when the news came out: they may have passed it since, and are not known to have stopped. ' +
    'Otherwise they are the runs it stopped. stale=true: no recent report, so how it ended is not known. Newest first, at most 10.',
  input: z.object({
    active: z
      .boolean()
      .optional()
      .describe('true: only current incidents, not those back to normal or without recent reports. Defaults to all visible incidents.'),
  }),
  async run(db, args, ctx) {
    const live = liveService(db, ctx);
    const list = await live.incidents(args.active);
    // Gone quiet is not over: without this, "any incidents now?" would get a plain no.
    const quiet = args.active && list.length === 0 ? (await live.incidents()).filter((i) => i.stale) : [];
    const [name, sources] = await Promise.all([stationNamer(db), newsSources(db, ctx)]);
    return {
      incidents: list.slice(0, MAX_INCIDENTS).map((i) => incidentBrief(i, name, sources)),
      ...(quiet.length > 0 && { withoutRecentReports: quiet.slice(0, MAX_INCIDENTS).map((i) => incidentBrief(i, name, sources)) }),
      ...(list.length === 0 && {
        note: !(ctx.demo || ctx.publishesNews)
          ? NOT_TRACKED
          : quiet.length > 0
            ? 'No incident has recent reports. How those in withoutRecentReports ended is not known: the line may still be closed there.'
            : 'No incidents reported on the North–South line; incidents on other lines are not tracked.',
      }),
      ...(list.length > MAX_INCIDENTS && { note: `Only the ${MAX_INCIDENTS} newest of ${list.length} incidents are listed.` }),
      source: liveNote(ctx),
    };
  },
});

/** Every assistant tool, in the order they are declared to the model. */
export const tools: readonly ToolSpec[] = [searchTrains, getTrain, getStation, nearestStationsTool, bookingLink, trainStatus, incidentsTool];

const byName = new Map(tools.map((t) => [t.name, t]));

/** Drops JSON Schema keys some providers (Gemini) reject, at every level. */
export function plainSchema(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(plainSchema);
  if (value === null || typeof value !== 'object') return value;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    if (k === '$schema' || k === 'additionalProperties') continue;
    out[k] = plainSchema(v);
  }
  return out;
}

/** The tools as provider-neutral declarations (parameters as plain JSON Schema). */
export function toolDecls(): LlmToolDecl[] {
  return tools.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: plainSchema(z.toJSONSchema(t.input, { io: 'input' })) as JsonSchema,
  }));
}

/**
 * Runs a tool call from the model. Validates `rawArgs` against the tool's
 * schema; unknown tools, invalid args and service errors come back as
 * `{ error }` objects, so the model can recover (e.g. ask which station).
 */
export async function runTool(db: Db, name: string, rawArgs: unknown, ctx: ToolContext): Promise<unknown> {
  const tool = byName.get(name);
  if (!tool) return toolError({ code: 'UNKNOWN_TOOL', message: `Unknown tool: ${name}` });
  const parsed = tool.input.safeParse(rawArgs ?? {});
  if (!parsed.success) {
    const message = parsed.error.issues
      .map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message))
      .join('; ');
    return toolError({ code: 'INVALID_ARGS', message });
  }
  return tool.run(db, parsed.data, ctx);
}
