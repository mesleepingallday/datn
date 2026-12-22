import { addDays, vnToday, type IncidentKind, type IncidentStage, type LocalDate, type NetworkStation } from '@vr/core';
import { cleanText, hasLocationConflict, resolveLocation } from './location';
import type { Extraction } from './news-extract';

/**
 * News is published with no human review. These checks decide in code what the
 * model's reading of an article may tell passengers; when in doubt they refuse.
 */

export type IncidentDraft = {
  kind: IncidentKind;
  stage: IncidentStage;
  km: number;
  kmEnd: number | null;
  placeVi: string;
  placeEn: string;
  delays: { trainCode: string; delayMin: number }[];
};

export type RejectReason =
  | 'not_incident'
  | 'no_disruption'
  | 'other_line'
  | 'stale'
  | 'ungrounded'
  | 'no_location'
  | 'location_conflict';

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
  line: NetworkStation[];
  trainCodes: ReadonlySet<string>;
};

const MINUTE = 60_000;
const MAX_AGE_MS = 12 * 60 * MINUTE;
const MAX_AHEAD_MS = 10 * MINUTE;
const MAX_DAYS_SINCE = 2;
const DELAY_MAX_AGE_MS = 60 * MINUTE;
const MIN_DELAY_MIN = 5;
const MAX_DELAY_MIN = 1440;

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

/**
 * Whether `quote` is in `article` word for word. Only spacing and Unicode
 * composition may differ. A quote cut inside a word or a number does not count:
 * "Km 76" is not what "Km 765+200" says.
 */
function isQuoted(quote: string, article: string): boolean {
  const q = cleanText(quote);
  const text = cleanText(article);
  if (!q) return false;
  for (let i = text.indexOf(q); i !== -1; i = text.indexOf(q, i + 1)) {
    const cutBefore = /^[\p{L}\d]/u.test(q) && /[\p{L}\d]$/u.test(text.slice(0, i));
    const rest = text.slice(i + q.length);
    const cutAfter = (/[\p{L}\d]$/u.test(q) && /^[\p{L}\d]/u.test(rest)) || (/\d$/.test(q) && /^(?:[.,]|\s*\+\s*)\d/.test(rest));
    if (!cutBefore && !cutAfter) return true;
  }
  return false;
}

/** Whether the article or the incident is too old, or dated in the future. */
function isStale(publishedAt: Date, occurredOn: LocalDate | null, now: Date): boolean {
  const age = now.getTime() - publishedAt.getTime();
  // Written so that an invalid date is stale.
  if (!(age <= MAX_AGE_MS && age >= -MAX_AHEAD_MS)) return true;
  if (occurredOn === null) return false;
  const today = vnToday(now);
  return occurredOn < addDays(today, -MAX_DAYS_SINCE) || occurredOn > today;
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

/** The delays that may be published. A train reported twice is kept only if all its reports hold and agree. */
function acceptedDelays({ extraction, articleText, publishedAt, dateOnly, now, trainCodes }: GateInput): IncidentDraft['delays'] {
  if (dateOnly || now.getTime() - publishedAt.getTime() > DELAY_MAX_AGE_MS) return [];
  const reports = new Map<string, Set<number | null>>();
  for (const { code, delayQuote } of extraction.trains) {
    const trainCode = code.trim();
    const min =
      trainCodes.has(trainCode) && isAboutTrain(delayQuote, trainCode) && isQuoted(delayQuote, articleText) ? parseDelayMin(delayQuote) : null;
    const accepted = min !== null && min >= MIN_DELAY_MIN && min <= MAX_DELAY_MIN ? min : null;
    reports.set(trainCode, (reports.get(trainCode) ?? new Set()).add(accepted));
  }
  return [...reports].flatMap(([trainCode, values]) => {
    const [delayMin] = values;
    return values.size === 1 && delayMin != null ? [{ trainCode, delayMin }] : [];
  });
}

/** Decides whether an extracted incident may be published. The first failed check gives the reason. */
export function gate(input: GateInput): { ok: true; draft: IncidentDraft } | { ok: false; reason: RejectReason } {
  const { extraction: e, articleText, line } = input;
  const reject = (reason: RejectReason) => ({ ok: false as const, reason });

  if (!e.isCurrentIncident) return reject('not_incident');
  if (!e.disruptsTrains) return reject('no_disruption');
  if (e.line !== 'north_south') return reject('other_line');
  if (isStale(input.publishedAt, e.occurredOn, input.now)) return reject('stale');
  if (!isQuoted(e.locationQuote, articleText) || !isQuoted(e.stageQuote, articleText)) return reject('ungrounded');
  const location = resolveLocation(e, line);
  if (!location) return reject('no_location');
  if (hasLocationConflict(e, line)) return reject('location_conflict');
  return { ok: true, draft: { kind: e.kind, stage: e.stage, ...location, delays: acceptedDelays(input) } };
}
