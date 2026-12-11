import { dayDiff, splitLocal } from './format';

/** The fields of a journey the results helpers read (fits both `Journey` and `JourneyDto`). */
export type JourneyFacts = {
  departLocal: string;
  arriveLocal: string;
  durationMin: number;
};

export type JourneyTag = 'fastest' | 'overnight';

/** Whole days between departure and arrival (VN wall clock): 0 same day, 1 next day … */
export function dayDelta(j: Pick<JourneyFacts, 'departLocal' | 'arriveLocal'>): number {
  return dayDiff(splitLocal(j.departLocal).date, splitLocal(j.arriveLocal).date);
}

/**
 * Tags for each journey, in list order. Fastest: the minimum `durationMin`, ties included, but
 * only when there are 2 or more journeys. Overnight: arrives on a later date than it departs.
 */
export function journeyTags(journeys: readonly JourneyFacts[]): JourneyTag[][] {
  const min = journeys.length >= 2 ? Math.min(...journeys.map((j) => j.durationMin)) : null;
  return journeys.map((j) => {
    const tags: JourneyTag[] = [];
    if (min !== null && j.durationMin === min) tags.push('fastest');
    if (dayDelta(j) > 0) tags.push('overnight');
    return tags;
  });
}

/**
 * A row's spoken label from already-translated sentences (main sentence, stops and distance,
 * tags): trims, drops empty parts and ends each with a full stop.
 */
export function rowSentence(parts: readonly string[]): string {
  return parts
    .map((p) => p.trim())
    .filter((p) => p.length > 0)
    .map((p) => (/[.!?]$/.test(p) ? p : `${p}.`))
    .join(' ');
}
