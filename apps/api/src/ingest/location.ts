import { kmLabel, normalizeTrainCode } from '@vr/core';
import type { Extraction } from './news-extract';
import { cleanText, lowerVi, phrase, TRAIN_PREFIXES, type Passage } from './news-text';
import type { LinePlace } from './places';

/** Line km of Sài Gòn station, the southern end (Hà Nội is 0). */
const LINE_END_KM = 1726;
/** A km marker further than this from the station named beside it contradicts it. */
const MAX_APART_KM = 60;
/** The same for the small stations, which stand close together. */
const MAX_APART_SMALL_KM = 20;
/** A longer section between two named stations is a route, not the place of an incident. */
const MAX_SECTION_KM = 250;
/** How far the place "near a station" reaches, when the next station is not closer. */
const NEAR_KM = 30;
/** Shorter aliases ("HN", "SG") also mean other things. */
const MIN_ALIAS_LENGTH = 4;

type KmRange = { km: number; kmEnd: number | null };

/** "Km 765+200", "km1286+400", "Km 765", or "13+000" as the end of a range. */
const KM_TOKEN = /(?<![\p{L}\d])km\s*(\d[\d.,]*\d|\d)(?:\s*\+\s*(\d+))?|(?<![\p{L}\d.,+])(\d[\d.,]*)\s*\+\s*(\d+)/gu;
const RANGE_WORD = '(?:[-–—÷~]|đến|tới|to)';
const RANGE_JOIN = new RegExp(`^\\s*${RANGE_WORD}\\s*$`);
/** The other end of a range that is not a full marker, as in "Km 765 - 770". */
const OPEN_RANGE = new RegExp(`^\\s*${RANGE_WORD}\\s*\\+?\\s*\\d`);

/** The value of a marker in km, or null when it is not written in a form with one meaning. */
function markerKm(whole: string, metres: string | undefined): number | null {
  if (!/^(?:\d{1,4}|\d{1,3}\.\d{3})$/.test(whole)) return null;
  if (metres !== undefined && metres.length !== 3) return null;
  return (Number(whole.replace('.', '')) * 1000 + Number(metres ?? 0)) / 1000;
}

/**
 * The km marker (lý trình) in `quote`: one point, or a range from low to high.
 * Null when there is none, or several that are not one range. A dot separates
 * thousands. Lengths ("dài 5 km") are not markers. `sentences` are those around
 * the quote; they decide on a marker written without "km".
 */
export function parseKm(quote: string, sentences: string[] = [quote]): KmRange | null {
  const text = lowerVi(cleanText(quote));
  const tokens = [...text.matchAll(KM_TOKEN)]
    // In "5 km 200 m" the km is the unit of the number before it.
    .filter((m) => m[1] === undefined || m[2] !== undefined || !/\d\s*$/.test(text.slice(0, m.index)))
    .map((m) => ({
      start: m.index,
      end: m.index + m[0].length,
      named: m[1] !== undefined,
      km: markerKm(m[1] ?? m[3]!, m[2] ?? m[4]),
    }));
  const [first, second] = tokens;
  if (!first) return null;
  if (!tokens.some((t) => t.named) && !(tokens.length === 1 && isBareMarker(text, first) && sentences.every((s) => isOnlyRailway(s, text.slice(first.start, first.end))))) return null;

  const kms: number[] = [];
  for (const [i, t] of tokens.entries()) {
    if (t.km === null || OPEN_RANGE.test(text.slice(t.end, tokens[i + 1]?.start))) return null;
    kms.push(t.km);
  }
  if (kms.every((km) => km === kms[0])) return { km: kms[0]!, kmEnd: null };
  if (tokens.length !== 2 || !RANGE_JOIN.test(text.slice(first.end, second!.start))) return null;
  return { km: Math.min(...kms), kmEnd: Math.max(...kms) };
}

