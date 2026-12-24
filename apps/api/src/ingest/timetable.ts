import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { diffTimetable, isEmptyDiff, tenthsOfKm, type TimetableDiff } from '@vr/core';
import {
  applyTimetable,
  findRejection,
  findVersion,
  insertVersion,
  listTrains,
  updateVersion,
  upsertSource,
  validateDataset,
  type Db,
  type StationInput,
} from '@vr/db';
import { convertGiotaugiave, rawTrainsOf, type CuratedTrain, type StationCoord } from '@vr/scraper';
import { z } from 'zod';
import type { FetchText } from './http';
import { implausibility } from './plausibility';
import { TIMETABLE_SOURCE as SOURCE } from './sources';

/**
 * Syncs the official timetable. A change is not applied when it is first seen:
 * it becomes a candidate version, confirmed when a later fetch gives it again
 * with no different valid table in between.
 */

export type SyncResult = {
  outcome: 'unchanged' | 'candidate' | 'applied' | 'rejected' | 'skipped';
  reason?: string;
  diff?: TimetableDiff;
};

const MIN_TRAINS = 8;
const COORDS = new URL('../../../../data/curated/station-coords.json', import.meta.url);

const time = z.object({ gioDi: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d:00$/), ngaySo: z.number().int().min(0).max(3) });
const tableSchema = z.object({
  chieu: z.enum(['L', 'C']),
  macTaus: z.array(z.string().min(1)),
  rows: z.array(z.object({ maGa: z.string().min(1), tenGa: z.string(), km: z.number(), gioTaus: z.record(z.string(), time) })),
});

type Timetable = { stations: StationInput[]; trains: CuratedTrain[] };
type Content =
  | { ok: true; raw: unknown; hash: string; data: Timetable }
  | { ok: false; raw: unknown; hash: string; reason: string };

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

/** The same for the same timetable, whatever the order of keys, rows and trains in the response. */
function hashTrains(trains: CuratedTrain[]): string {
  const canonical = [...trains]
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((t) => [
      t.code,
      t.nameVi,
      t.nameEn,
      t.operatingDays,
      t.stops.map((s) => [s.stationCode, s.dayOffset, s.arrMin, s.depMin, tenthsOfKm(s.km)]),
    ]);
  return sha256(JSON.stringify(canonical));
}

/** The database cannot store NUL in a text or JSON value. */
function refuseNul(key: string, value: unknown): unknown {
  if (key.includes('\0') || (typeof value === 'string' && value.includes('\0'))) throw new Error('NUL in JSON');
  return value;
}

/** Null when the text is not JSON we can store. */
function parseJson(text: string): { value: unknown } | null {
  try {
    return { value: JSON.parse(text, refuseNul) };
  } catch {
    return null;
  }
}

/** Turns the two responses into our dataset, or says why they cannot be used. */
function readContent(textL: string, textC: string): Content {
  const L = parseJson(textL);
  const C = parseJson(textC);
  const raw = L && C ? { L: L.value, C: C.value } : null;
  const reject = (reason: string, hash = sha256(JSON.stringify([textL, textC]))): Content => ({
    ok: false,
    raw,
    hash,
    reason,
  });

  if (!raw) return reject('bad_format');
  const tables = z.tuple([tableSchema, tableSchema]).safeParse([raw.L, raw.C]);
  if (!tables.success) return reject('bad_format');
  if (tables.data.some((t) => t.rows.length === 0 || t.macTaus.length === 0)) return reject('empty');

  const rawTrains = tables.data.flatMap((table, i) => {
    // The rows run along the line, whatever order they arrive in.
    const rows = [...table.rows].sort((a, b) => a.km - b.km);
    return rawTrainsOf({ ...table, rows }, `${SOURCE.url}/${i === 0 ? 'L' : 'C'}`);
  });
  if (rawTrains.length < MIN_TRAINS) return reject('too_few_trains');

  const coords = JSON.parse(readFileSync(COORDS, 'utf8')) as StationCoord[];
  const known = new Set(coords.map((c) => c.code));
  const unknown = rawTrains.flatMap((t) => t.stops).find((s) => !known.has(s.maGa));
  if (unknown) return reject(`unknown_station:${unknown.maGa}`);

  const data = convertGiotaugiave(rawTrains, coords);
  const hash = hashTrains(data.trains);
  const checked = validateDataset(data.stations, data.trains);
  if (!checked.ok) return reject(`invalid:${checked.errors[0]}`, hash);
  return { ok: true, raw, hash, data };
}

/** A fetch that fails throws and changes nothing; "rejected" is about what was fetched. */
export async function syncTimetable(deps: {
  db: Db;
  fetchText: FetchText;
  now: () => Date;
  /** Asked after the fetch: true drops what was fetched, and nothing is written. */
  skip?: () => boolean;
}): Promise<SyncResult> {
  const { db, fetchText } = deps;
  const { id: sourceId, name, kind, url, hosts } = SOURCE;
  await upsertSource(db, { id: sourceId, name, kind, url });
  const [textL, textC] = await Promise.all([fetchText(`${url}/L`, hosts), fetchText(`${url}/C`, hosts)]);
  const content = readContent(textL, textC);
  const at = deps.now();
  const { raw, hash } = content;
  const version = { id: randomUUID(), sourceId, contentHash: hash, raw, fetchedAt: at, lastSeenAt: at };

  return db.transaction(async (tx): Promise<SyncResult> => {
    if (deps.skip?.()) return { outcome: 'skipped' };
    const reject = async (reason: string): Promise<SyncResult> => {
      const seen = await findRejection(tx, sourceId, hash, reason);
      if (seen) await updateVersion(tx, seen.id, { lastSeenAt: at });
      else await insertVersion(tx, { ...version, status: 'rejected', rejectReason: reason });
      return { outcome: 'rejected', reason };
    };
    if (!content.ok) return reject(content.reason);

    const current = await listTrains(tx, { source: 'thongnhat' });
    const implausible = implausibility(current, content.data.trains);
    if (implausible) return reject(`implausible:${implausible}`);

    const active = await findVersion(tx, sourceId, 'active');
    const candidate = await findVersion(tx, sourceId, 'candidate');
    const confirmed = candidate?.contentHash === hash ? candidate : null;
    // Compared with the data in use, not with the last version: a reseed changes only the former.
    const diff = diffTimetable(current, content.data.trains);
    const same = isEmptyDiff(diff);

    if (candidate && !confirmed) {
      await updateVersion(tx, candidate.id, { status: 'rejected', rejectReason: 'not_confirmed' });
    }
    if (same && !confirmed && active?.contentHash === hash) {
      await updateVersion(tx, active.id, { lastSeenAt: at });
      return { outcome: 'unchanged' };
    }
    if (!same && !confirmed) {
      await insertVersion(tx, { ...version, status: 'candidate', diff });
      return { outcome: 'candidate', diff };
    }

    // This content becomes the active version. The old one goes first: only one may be active.
    if (active) await updateVersion(tx, active.id, { status: 'superseded' });
    const activated = { status: 'active' as const, diff: same ? null : diff };
    if (confirmed) await updateVersion(tx, confirmed.id, { ...activated, lastSeenAt: at });
    else await insertVersion(tx, { ...version, ...activated });
    if (same) return { outcome: 'unchanged' };
    await applyTimetable(tx, content.data);
    return { outcome: 'applied', diff };
  });
}
