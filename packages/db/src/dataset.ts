import { MAIN_LINE_ID, type Train } from '@vr/core';
import { z } from 'zod';
import type { Station } from './queries';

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
  type: z.enum(['SE', 'TN']).optional(),
  lineId: nonEmpty.optional().default(MAIN_LINE_ID),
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

/** Validates the shape of `data/curated/line-track.json`. */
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