/** What stands before a marker without "km": the line or a word for a place. */
const BARE_BEFORE = new RegExp(`${phrase('đường sắt(?: bắc ?-? ?nam)?', 'lý trình', 'vị trí', 'tại', 'ở', 'đoạn', 'khu vực').source}\\s*[:(]?\\s*$`, 'u');
/** What may follow it. Any other word may be what the number counts: "200+300 hành khách". */
const BARE_AFTER = /^\s*(?:$|[.,;:)(]|(?:thuộc|trên|ở|tại|qua|của|nằm|đoạn|khu|gần|đường sắt|khiến|làm|bị|lúc|vào|trong)(?!\p{L}))/u;
/** The railway as the place of what the clause tells, not "gần đường sắt". "Tàu" may be a ship. */
const ON_TRACK = phrase('(?<!(?:gần|cạnh|sát|dọc|cách) (?:tuyến )?)(?:đường sắt|đường ray|khu gian|khu đoạn)');
const OTHER_NUMBERS = phrase('điện thoại', 'sđt', 'hotline', 'đường dây nóng', 'tổng đài', 'liên hệ', 'gọi', 'tỷ số', 'tỉ số', 'tổng cộng', 'cộng');

/** Whether the one token in `text` is a full marker, "751+620", and not a phone number, a sum or a score. */
function isBareMarker(text: string, { start, end }: { start: number; end: number }): boolean {
  return /^[1-9][\d.]*\+\d{3}$/.test(text.slice(start, end)) && BARE_BEFORE.test(text.slice(0, start)) && BARE_AFTER.test(text.slice(end));
}

