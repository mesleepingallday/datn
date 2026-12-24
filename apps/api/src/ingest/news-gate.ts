import { normalizeTrainCode, toInstant, vnToday, type IncidentKind, type IncidentStage, type LocalDate } from '@vr/core';
import { hasLocationConflict, isAroundOneStation, isAtOtherStation, isAtSmallStations, isElsewhere, parseKm, resolveLocation, sharesPlace } from './location';
import {
  earliestDay, isDoubtfulDelay, isForecast, isForTomorrow, isNoEvent, isNotLive, isOtherDay, isWarning, MAX_DAYS_SINCE, namesDisruption, namesEvent, namesOtherDay,
  namesOtherLine, namesReopeningDay, plansDisruption, reopeningDay, saysReopened, saysUnaffected, statesDisruption, withoutSpeaker,
} from './news-claims';
import { MAX_QUOTE_LENGTH, MAX_TRAINS, type Extraction } from './news-extract';
import { cleanText, passagesOf, type Passage } from './news-text';
import type { LinePlace } from './places';

/**
 * News is published with no human review. These checks decide in code what the
 * model's reading of an article may tell passengers; when in doubt they refuse.
 */

export type IncidentDraft = {
  kind: IncidentKind;
  stage: IncidentStage;
  km: number;
  kmEnd: number | null;
  /** The km is from the article; otherwise it is computed from the stations named. */
  kmReported: boolean;
  placeVi: string;
  placeEn: string;
  /** The section is only the way to the next stations around the one that the article names. */
  oneStation?: true;
  /** The day on which trains passed again, when the stage sentence names it; null for a closed line. */
  reopenedOn: LocalDate | null;
  /** The place is known from stations alone where no passenger train stops. */
  smallStations?: true;
  delays: { trainCode: string; delayMin: number }[];
};

export type RejectReason =
  | 'not_incident'
  | 'no_disruption'
  | 'other_line'
  | 'stale'
  | 'ungrounded'
  | 'no_location'
  | 'location_conflict'
  /** The second reading (news-verify.ts) did not confirm the draft. The gate itself never gives this. */
  | 'not_confirmed';

/** What was wrong with a quote, where another sentence of the article may do better. */
export type QuoteProblem = 'location_not_found' | 'no_place' | 'unclear_place' | 'stage_not_found' | 'not_open' | 'stage_elsewhere' | 'other_line_place';

export type GateInput = {
  extraction: Extraction;
  /** The article as the model saw it: title, newline, body. */
  articleText: string;
  publishedAt: Date;
  /** The source gave a date without a time of day. */
  dateOnly: boolean;
  /** The real time, never the demo clock. */
  now: Date;
  /** The stations of the line, ordered by km. */
  line: LinePlace[];
  trainCodes: ReadonlySet<string>;
  /** Names of the stations that only other lines have. */
  otherStations: string[];
  /** Codes of the trains that run on other lines. */
  otherTrainCodes: ReadonlySet<string>;
};

const MINUTE = 60_000;
const MAX_AGE_MS = 12 * 60 * MINUTE;
const MAX_AHEAD_MS = 10 * MINUTE;
const DELAY_MAX_AGE_MS = 60 * MINUTE;
const MIN_DELAY_MIN = 5;
const MAX_DELAY_MIN = 1440;
/** How long ago a closure that has just ended may have begun. */
const MAX_CLOSURE_DAYS = 30;

const HOUR_UNIT = '(?:giờ|tiếng|h)';
const MINUTE_UNIT = "(?:phút|ph|p|')";
const LATE = '(?<![\\p{L}\\d])(?:chậm|trễ|muộn)(?:\\s+(?:trễ|muộn|giờ))*(?![\\p{L}\\d])';
const ABOUT = '(?:khoảng|gần|hơn|trên|tầm|chừng|ít nhất)\\s+';
const LATE_WORD = new RegExp(LATE, 'gu');
const LATE_BY = new RegExp(
  `${LATE}\\s+(?:${ABOUT})*(?:(\\d+)\\s*${HOUR_UNIT}(?:\\s*(\\d{1,2})\\s*${MINUTE_UNIT}|(\\d{2}))?|(\\d+)\\s*${MINUTE_UNIT})(?![\\p{L}\\d])`,
  'gu',
);
const NOT_LATE = /(?<!\p{L})(?:không|chưa|hết|khỏi)\s+(?:\p{L}+\s+)?(?:chậm|trễ|muộn)/u;
/** What follows a duration that is one end of a range, one of a list, not complete, or a time of day. */
const MORE_TIME = new RegExp(`^\\s*(?:(?:[-–—~,/]|đến|tới|và|hoặc|hay)?\\s*(?:${ABOUT})*\\d|rưỡi|sáng|trưa|chiều|tối|đêm)`, 'u');

