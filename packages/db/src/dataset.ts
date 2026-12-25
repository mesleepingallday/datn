import { isValidLocalDate, MAIN_LINE_ID, type LinePoint, type Train } from '@vr/core';
import { z } from 'zod';
import type { Station } from './queries';
import type { NetworkSeed } from './seed';

const nonEmpty = z.string().min(1);

const stationSchema = z.object({
  code: nonEmpty,
  nameVi: nonEmpty,
  nameEn: nonEmpty,
  province: nonEmpty,
  // Vietnam bounding box.
  lat: z.number().min(8).max(24),
  lng: z.number().min(102).max(110),
  facilities: z.array(z.string()),
  aliases: z.array(nonEmpty).optional().default([]),
});

const minute = z.number().int().min(0).max(1439).nullable();

const stopSchema = z.object({
  stationCode: nonEmpty,
  seq: z.number().int(),
  dayOffset: z.number().int().min(0),
  arrMin: minute,
  depMin: minute,
  km: z.number().min(0),
});

const trainSchema = z.object({
  code: nonEmpty,
  nameVi: nonEmpty,
  nameEn: nonEmpty,
  type: nonEmpty.optional(),
  lineId: nonEmpty,
  operatingDays: z.number().int().min(1).max(127),
  stops: z.array(stopSchema).min(2),
});

export type ValidationResult =
  | { ok: true; data: { stations: Station[]; trains: Train[] } }
  | { ok: false; errors: string[] };

function formatIssues(label: string, error: z.ZodError): string[] {
  return error.issues.map((i) => `${label}${i.path.length ? ` ${i.path.join('.')}` : ''}: ${i.message}`);
}

function parseList<T>(
  input: unknown,
  schema: z.ZodType<T>,
  noun: string,
  errors: string[],
): (T | null)[] {
  if (!Array.isArray(input)) {
    errors.push(`${noun}s: expected an array`);
    return [];
  }
  return input.map((item, i) => {
    const r = schema.safeParse(item);
    if (r.success) return r.data;
    errors.push(...formatIssues(`${noun}[${i}]`, r.error));
    return null;
  });
}

function checkTrain(t: z.infer<typeof trainSchema>, known: Set<string>, errors: string[]): void {
  let prevSeq: number | null = null;
  let prevKm = 0;
  let prevDepAbs: number | null = null;
  const last = t.stops.length - 1;
  for (const c of duplicates(t.stops.map((s) => s.stationCode))) errors.push(`${t.code} repeats station ${c}`);
  for (const [i, s] of t.stops.entries()) {
    const at = `${t.code} stop ${s.seq}`;
    if (!known.has(s.stationCode)) errors.push(`${at}: unknown station ${s.stationCode}`);
    if (prevSeq !== null) {
      if (s.seq <= prevSeq) errors.push(`${at}: seq must be strictly increasing`);
      if (s.km <= prevKm) errors.push(`${at}: km must be strictly increasing`);
    }
    prevSeq = s.seq;
    prevKm = s.km;

    if (s.arrMin === null && s.depMin === null) {
      errors.push(`${at}: stop has no arrival or departure time`);
      continue;
    }
    if (i === 0 && s.arrMin !== null) errors.push(`${at}: origin stop must not have an arrival time`);
    if (i === last && s.depMin !== null) errors.push(`${at}: terminus stop must not have a departure time`);
    if (i > 0 && i < last && s.depMin === null) {
      errors.push(`${at}: intermediate stop has no departure time`);
    }
    if (s.arrMin !== null && s.depMin !== null && s.arrMin > s.depMin) {
      errors.push(`${at}: arrival is after departure`);
    }
    const base = s.dayOffset * 1440;
    if (prevDepAbs !== null) {
      if (s.arrMin !== null) {
        if (base + s.arrMin < prevDepAbs) errors.push(`${at}: arrival is before previous departure`);
      } else if (s.depMin !== null && base + s.depMin < prevDepAbs) {
        errors.push(`${at}: time goes backwards`);
      }
    }
    prevDepAbs = base + (s.depMin ?? s.arrMin ?? 0);
  }
}

function duplicates(codes: string[]): string[] {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const c of codes) (seen.has(c) ? dup : seen).add(c);
  return [...dup];
}

const trackPointSchema = z.object({
  lat: z.number().finite().min(8).max(24),
  lng: z.number().finite().min(102).max(110),
  km: z.number().finite(),
});

export type TrackValidationResult = { ok: true; pointCount: number } | { ok: false; errors: string[] };

/** Validates the shape of one line's track in `data/curated/line-tracks.json`. */
export function validateTrack(track: unknown): TrackValidationResult {
  const points = (track as { points?: unknown } | null)?.points;
  if (!Array.isArray(points)) return { ok: false, errors: ['track: points must be an array'] };
  const errors: string[] = [];
  if (points.length < 2) errors.push('track: needs at least 2 points');
  let prevKm: number | null = null;
  for (const [i, raw] of points.entries()) {
    const r = trackPointSchema.safeParse(raw);
    if (!r.success) {
      errors.push(...formatIssues(`track point[${i}]`, r.error));
      prevKm = null;
      continue;
    }
    if (prevKm !== null && r.data.km <= prevKm) errors.push(`track point[${i}]: km must be strictly increasing`);
    prevKm = r.data.km;
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, pointCount: points.length };
}