/** Whether `sentence` names the railway before `marker` in its clause, and no road and no number of another kind. */
function isOnlyRailway(sentence: string, marker: string): boolean {
  const s = lowerVi(cleanText(sentence));
  const clause = s.slice(0, Math.max(0, s.indexOf(marker))).split(/[,;(]/).at(-1)!;
  return ON_TRACK.test(clause) && !ROAD_BEFORE.test(s) && !OTHER_NUMBERS.test(s);
}

/** The location quote on its own, for callers without the article. */
const alone = (e: Extraction): Passage[] => {
  const text = cleanText(e.locationQuote);
  return [{ text, start: 0, end: text.length }];
};

const ROAD = phrase('quốc lộ', 'tỉnh lộ', 'hương lộ', 'cao tốc', 'đường tỉnh', 'đường bộ', 'đường hồ chí minh', '(?:ql|tl|đt) ?\\d+\\p{L}?').source;
const KM_MARK = /(?<!\p{L})km\s*\d[\d.,]*(?:\s*\+\s*\d+)?/gu;
const RAIL_AFTER = /^[\s,(-]*(?:(?:của|trên|thuộc|tuyến)\s+)*đường sắt(?!\p{L})/u;
const ROAD_AFTER = new RegExp(`^[\\s,(-]*(?:(?:của|trên|thuộc|tuyến|đường|trục|đoạn|qua|ở|tại|giao|với)\\s+)*${ROAD}`, 'u');
const ROAD_BEFORE = new RegExp(ROAD, 'u');

/** Whether a km in `sentence` is that of a road. "Đường sắt" right after the km settles it. */
function hasRoadKm(sentence: string): boolean {
  const text = lowerVi(sentence);
  return [...text.matchAll(KM_MARK)].some((m) => {
    const after = text.slice(m.index + m[0].length);
    return !RAIL_AFTER.test(after) && (ROAD_AFTER.test(after) || ROAD_BEFORE.test(text.slice(0, m.index)));
  });
}

/** Words that say a sentence without a station is about a railway. */
const ON_RAILS = phrase('đường sắt', 'tàu', 'đường ray', 'khu gian', 'khu đoạn');

// Names are read as runs of capitalised words, so "ga Vinh Lộc" does not name Vinh.
const WORD = '(?![Kk][Mm](?!\\p{L}))\\p{Lu}\\p{L}*(?![\\p{L}\\d])';
const NAME = `${WORD}(?:\\s+${WORD})*`;
const GA = '(?:[Nn]hà\\s+)?[Gg][Aa]\\s+';
const SECTION = '(?:[Kk]hu [Gg]ian|[Kk]hu [Đđ]oạn|KHU GIAN|KHU ĐOẠN)\\s+(?:giữa\\s+|từ\\s+)?';
const JOIN = `\\s*(?:\\([^)]*\\)\\s*)?(?:-|(?<=\\s)(?:và|đến)(?=\\s))\\s*(?:${GA})?`;
/** One name after "ga" or "khu gian", with those joined to it: "ga Huế - ga Đà Nẵng". */
const STATIONS = new RegExp(`(?<![\\p{L}\\d])(?:${SECTION}(?:${GA})?|${GA})${NAME}(?:${JOIN}${NAME})*`, 'gu');
const LEAD = new RegExp(`^(?:${SECTION}(?:${GA})?|${GA})`, 'u');
const JOINED = new RegExp(`${JOIN}(?=\\p{Lu})`, 'u');
const NAMES = new RegExp(NAME, 'gu');
/** For `exec` from a position. `matchAll` would start where the last `exec` ended, so it is not shared. */
const NEXT_NAME = new RegExp(NAME, 'gu');
/** People and trains go to, "ra", and come from a station; the incident is elsewhere. "Bình ga" is a gas bottle. */
const ELSEWHERE = phrase('đến', 'về', 'tới', 'từ', 'đi', '(?<!(?:xảy|diễn) )ra', 'rời', 'khỏi', 'bình', 'khí', 'bếp').source;
const NOT_THERE = new RegExp(`${ELSEWHERE}\\s+$`, 'u');
/** "Đoạn từ ga A đến ga B" is a section. */
const SECTION_FROM = /(?<!\p{L})(?:đoạn|quãng)\s+từ\s+$/u;
const DISTANCE_AFTER = /^\s*(?:khoảng|chừng|hơn|gần)?\s*(\d+)(?:[.,]\d+)?\s*km(?!\p{L})/u;

/** The station names (as `lowerVi`) that `passage` gives as a place, inside its quote. Those joined to each other are in one group. */
function placedGroups({ text, start, end }: Passage): string[][] {
  const groups: string[][] = [];
  for (const m of text.matchAll(STATIONS)) {
    const before = lowerVi(text.slice(0, m.index));
    const isSection = JOINED.test(m[0]);
    if (NOT_THERE.test(before) && !(isSection && SECTION_FROM.test(before))) continue;
    const away = /(?<!\p{L})cách\s+$/u.test(before) ? DISTANCE_AFTER.exec(lowerVi(text.slice(m.index + m[0].length))) : null;
    if (away && Number(away[1]) > NEAR_KM) continue;

    const names: string[] = [];
    groups.push(names);
    let at = LEAD.exec(m[0])![0].length;
    for (;;) {
      NEXT_NAME.lastIndex = at;
      const name = NEXT_NAME.exec(m[0]);
      if (!name) break;
      const from = m.index + name.index;
      if (from >= start && from + name[0].length <= end) names.push(lowerVi(name[0]));
      const next = JOINED.exec(m[0].slice(NEXT_NAME.lastIndex));
      if (!next) break;
      at = NEXT_NAME.lastIndex + next.index + next[0].length;
    }
  }
  return groups;
}
const placedNames = (passage: Passage): Set<string> => new Set(placedGroups(passage).flat());

/** "Đoạn Hòa Duyệt - Thanh Luyện", "cung đường từ ga A đến ga B": a section when both are stations of `line` at most `NEAR_KM` apart, else maybe two cities. */
const NEAR_SECTIONS = new RegExp(`(?<!\\p{L})(?:[Đđ]oạn|[Cc]ung|[Qq]uãng)\\s+(?:đường\\s+(?:sắt\\s+)?)?(?:từ\\s+|giữa\\s+)?(${GA})?(${NAME})${JOIN}(${NAME})((?:${JOIN}${NAME})*)`, 'gu');
function nearSections({ text, start, end }: Passage, line: LinePlace[]): string[][] {
  if (ROAD_BEFORE.test(lowerVi(text))) return [];
  return [...text.matchAll(NEAR_SECTIONS)].flatMap((m) => {
    if (!m[1] && !ON_RAILS.test(lowerVi(text))) return [];
    const names = [lowerVi(m[2]!), lowerVi(m[3]!)] as const;
    const [as, bs] = names.map((name) => line.filter((s) => namesOf(s).includes(name))) as [LinePlace[], LinePlace[]];
    const isNear = as.some((a) => bs.some((b) => !tooFar(a.km, b.km, NEAR_KM)));
    return isNear && m.index >= start && m.index + m[0].length <= end ? [[...names, ...(m[4]!.match(NAMES) ?? []).map(lowerVi)]] : [];
  });
}

/** Whether `a` and `b` are more than `limitKm` apart, compared in whole metres. */
const tooFar = (a: number, b: number, limitKm: number): boolean => Math.round(Math.abs(a - b) * 1000) > limitKm * 1000;
/** How far a km may be from the stations named with it. */
const apartKm = (stations: LinePlace[]): number => (stations.some((s) => s.isSmall) ? MAX_APART_SMALL_KM : MAX_APART_KM);

/** Every km marker in `text`; a marker that cannot be read is NaN and fits no place. */
const kmsIn = (text: string): number[] => [...lowerVi(cleanText(text)).matchAll(KM_TOKEN)].map((m) => markerKm(m[1] ?? m[3]!, m[2] ?? m[4]) ?? NaN);

/** Other ways to give a place by its stations: "đoạn Phan Thiết - Bình Thuận", "nhánh Quy Nhơn", "khi đến ga Quy Nhơn". */
const LOOSE_PLACES = new RegExp(
  `(?<!\\p{L})(?:[Đđ]oạn\\s+(?:đường sắt\\s+)?(?:từ\\s+|giữa\\s+)?${NAME}(?:${JOIN}${NAME})+` +
    `|[Nn]hánh\\s+(?:đường sắt\\s+)?(?:đi\\s+)?${NAME}(?:${JOIN}${NAME})*` +
    `|(?:[Tt]uyến|[Đđ]ường sắt)\\s+${NAME}(?:${JOIN}${NAME})+` +
    `|(?:[Kk]hi|[Gg]ần|[Ss]ắp|[Vv]ừa)\\s+(?:gần\\s+|sắp\\s+|vừa\\s+|chạy\\s+)?(?:đến|tới|về|rời)\\s+${GA}${NAME})`,
  'gu',
);
const looseNames = (text: string): string[] => [...text.matchAll(LOOSE_PLACES)].flatMap((m) => m[0].match(NAMES) ?? []).map(lowerVi);

/** A train code, also as "SE 29". */
const TRAIN_CODE = /(?<![\p{L}\d])\p{Lu}{1,4} ?\d{1,3}(?![\p{L}\d])/gu;

const wholeOf = (text: string): Passage => ({ text, start: 0, end: text.length });

/**
 * Whether the place is at a station of `otherStations`, which only other lines
 * have. Their km would be read as km from Hà Nội. A looser wording and the title
 * count only when the location sentence gives no station of `line` as the place:
 * an incident at Diêu Trì may mention the branch to Quy Nhơn. A km is judged
 * with the title too, and also when a train of another line is named.
 */
export function isAtOtherStation(
  title: string,
  passages: Passage[],
  { line, otherStations, otherTrainCodes }: { line: LinePlace[]; otherStations: string[]; otherTrainCodes: ReadonlySet<string> },
): boolean {
  const others = otherStations.filter((n) => n.length >= MIN_ALIAS_LENGTH).map((n) => lowerVi(cleanText(n)));
  const own = new Set(line.flatMap(namesOf));
  const isOther = (name: string) => !own.has(name) && others.some((n) => name === n || name.startsWith(`${n} `) || name.endsWith(` ${n}`));
  const heading = cleanText(title);
  // A km beside a name or a train of another line has to fit a station of `line` named with it.
  const isOtherKm = ({ text }: Passage): boolean => {
    const both = `${heading}\n${text}`;
    const names = [heading, text].flatMap((t) => t.match(NAMES) ?? []).map(lowerVi);
    const isOtherTrain = (both.match(TRAIN_CODE) ?? []).some((code) => otherTrainCodes.has(normalizeTrainCode(code)));
    if (!isOtherTrain && !names.some(isOther)) return false;
    const near = line.filter((s) => namesOf(s).some((n) => names.includes(n)));
    return kmsIn(text).some((km) => !near.some((s) => !tooFar(km, s.km, apartKm([s]))));
  };
  if (passages.some(isOtherKm)) return true;
  const placed = passages.map((p) => [...placedNames(wholeOf(p.text))]);
  if (placed.some((names) => names.some(isOther))) return true;
  if (placed.every((names) => names.some((n) => own.has(n)))) return false;
  return [...placedNames(wholeOf(heading)), ...[heading, ...passages.map((p) => p.text)].flatMap(looseNames)].some(isOther);
}

/** A name from the model: without "ga" and without what stands in brackets. */
const nameOnly = (name: string): string =>
  lowerVi(cleanText(name.replace(/\([^)]*\)/g, ' '))).replace(/^(?:nhà )?ga /, '');

/** What a station may be called in a text, as `lowerVi`. */
const namesOf = (s: LinePlace): string[] => [s.nameVi, ...s.aliases.filter((a) => a.length >= MIN_ALIAS_LENGTH)].map((n) => lowerVi(cleanText(n)));

const groupsIn = (passage: Passage, line: LinePlace[]): string[][] => [...placedGroups(passage), ...nearSections(passage, line)];

/** The names that the model gave, and when it gave only one: the names joined to that station in the quote. */
function givenNames(e: Extraction, line: LinePlace[], passages: Passage[]): { given: string[]; joined: string[][] } {
  const given = [...new Set([e.stationFrom, e.stationTo].flatMap((name) => (name ? [nameOnly(name)] : [])))];
  if (given.length !== 1) return { given, joined: [] };
  const same = line.map(namesOf).filter((names) => names.includes(given[0]!)).flat();
  return { given, joined: passages.flatMap((p) => groupsIn(p, line)).filter((group) => group.length > 1 && group.some((name) => same.includes(name))) };
}

/**
 * The stations the model named that every passage gives as the place, north to
 * south. City names are also station names, so a name counts only as a station.
 * When the model named one end of a section, the other end is meant too.
 */
function namedStations(e: Extraction, line: LinePlace[], passages: Passage[]): LinePlace[] {
  const { given, joined } = givenNames(e, line, passages);
  const wanted = [...given, ...joined.flat()];
  const placed = passages.map((p) => new Set(groupsIn(p, line).flat()));
  const found = line
    .filter((s) => {
      const names = namesOf(s);
      return names.some((n) => wanted.includes(n)) && placed.every((p) => names.some((n) => p.has(n)));
    })
    .sort((a, b) => a.km - b.km);
  // One name can be that of two stations; with a second name, the nearest to it is meant.
  const [one, two, ...more] = [...new Set(found.map((s) => s.nameVi))].map((name) => found.filter((s) => s.nameVi === name));
  if (!one || !two || more.length > 0) return found;
  const pairs = one.flatMap((a) => two.map((b) => [a, b]));
  return pairs.reduce((best, pair) => (Math.abs(pair[0]!.km - pair[1]!.km) < Math.abs(best[0]!.km - best[1]!.km) ? pair : best)).sort((a, b) => a.km - b.km);
}

/** The first and the last of `stations`, or the first alone when all have one name. */
function endsOf(stations: LinePlace[]): [LinePlace | undefined, LinePlace | undefined] {
  const [first, last] = [stations[0], stations.at(-1)];
  return [first, first?.nameVi === last?.nameVi ? undefined : last];
}

function placeName(stations: LinePlace[], at: KmRange): { placeVi: string; placeEn: string } {
  const [a, b] = endsOf(stations);
  if (a && b) return { placeVi: `đoạn ga ${a.nameVi} – ga ${b.nameVi}`, placeEn: `between ${a.nameEn} and ${b.nameEn} stations` };
  if (a) return { placeVi: `khu vực ga ${a.nameVi}`, placeEn: `near ${a.nameEn} station` };
  const label = at.kmEnd === null ? kmLabel(at.km) : `${kmLabel(at.km)} – ${kmLabel(at.kmEnd)}`;
  return { placeVi: label, placeEn: label };
}

/** The section between two stations, or around one: to the next station each way, at most `NEAR_KM`. */
function sectionOf(stations: LinePlace[], line: LinePlace[]): KmRange | null {
  const [a, b] = endsOf(stations);
  if (!a) return null;
  if (b) return { km: a.km, kmEnd: b.km };
  const last = stations.at(-1)!; // another station of the same name, or `a` again
  const before = line[line.indexOf(a) - 1] ?? a;
  const after = line[line.indexOf(last) + 1] ?? last;
  return { km: Math.max(before.km, a.km - NEAR_KM), kmEnd: Math.min(after.km, last.km + NEAR_KM) };
}

/** Whether the place is the section that `sectionOf` gives for one station. */
export function isAroundOneStation(e: Extraction, line: LinePlace[], passages: Passage[]): boolean {
  const [a, b] = endsOf(namedStations(e, line, passages));
  return a !== undefined && b === undefined && parseKm(e.locationQuote, passages.map((p) => p.text)) === null;
}

/** Whether the place rests on small stations alone. Their names are also those of other places. */
export function isAtSmallStations(e: Extraction, line: LinePlace[], passages: Passage[]): boolean {
  const stations = namedStations(e, line, passages);
  return stations.length > 0 && stations.every((s) => s.isSmall);
}

/**
 * Where on `line` (ordered by km) the incident is, read from the location
 * quote; null when the quote gives neither a km marker nor a known station.
 * Check `hasLocationConflict` before trusting the result.
 *
 * `passages` are the quote in its sentences. They show where a name goes on or
 * is only a destination, and that a km without a station is one of a railway.
 */
export function resolveLocation(
  e: Extraction,
  line: LinePlace[],
  passages?: Passage[],
): { km: number; kmEnd: number | null; placeVi: string; placeEn: string } | null {
  const stations = namedStations(e, line, passages ?? alone(e));
  if (stations.length === 0 && passages?.some((p) => !ON_RAILS.test(lowerVi(p.text)))) return null;
  const at = parseKm(e.locationQuote, passages?.map((p) => p.text)) ?? sectionOf(stations, line);
  return at && { ...at, ...placeName(stations, at) };
}

/** What stands before a station that a train just left or passed or that is near, and before any station of its way. */
const LEFT_OR_PASSED = /(?<!\p{L})(?:rời|qua|khỏi|cách)\s+(?:khỏi\s+)?(?:(?:nhà\s+)?ga\s+)?$/u;
const ON_THE_WAY = /(?<!\p{L})(?:(?:đến|về|tới|từ|đi|ra|rời|khỏi|qua)\s+(?:(?:nhà\s+)?ga\s+)?|ga\s+)$/u;

/**
 * Whether the location quote contradicts itself or is too vague: a km marker
 * that belongs to a road, lies off the line or far from the station named with
 * it, a km range or section too long for one incident, or one of three or more
 * stations that the quote joins.
 */
export function hasLocationConflict(e: Extraction, line: LinePlace[], passages: Passage[] = alone(e)): boolean {
  if (passages.some((p) => hasRoadKm(p.text)) || givenNames(e, line, passages).joined.some((group) => group.length > 2)) return true;
  const stations = namedStations(e, line, passages);
  const first = stations[0];
  const last = stations.at(-1);
  if (first && last && tooFar(first.km, last.km, MAX_SECTION_KM)) return true;

  const at = parseKm(e.locationQuote, passages.map((p) => p.text));
  if (!at) return false;
  const ends = [at.km, at.kmEnd ?? at.km];
  if (ends.some((km) => km < 0 || km > LINE_END_KM) || tooFar(ends[0]!, ends[1]!, MAX_APART_KM)) return true;
  if (!first || !last) {
    // The model named no station, but the sentence may: as the place, as one just left or passed, or as the ends of the trip.
    return passages.some(({ text }) => {
      const named = (names: string[]) => line.filter((s) => namesOf(s).some((n) => names.includes(n))).map((s) => s.km);
      const before = (words: RegExp) => named([...text.matchAll(NAMES)].filter((m) => words.test(lowerVi(text.slice(0, m.index)))).map((m) => lowerVi(m[0])));
      const placed = named([...placedNames(wholeOf(text))]);
      if (placed.length > 0 && placed.every((km) => tooFar(at.km, km, MAX_APART_KM))) return true;
      const passed = before(LEFT_OR_PASSED);
      if (passed.length > 0 && passed.every((km) => tooFar(at.km, km, MAX_APART_KM))) return true;
      const trip = before(ON_THE_WAY);
      return trip.length > 0 && tooFar(at.km, Math.min(Math.max(at.km, Math.min(...trip)), Math.max(...trip)), MAX_APART_KM);
    });
  }
  return ends.some((km) => tooFar(km, Math.min(Math.max(km, first.km), last.km), apartKm(stations)));
}

// ---- two sentences about one place ----

/** What stands before a name and is no part of it. */
const PLACE_KIND = /^(?:(?:đèo|hầm|cầu|ga|đoạn|tuyến|đường|tàu|khu|xã|phường|huyện|quận|tỉnh|tp|thành phố|thị trấn|thị xã) )+/u;
/** After these a name is that of one point or section, not of a commune or province. */
const POINT_BEFORE = /(?<!\p{L})(?:ga|khu gian|khu đoạn|đoạn|đèo|hầm|cầu)\s+$/u;
const POINT_KIND = /^(?:ga|đèo|hầm|cầu|đoạn) /u;
/** Names of the whole line. */
const WHOLE_LINE = new Set(['bắc', 'nam', 'bắc nam', 'thống nhất', 'việt nam', ...TRAIN_PREFIXES.map(lowerVi)]);
const SECTIONS = new RegExp(`${NAME}(?:${JOIN}${NAME})+`, 'gu');
/** One km marker may be told a little differently: "Km 1231" and "Km 1231+100". */
const SAME_KM = 1;

type NamedPlace = { name: string; isPoint: boolean };

/** The places `text` names, as `lowerVi`. A single capitalised word at the start is only the start of the sentence. */
function placesIn(text: string): NamedPlace[] {
  return [...text.matchAll(NAMES)].flatMap((m) => {
    const whole = lowerVi(m[0]);
    if (!/[\p{L}\d]/u.test(text.slice(0, m.index)) && !whole.includes(' ')) return [];
    const name = whole.replace(PLACE_KIND, '');
    if (WHOLE_LINE.has(name)) return [];
    return [{ name, isPoint: POINT_KIND.test(whole) || POINT_BEFORE.test(lowerVi(text.slice(0, m.index))) }];
  });
}

const namesIn = (passages: Passage[]): Set<string> => new Set(passages.flatMap((p) => placesIn(p.text).map(({ name }) => name)));

/** Whether `sentence` shares a name or a km marker with every one of `passages`. */
export function sharesPlace(sentence: string, passages: Passage[]): boolean {
  const names = placesIn(sentence).map(({ name }) => name);
  const kms = kmsIn(sentence);
  return passages.every((p) => {
    const there = namesIn([p]);
    return names.some((name) => there.has(name)) || kmsIn(p.text).some((km) => kms.includes(km));
  });
}

/**
 * Whether `sentence` is about another place than the incident `at`, told in
 * `passages`: it names a km, a station, a pass or a section that they do not
 * name, or only communes and provinces that they do not name. A section
 * between two stations is no other place when the incident lies on it.
 */
export function isElsewhere(sentence: string, at: KmRange, line: LinePlace[], passages: Passage[]): boolean {
  const end = at.kmEnd ?? at.km;
  if (kmsIn(sentence).some((km) => km < at.km - SAME_KM || km > end + SAME_KM)) return true;

  const kmsOf = (name: string): number[] => line.filter((s) => namesOf(s).some((n) => n === lowerVi(name) || n === lowerVi(name).replace(PLACE_KIND, ''))).map((s) => s.km);
  const around = new Set<string>();
  for (const [section] of sentence.matchAll(SECTIONS)) {
    const names = section.match(NAMES)!;
    const [a, b] = [kmsOf(names[0]!), kmsOf(names.at(-1)!)];
    if (a.length === 0 || b.length === 0) continue;
    if (Math.min(...a, ...b) <= at.km && Math.max(...a, ...b) >= end) for (const name of names) around.add(lowerVi(name).replace(PLACE_KIND, ''));
  }
  const there = namesIn(passages);
  const named = placesIn(sentence).filter(({ name }) => !around.has(name));
  if (named.some(({ name, isPoint }) => (isPoint || kmsOf(name).length > 0) && !there.has(name))) return true;
  return named.length > 0 && !named.some(({ name }) => there.has(name));
}