/** The one delay `quote` states, in minutes; null when it states none, a range or several. */
export function parseDelayMin(quote: string): number | null {
  const text = cleanText(quote).toLowerCase();
  if (NOT_LATE.test(text)) return null;
  const found = [...text.matchAll(LATE_BY)];
  // A delay without a clear number may be that of the train we ask about.
  if (found.length === 0 || found.length !== [...text.matchAll(LATE_WORD)].length) return null;
  const minutes = new Set<number>();
  for (const m of found) {
    if (MORE_TIME.test(text.slice(m.index + m[0].length))) return null;
    const [, hours, afterHours, short, only] = m;
    minutes.add(only !== undefined ? Number(only) : Number(hours) * 60 + Number(afterHours ?? short ?? 0));
  }
  return minutes.size === 1 ? [...minutes][0]! : null;
}

const CODE = '(?<![\\p{L}\\d])\\p{Lu}{1,4}\\d{1,3}(?![\\p{L}\\d])';
const TRAIN_CODE = new RegExp(CODE, 'gu');
/** Codes that share one statement: "SE1, SE3 và tàu SE5". */
const TRAIN_LIST = new RegExp(`${CODE}(?:\\s*(?:,|và|/|&)\\s*(?:tàu\\s+)?${CODE})*`, 'gu');

/** Whether `quote` speaks of `code`, and of other trains only in one list with it. */
function isAboutTrain(quote: string, code: string): boolean {
  const lists = cleanText(quote).match(TRAIN_LIST) ?? [];
  return lists.length > 0 && lists.every((list) => list.match(TRAIN_CODE)!.includes(code));
}

/** The first part of a range of numbers just before the quote, as in "2 - 3 giờ" or "2 đến 3". */
const RANGE_BEFORE = new RegExp(`\\d\\s*(?:${HOUR_UNIT}|${MINUTE_UNIT})?\\s*(?:[-–—~]|đến|tới)\\s*\\d*\\s*$`, 'u');

/** A quote from the middle of a sentence often comes with a capital that the article does not have. */
const asWritten = (quote: string, article: string): string => {
  const lowered = quote.charAt(0).toLowerCase() + quote.slice(1);
  return find(quote, article).length === 0 && find(lowered, article).length > 0 ? lowered : quote;
};
/** `quote` in its sentences; none when it is too long or not in the article. */
const find = (quote: string, article: string): Passage[] => (quote.length > MAX_QUOTE_LENGTH ? [] : passagesOf(quote, article));

/** Whether a sentence states the delay in `quote` as a fact of today, and `quote` is not part of a longer time. */
function isFirmDelay({ text, start, end }: Passage, today: LocalDate): boolean {
  const s = text.toLowerCase();
  if (MORE_TIME.test(s.slice(end)) || RANGE_BEFORE.test(s.slice(0, start))) return false;
  return !NOT_LATE.test(s) && !isDoubtfulDelay(text) && !namesOtherDay(text, today, { todayOnly: true });
}

/** The delays that may be published. A train reported twice is kept only if all its reports hold and agree. */
function acceptedDelays({ extraction, articleText, publishedAt, dateOnly, now, trainCodes }: GateInput): IncidentDraft['delays'] {
  if (dateOnly || now.getTime() - publishedAt.getTime() > DELAY_MAX_AGE_MS || extraction.trains.length > MAX_TRAINS) return [];
  const today = vnToday(now);
  const reports = new Map<string, Set<number | null>>();
  for (const { code, delayQuote } of extraction.trains) {
    const trainCode = normalizeTrainCode(code);
    const passages = find(delayQuote, articleText);
    const holds =
      trainCodes.has(trainCode) && isAboutTrain(delayQuote, trainCode) && passages.length > 0 && passages.every((p) => isFirmDelay(p, today));
    const min = holds ? parseDelayMin(delayQuote) : null;
    const accepted = min !== null && min >= MIN_DELAY_MIN && min <= MAX_DELAY_MIN ? min : null;
    reports.set(trainCode, (reports.get(trainCode) ?? new Set()).add(accepted));
  }
  return [...reports].flatMap(([trainCode, values]) => {
    const [delayMin] = values;
    return values.size === 1 && delayMin != null ? [{ trainCode, delayMin }] : [];
  });
}

/** The day of the event: as the location sentence names it, else as the model does. */
const eventDay = (e: Extraction, places: Passage[], today: LocalDate): LocalDate | null => earliestDay(places.map((p) => p.text).join(' '), today) ?? e.occurredOn;

/** Whether the publish time is too long ago or in the future. Written so that an invalid date is stale. */
function isOldArticle(publishedAt: Date, now: Date): boolean {
  const age = now.getTime() - publishedAt.getTime();
  return !(age <= MAX_AGE_MS && age >= -MAX_AHEAD_MS);
}

/**
 * Decides whether an extracted incident may be published. The first failed
 * check gives the reason. The model's answers come first, then the words of the
 * title and of every sentence that holds a quote, wherever the quote occurs.
 */