export function validateDataset(stationsInput: unknown, trainsInput: unknown): ValidationResult {
  const errors: string[] = [];
  const stations = parseList(stationsInput, stationSchema, 'station', errors);
  const trains = parseList(trainsInput, trainSchema, 'train', errors);
  const okStations = stations.filter((s) => s !== null);
  const okTrains = trains.filter((t) => t !== null);

  for (const c of duplicates(okStations.map((s) => s.code))) errors.push(`duplicate station code ${c}`);
  for (const c of duplicates(okTrains.map((t) => t.code))) errors.push(`duplicate train code ${c}`);

  // Include codes of stations that failed their own schema, to avoid cascading errors.
  const known = new Set(okStations.map((s) => s.code));
  if (Array.isArray(stationsInput)) {
    for (const raw of stationsInput) {
      const code = (raw as { code?: unknown } | null)?.code;
      if (typeof code === 'string') known.add(code);
    }
  }
  for (const t of okTrains) checkTrain(t, known, errors);

  if (errors.length > 0) return { ok: false, errors };
  // `type` is retained at runtime; the core Train type has no such field.
  return { ok: true, data: { stations: okStations, trains: okTrains } };
}

const lineSchema = z.object({
  id: nonEmpty,
  nameVi: nonEmpty,
  nameEn: nonEmpty,
  shortVi: nonEmpty,
  shortEn: nonEmpty,
  kmMarkers: z.boolean(),
  timetableDate: z.string().refine(isValidLocalDate, 'must be a valid YYYY-MM-DD').nullable(),
  stations: z.array(z.object({ code: nonEmpty, km: z.number().min(0) })).min(2),
});
type Line = z.infer<typeof lineSchema>;

export type NetworkValidationResult =
  | { ok: true; data: { stations: Station[]; trains: Train[] } & Pick<NetworkSeed, 'lines' | 'tracks'> }
  | { ok: false; errors: string[] };

function checkLine(line: Line, known: Set<string>, errors: string[]): void {
  for (const c of duplicates(line.stations.map((s) => s.code))) errors.push(`line ${line.id} repeats station ${c}`);
  for (const [i, s] of line.stations.entries()) {
    if (!known.has(s.code)) errors.push(`line ${line.id}: unknown station ${s.code}`);
    const prev = line.stations[i - 1];
    if (prev && s.km <= prev.km) errors.push(`line ${line.id} station ${s.code}: km must be strictly increasing`);
  }
}

/** A train runs one way along its line, and calls only at that line's stations. */
function checkTrainOnLine(train: Train, line: Line | undefined, errors: string[]): void {
  if (!line) {
    errors.push(`${train.code}: unknown line ${train.lineId}`);
    return;
  }
  const kmOf = new Map(line.stations.map((s) => [s.code, s.km]));
  const off = train.stops.filter((s) => !kmOf.has(s.stationCode));
  for (const s of off) errors.push(`${train.code}: station ${s.stationCode} is not on line ${line.id}`);
  if (off.length > 0) return;
  const km = train.stops.map((s) => kmOf.get(s.stationCode)!);
  const steps = km.slice(1).map((to, i) => to - km[i]!);
  if (!steps.every((d) => d > 0) && !steps.every((d) => d < 0)) {
    errors.push(`${train.code}: km on line ${line.id} must only rise or only fall`);
  }
}

function checkTrack(line: Line, track: unknown, errors: string[]): LinePoint[] {
  if (track === undefined) {
    errors.push(`line ${line.id}: no track`);
    return [];
  }
  const checked = validateTrack(track);
  if (!checked.ok) {
    errors.push(...checked.errors.map((e) => `line ${line.id} ${e}`));
    return [];
  }
  const points = (track as { points: LinePoint[] }).points.map(({ lat, lng, km }) => ({ lat, lng, km }));
  const [from, to] = [points[0]!.km, points.at(-1)!.km];
  const [first, last] = [line.stations[0]!.km, line.stations.at(-1)!.km];
  if (from > first || to < last) {
    errors.push(`line ${line.id}: the track goes from km ${from} to ${to}, the line from km ${first} to ${last}`);
  }
  return points;
}

/**
 * Validates the whole network: `trains` are those of both sources, `lines` and
 * `tracks` the contents of `lines.json` and `line-tracks.json`.
 */
export function validateNetwork(
  stationsInput: unknown,
  trainsInput: unknown,
  linesInput: unknown,
  tracksInput: unknown,
): NetworkValidationResult {
  const dataset = validateDataset(stationsInput, trainsInput);
  if (!dataset.ok) return dataset;
  const { stations, trains } = dataset.data;

  const errors: string[] = [];
  const parsed = parseList((linesInput as { lines?: unknown } | null)?.lines, lineSchema, 'line', errors);
  const lines = parsed.filter((l) => l !== null);
  // With a line missing or malformed, the rest would only repeat that.
  if (errors.length > 0) return { ok: false, errors };

  for (const id of duplicates(lines.map((l) => l.id))) errors.push(`duplicate line id ${id}`);
  const byId = new Map(lines.map((l) => [l.id, l]));
  if (!byId.has(MAIN_LINE_ID)) errors.push(`lines: the main line ${MAIN_LINE_ID} is missing`);

  const known = new Set(stations.map((s) => s.code));
  for (const line of byId.values()) checkLine(line, known, errors);
  for (const train of trains) checkTrainOnLine(train, byId.get(train.lineId), errors);

  const given = (tracksInput as { lines?: Record<string, unknown> } | null)?.lines ?? {};
  for (const id of Object.keys(given)) if (!byId.has(id)) errors.push(`track of unknown line ${id}`);
  const tracks = Object.fromEntries([...byId.values()].map((l) => [l.id, checkTrack(l, given[l.id], errors)]));

  return errors.length > 0 ? { ok: false, errors } : { ok: true, data: { stations, trains, lines, tracks } };
}
