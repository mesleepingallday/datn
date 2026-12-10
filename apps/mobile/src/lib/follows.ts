import { runKey } from '@vr/core';

export type Follow = {
  trainCode: string;
  serviceDate: string;
  fromCode?: string | undefined;
  toCode?: string | undefined;
  addedAt: string;
};

export function followKey(f: Pick<Follow, 'trainCode' | 'serviceDate'>): string {
  return runKey(f.trainCode, f.serviceDate);
}

export function findFollow(list: readonly Follow[], trainCode: string, serviceDate: string): Follow | undefined {
  return list.find((f) => f.trainCode === trainCode && f.serviceDate === serviceDate);
}

/** Adds `f`; an existing follow of the same run is replaced in place. */
export function addFollow(list: readonly Follow[], f: Follow): Follow[] {
  const key = followKey(f);
  const i = list.findIndex((x) => followKey(x) === key);
  if (i === -1) return [...list, f];
  const out = list.slice();
  out[i] = f;
  return out;
}

export function removeFollow(list: readonly Follow[], trainCode: string, serviceDate: string): Follow[] {
  return list.filter((f) => !(f.trainCode === trainCode && f.serviceDate === serviceDate));
}

const DAY_MS = 86_400_000;
const dayNumber = (d: string): number => Date.parse(`${d}T00:00:00Z`) / DAY_MS;

/** Drops follows whose service date is more than 3 days before `today` (YYYY-MM-DD). */
export function pruneFollows(list: readonly Follow[], today: string): Follow[] {
  const t = dayNumber(today);
  return list.filter((f) => {
    const d = dayNumber(f.serviceDate);
    return Number.isNaN(t) || Number.isNaN(d) || t - d <= 3;
  });
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const str = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

/** Never throws; entries that are not valid follows are dropped. */
export function parseFollows(raw: string | null): Follow[] {
  if (!raw) return [];
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(v)) return [];
  let out: Follow[] = [];
  for (const e of v) {
    if (typeof e !== 'object' || e === null) continue;
    const o = e as Record<string, unknown>;
    if (!str(o.trainCode) || !str(o.serviceDate) || !DATE.test(o.serviceDate) || !str(o.addedAt)) continue;
    out = addFollow(out, {
      trainCode: o.trainCode,
      serviceDate: o.serviceDate,
      fromCode: str(o.fromCode) ? o.fromCode : undefined,
      toCode: str(o.toCode) ? o.toCode : undefined,
      addedAt: o.addedAt,
    });
  }
  return out;
}

export function serializeFollows(list: readonly Follow[]): string {
  return JSON.stringify(list);
}
