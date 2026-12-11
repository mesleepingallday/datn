import { isValidLocalDate, searchJourneys, stationCalls, vnToday, type Journey, type StationCall } from '@vr/core';
import { getTrain, listStations, listTrains, loadTrainsServing, type Db, type Station } from '@vr/db';
import { haversineKm, resolveStation } from './stations';

export type Candidate = Pick<Station, 'code' | 'nameVi' | 'nameEn'>;

export type ServiceError = { ok: false; code: string; message: string; candidates?: Candidate[] };
export type ServiceResult<T> = { ok: true; value: T } | ServiceError;

const ok = <T>(value: T): ServiceResult<T> => ({ ok: true, value });
const fail = (code: string, message: string, candidates?: Candidate[]): ServiceError =>
  candidates ? { ok: false, code, message, candidates } : { ok: false, code, message };

/** HTTP status for a service error code: 404 for *_NOT_FOUND, else 400. */
export function errorStatus(code: string): 400 | 404 {
  return code.endsWith('_NOT_FOUND') ? 404 : 400;
}

/** resolveStation, mapped to STATION_NOT_FOUND / AMBIGUOUS_STATION errors. */
async function resolveOrFail(db: Db, input: string): Promise<ServiceResult<Station>> {
  const r = await resolveStation(db, input);
  if (r.kind === 'found') return ok(r.station);
  if (r.kind === 'none') return fail('STATION_NOT_FOUND', `Station not found: ${input}`);
  return fail(
    'AMBIGUOUS_STATION',
    `Station "${input}" is ambiguous: ${r.candidates.map((s) => s.nameVi).join(', ')}`,
    r.candidates.map(({ code, nameVi, nameEn }) => ({ code, nameVi, nameEn })),
  );
}

export type SearchTripsResult = { from: Station; to: Station; date: string; journeys: Journey[] };

export async function searchTrips(
  db: Db,
  input: { from: string; to: string; date?: string | undefined },
  now: Date = new Date(),
): Promise<ServiceResult<SearchTripsResult>> {
  const date = input.date || vnToday(now);
  if (!isValidLocalDate(date)) return fail('INVALID_DATE', 'date must be a valid YYYY-MM-DD');
  const [from, to] = await Promise.all([resolveOrFail(db, input.from), resolveOrFail(db, input.to)]);
  if (!from.ok) return from;
  if (!to.ok) return to;
  if (from.value.code === to.value.code) return fail('SAME_STATION', 'from and to must differ');
  const trains = await loadTrainsServing(db, from.value.code, to.value.code);
  return ok({
    from: from.value,
    to: to.value,
    date,
    journeys: searchJourneys(trains, from.value.code, to.value.code, date),
  });
}

/** "SE 1", "se-1" -> "SE1". */
export function normalizeTrainCode(code: string): string {
  return code.replace(/[\s-]+/g, '').toUpperCase();
}

/** Look up a train by code; "SE 1", "se-1" -> "SE1". */
export async function trainByCode(db: Db, code: string) {
  const train = await getTrain(db, normalizeTrainCode(code));
  return train ? ok(train) : fail('TRAIN_NOT_FOUND', 'Train not found');
}

/** Station by code, alias or name (resolveStation) plus the trains calling there. */
export async function stationDetail(
  db: Db,
  input: string,
): Promise<ServiceResult<{ station: Station; calls: StationCall[] }>> {
  const r = await resolveOrFail(db, input);
  if (!r.ok) return r;
  return ok({ station: r.value, calls: stationCalls(await listTrains(db), r.value.code) });
}

export type NearestStation = Station & { distanceKm: number };

export async function nearestStations(db: Db, lat: number, lng: number, limit: number): Promise<NearestStation[]> {
  const ranked = (await listStations(db))
    .map((s) => ({ ...s, distanceKm: Math.round(haversineKm(lat, lng, s.lat, s.lng) * 10) / 10 }))
    .sort((a, b) => a.distanceKm - b.distanceKm);
  return ranked.slice(0, limit);
}
