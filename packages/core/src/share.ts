import { normalizeTrainCode } from './text';
import { isValidLocalDate, type LocalDate } from './time';

/** What a shared trip link carries: the train, its run, and optionally the leg the sender cares about. */
export type TripLink = { code: string; service: LocalDate; from?: string | undefined; to?: string | undefined };

const CODE = /^[A-ZĐ0-9]{1,8}$/;
const STATION = /^[A-Z]{2,4}$/;

/** `<base>/t/<code>?date=YYYY-MM-DD[&from=..&to=..]`; `base` may end in a slash. */
export function buildTripLink(base: string, trip: TripLink): string {
  const q = new URLSearchParams({ date: trip.service });
  if (trip.from) q.set('from', trip.from);
  if (trip.to) q.set('to', trip.to);
  return `${base.replace(/\/+$/, '')}/t/${encodeURIComponent(trip.code)}?${q.toString()}`;
}

/** Reads a trip back from a path code and query values; null when the code or date is invalid. Bad stations are dropped. */
export function parseTripParams(code: string, query: { date?: string | undefined; from?: string | undefined; to?: string | undefined }): TripLink | null {
  const c = normalizeTrainCode(code);
  const service = query.date ?? '';
  if (!CODE.test(c) || !isValidLocalDate(service)) return null;
  const station = (s: string | undefined) => {
    const u = s?.trim().toUpperCase();
    return u && STATION.test(u) ? u : undefined;
  };
  const from = station(query.from);
  const to = station(query.to);
  return { code: c, service, ...(from ? { from } : {}), ...(to ? { to } : {}) };
}
