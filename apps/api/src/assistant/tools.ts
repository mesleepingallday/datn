import type { LocalDate } from '@vr/core';
import { listStations, type Db } from '@vr/db';
import { z } from 'zod';
import { nearestStations, searchTrips, stationDetail, trainByCode, type Candidate, type ServiceError } from '../services';
import type { JsonSchema, LlmToolDecl } from './llm';

/** Per-request context; `today` is injected so results are deterministic in tests. */
export type ToolContext = { today: LocalDate };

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
    'local HH:mm. dayOffset is days after the date the train left its origin; null times are not published.',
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

/** Every assistant tool, in the order they are declared to the model. */
export const tools: readonly ToolSpec[] = [searchTrains, getTrain, getStation, nearestStationsTool, bookingLink];

const byName = new Map(tools.map((t) => [t.name, t]));

/** Drops JSON Schema keys some providers (Gemini) reject, at every level. */
function plainSchema(value: unknown): unknown {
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