export function gate(input: GateInput): { ok: true; draft: IncidentDraft } | { ok: false; reason: RejectReason; problems: QuoteProblem[] } {
  const { articleText, line, publishedAt, dateOnly, now } = input;
  const e = {
    ...input.extraction,
    locationQuote: asWritten(input.extraction.locationQuote, articleText),
    stageQuote: asWritten(input.extraction.stageQuote, articleText),
  };
  const reject = (reason: RejectReason, ...problems: QuoteProblem[]) => ({ ok: false as const, reason, problems });

  if (!e.isCurrentIncident) return reject('not_incident');
  if (!e.disruptsTrains) return reject('no_disruption');
  if (e.line !== 'north_south') return reject('other_line');

  const title = articleText.split('\n', 1)[0]!;
  const places = find(e.locationQuote, articleText);
  const stages = find(e.stageQuote, articleText);
  const texts = [title, ...places.map((p) => p.text), ...stages.map((p) => p.text)];
  if (texts.some(isNotLive) || isWarning(title) || places.some((p) => isForecast(p) || isNoEvent(p.text))) return reject('not_incident');
  if ([title, ...places.map((p) => p.text)].some(isForTomorrow)) return reject('not_incident');
  // A plan for the repair is no doubt about an event that the location sentence states as a fact.
  const isFact = places.length > 0 && places.every((p) => statesDisruption(p.text));
  const isRepairPlan = (text: string) => isFact && !plansDisruption(text);
  // Repairs come with plans, and the reopened stages have a stricter check below.
  if (e.stage === 'announced' && stages.some((p) => isForTomorrow(p.text) || (isForecast(p) && !isRepairPlan(p.text)))) return reject('not_incident');
  if (texts.some(saysUnaffected)) return reject('no_disruption');
  if (namesOtherLine(title)) return reject('other_line');
  // The article may tell of both lines, and the model have quoted the wrong one.
  if (places.some((p) => namesOtherLine(p.text)) || isAtOtherStation(title, places, input)) return reject('other_line', 'other_line_place');
  const open = e.stage === 'reopened' || e.stage === 'normal';
  // Another line may be open again, and this one still closed.
  if (open && (stages.some((p) => namesOtherLine(p.text)) || isAtOtherStation('', stages, input))) return reject('other_line');

  if (isOldArticle(publishedAt, now)) return reject('stale');
  const today = vnToday(now);
  // Without a time of day the article may be from the morning, so no time today is surely past.
  const asOf = dateOnly ? toInstant(vnToday(publishedAt), 0, 0) : new Date(Math.min(publishedAt.getTime(), now.getTime()));
  const isReopened = stages.length > 0 && stages.every((p) => saysReopened(p.text, title, e.stage === 'normal', asOf));
  // The news is then the reopening, not the event. It has to be that of this event.
  const isEndOf = (p: Passage) => namesReopeningDay(p.text, vnToday(asOf)) && (namesEvent(p.text) || sharesPlace(withoutSpeaker(p.text), places));
  const maxDays = open && isReopened && stages.every(isEndOf) ? MAX_CLOSURE_DAYS : MAX_DAYS_SINCE;
  if (e.occurredOn !== null && isOtherDay(e.occurredOn, today, maxDays)) return reject('stale');
  if (namesOtherDay(title, today) || places.some((p) => namesOtherDay(p.text, today, { maxDays }))) return reject('stale');
  if (stages.some((p) => namesOtherDay(p.text, today, { withPlans: !open && isRepairPlan(p.text) }))) return reject('stale');

  const notFound: QuoteProblem[] = [...(places.length === 0 ? ['location_not_found' as const] : []), ...(stages.length === 0 ? ['stage_not_found' as const] : [])];
  if (notFound.length > 0) return reject('ungrounded', ...notFound);
  if (open && !isReopened) return reject('ungrounded', 'not_open');
  if (!texts.some(namesDisruption)) return reject('not_incident');

  const location = resolveLocation(e, line, places);
  if (!location) return reject('no_location', 'no_place');
  if (hasLocationConflict(e, line, places)) return reject('location_conflict', 'unclear_place');
  if (open && stages.some((p) => isElsewhere(withoutSpeaker(p.text), location, line, places))) return reject('location_conflict', 'stage_elsewhere');
  const smallStations = isAtSmallStations(e, line, places) && { smallStations: true as const };
  const oneStation = isAroundOneStation(e, line, places) && { oneStation: true as const };
  // With several sentences the earliest day counts, which opens the least.
  const publishedOn = vnToday(asOf);
  const days = open ? stages.flatMap((p) => reopeningDay(p.text, publishedOn, eventDay(e, places, publishedOn)) ?? []) : [];
  const reopenedOn = days.sort()[0] ?? null;
  const kmReported = parseKm(e.locationQuote, places.map((p) => p.text)) !== null;
  return { ok: true, draft: { kind: e.kind, stage: e.stage, ...location, kmReported, reopenedOn, ...oneStation, ...smallStations, delays: acceptedDelays(input) } };
}
