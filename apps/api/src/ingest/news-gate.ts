import { addDays, isValidLocalDate, vnToday, type IncidentKind, type IncidentStage, type LocalDate, type NetworkStation } from '@vr/core';
import { cleanText, hasLocationConflict, resolveLocation, wordsOf } from './location';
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
 * Every place where `article` has `quote` word for word, as the text before and
 * after it. Only spacing and Unicode composition may differ. A quote cut inside
 * a word or a number does not count: "Km 76" is not what "Km 765+200" says.
 */
function occurrences(quote: string, article: string): { before: string; after: string }[] {
  const q = cleanText(quote);
  if (!q) return [];
  const pattern = new RegExp(q.split(' ').map((w) => w.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')).join('\\s+'), 'gu');
  const text = article.normalize('NFC');
  return [...text.matchAll(pattern)]
    .map((m) => ({ before: text.slice(0, m.index), after: text.slice(m.index + m[0].length) }))
    .filter(({ before, after }) => {
      const cutBefore = /^[\p{L}\d]/u.test(q) && /[\p{L}\d]$/u.test(before);
      const cutAfter = (/[\p{L}\d]$/u.test(q) && /^[\p{L}\d]/u.test(after)) || (/\d$/.test(q) && /^(?:[.,]|\s*\+\s*)\d/.test(after));
      return !cutBefore && !cutAfter;
    });
}

const PASSABLE = [
  'thông tuyến', 'thông đường', 'thông xe', 'thông tàu', 'thông suốt', 'chạy trở lại', 'chạy lại',
  'hoạt động trở lại', 'khai thác trở lại', 'lưu thông trở lại', 'khôi phục',
].map(wordsOf);
const REGULAR = [...PASSABLE, wordsOf('bình thường')];
/** Words that make "the line is open" untrue, unfinished, planned or conditional. */
const NOT_YET = [
  'chưa', 'không', 'chẳng', 'bất bình thường', 'dự kiến', 'dự tính', 'phấn đấu', 'sẽ', 'nỗ lực', 'cố gắng', 'để', 'đang', 'trước',
  'sớm', 'nhằm', 'cần', 'nếu', 'có thể', 'đến khi', 'kế hoạch', 'mục tiêu', 'quyết tâm', 'hy vọng', 'kỳ vọng', 'yêu cầu', 'khẩn trương',
  'gấp rút', 'tập trung', 'chờ đợi', 'ngày mai', 'giờ tới', 'ngày tới', 'chậm nhất', 'muộn nhất',
].map(wordsOf);
/** Only with its accent: "cho" (let) is common in real news of reopening. */
const WAITING = /(?<!\p{L})chờ(?!\p{L})/iu;

/**
 * Whether the article supports `stage` with `quote`. Telling passengers that
 * the line is open when it is not does the most harm, so those stages need a
 * phrase that says so, and nothing in its sentence that denies or postpones it,
 * also where the quote leaves that out.
 */
function supportsStage(stage: IncidentStage, quote: string, article: string): boolean {
  const found = occurrences(quote, article);
  if (found.length === 0) return false;
  if (stage !== 'reopened' && stage !== 'normal') return true;
  const said = wordsOf(quote);
  if (!(stage === 'normal' ? REGULAR : PASSABLE).some((p) => said.includes(p))) return false;
  return found.every(({ before, after }) => {
    const sentenceStart = before.split(/[.!?;](?=\s)|\n/).at(-1)!;
    const clauseEnd = after.split(/[.!?;,](?=\s|$)|\n/)[0]!;
    const context = `${sentenceStart}${quote.normalize('NFC')}${clauseEnd}`;
    const words = wordsOf(context).replaceAll(' sang som ', ' sang ');
    return !WAITING.test(context) && !NOT_YET.some((w) => words.includes(w));
  });
}

const FULL_DATE = /(?<!\d)(\d{1,2})(?:\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*|\s+tháng\s+(\d{1,2})(?:\s+năm\s+|\s*[,/-]\s*))(\d{4})(?!\d)/gu;
const YEAR = /(?:(?<!\p{L})năm\s+|(?<!\d)\d{1,2}\s*[/-]\s*)(\d{4})(?!\d)/gu;

/** Whether `text` names a day more than two days ago, or a month or year of an earlier year. */
function namesOldDate(text: string, today: LocalDate): boolean {
  let old = false;
  const rest = cleanText(text)
    .toLowerCase()
    .replace(FULL_DATE, (whole, d: string, m1: string | undefined, m2: string | undefined, y: string) => {
      const date = `${y}-${(m1 ?? m2)!.padStart(2, '0')}-${d.padStart(2, '0')}`;
      if (!isValidLocalDate(date)) return whole;
      if (date < addDays(today, -MAX_DAYS_SINCE)) old = true;
      // Judged as a day: 31/12 of last year may be yesterday.
      return ' ';
    });
  return old || [...rest.matchAll(YEAR)].some((m) => m[1]! < today.slice(0, 4));
}

/** Whether the article or the incident is too old, or dated in the future. */
function isStale({ extraction: e, articleText, publishedAt, now }: GateInput): boolean {
  const age = now.getTime() - publishedAt.getTime();
  // Written so that an invalid date is stale.
  if (!(age <= MAX_AGE_MS && age >= -MAX_AHEAD_MS)) return true;
  const today = vnToday(now);
  if (e.occurredOn !== null && (e.occurredOn < addDays(today, -MAX_DAYS_SINCE) || e.occurredOn > today)) return true;
  const title = articleText.split('\n', 1)[0]!;
  return [title, e.locationQuote, e.stageQuote].some((text) => namesOldDate(text, today));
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

/** Whether `quote` is in the article and never a part of a longer statement of time. */
function isWholeDelay(quote: string, article: string): boolean {
  const found = occurrences(quote, article);
  return found.length > 0 && found.every(({ before, after }) => !MORE_TIME.test(after.toLowerCase()) && !RANGE_BEFORE.test(before.toLowerCase()));
}

/** The delays that may be published. A train reported twice is kept only if all its reports hold and agree. */
function acceptedDelays({ extraction, articleText, publishedAt, dateOnly, now, trainCodes }: GateInput): IncidentDraft['delays'] {
  if (dateOnly || now.getTime() - publishedAt.getTime() > DELAY_MAX_AGE_MS) return [];
  const reports = new Map<string, Set<number | null>>();
  for (const { code, delayQuote } of extraction.trains) {
    const trainCode = code.trim();
    const min =
      trainCodes.has(trainCode) && isAboutTrain(delayQuote, trainCode) && isWholeDelay(delayQuote, articleText) ? parseDelayMin(delayQuote) : null;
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
  if (isStale(input)) return reject('stale');
  if (occurrences(e.locationQuote, articleText).length === 0 || !supportsStage(e.stage, e.stageQuote, articleText)) return reject('ungrounded');
  const location = resolveLocation(e, line);
  if (!location) return reject('no_location');
  if (hasLocationConflict(e, line)) return reject('location_conflict');
  return { ok: true, draft: { kind: e.kind, stage: e.stage, ...location, delays: acceptedDelays(input) } };
}
