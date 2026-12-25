import { runKey } from '@vr/core';

export type Follow = {
  trainCode: string;
  serviceDate: string;
  fromCode?: string | undefined;
  toCode?: string | undefined;
  addedAt: string;
  /** The epoch whose boarding reminder was given ('' in real time); a new demo scenario reminds afresh. */
  remindedIn?: string | undefined;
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

/** Notes that the run's boarding reminder was given in `epoch`. */
export function markReminded(list: readonly Follow[], trainCode: string, serviceDate: string, epoch: string): Follow[] {
  return list.map((f) => (f.trainCode === trainCode && f.serviceDate === serviceDate ? { ...f, remindedIn: epoch } : f));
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
      remindedIn: typeof o.remindedIn === 'string' ? o.remindedIn : undefined,
    });
  }
  return out;
}

export function serializeFollows(list: readonly Follow[]): string {
  return JSON.stringify(list);
}

/** What `vr.follows` holds: the follows plus the notice cursor (so a cold start does not re-alert). */
export type FollowsStore = {
  follows: Follow[];
  cursor: { since: string; epoch: string } | null;
};

/** Never throws. A bare array (follows only) is accepted. */
export function parseFollowsStore(raw: string | null): FollowsStore {
  if (!raw) return { follows: [], cursor: null };
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return { follows: [], cursor: null };
  }
  if (Array.isArray(v)) return { follows: parseFollows(raw), cursor: null };
  if (typeof v !== 'object' || v === null) return { follows: [], cursor: null };
  const o = v as Record<string, unknown>;
  const follows = Array.isArray(o.follows) ? parseFollows(JSON.stringify(o.follows)) : [];
  const c = o.cursor as Record<string, unknown> | null | undefined;
  const cursor =
    typeof c === 'object' && c !== null && str(c.since) && typeof c.epoch === 'string' ? { since: c.since, epoch: c.epoch } : null;
  return { follows, cursor };
}

export function serializeFollowsStore(store: FollowsStore): string {
  return JSON.stringify(store);
}

/**
 * The store once a stored read arrives after the app already ran without it (the read timed out):
 * stored follows plus any followed since, and the newer cursor if one was set meanwhile.
 */
export function mergeLateStore(stored: FollowsStore, current: FollowsStore): FollowsStore {
  let follows = stored.follows;
  for (const f of current.follows) follows = addFollow(follows, f);
  return { follows, cursor: current.cursor ?? stored.cursor };
}
