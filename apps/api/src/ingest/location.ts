import { kmLabel, type NetworkStation } from '@vr/core';
import type { Extraction } from './news-extract';
import { cleanText, lowerVi, phrase, type Passage } from './news-text';

/** Line km of Sài Gòn station, the southern end (Hà Nội is 0). */
const LINE_END_KM = 1726;
/** A km marker further than this from the station named beside it contradicts it. */
const MAX_APART_KM = 60;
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
 * thousands. Lengths ("dài 5 km") are not markers.
 */
export function parseKm(quote: string): KmRange | null {
  const text = cleanText(quote).toLowerCase();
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
  if (!first || !tokens.some((t) => t.named)) return null;

  const kms: number[] = [];
  for (const [i, t] of tokens.entries()) {
    if (t.km === null || OPEN_RANGE.test(text.slice(t.end, tokens[i + 1]?.start))) return null;
    kms.push(t.km);
  }
  if (kms.every((km) => km === kms[0])) return { km: kms[0]!, kmEnd: null };
  if (tokens.length !== 2 || !RANGE_JOIN.test(text.slice(first.end, second!.start))) return null;
  return { km: Math.min(...kms), kmEnd: Math.max(...kms) };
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
/** People and trains go to and come from a station; the incident is elsewhere. "Bình ga" is a gas bottle. */
const ELSEWHERE = phrase('đến', 'về', 'tới', 'từ', 'đi', 'rời', 'khỏi', 'bình', 'khí', 'bếp').source;
const NOT_THERE = new RegExp(`${ELSEWHERE}\\s+$`, 'u');
/** "Đoạn từ ga A đến ga B" is a section. */
const SECTION_FROM = /(?<!\p{L})(?:đoạn|quãng)\s+từ\s+$/u;
const DISTANCE_AFTER = /^\s*(?:khoảng|chừng|hơn|gần)?\s*(\d+)(?:[.,]\d+)?\s*km(?!\p{L})/u;

/** The station names (as `lowerVi`) that `passage` gives as a place, inside its quote. */
function placedNames({ text, start, end }: Passage): Set<string> {
  const names = new Set<string>();
  for (const m of text.matchAll(STATIONS)) {
    const before = lowerVi(text.slice(0, m.index));
    const isSection = JOINED.test(m[0]);
    if (NOT_THERE.test(before) && !(isSection && SECTION_FROM.test(before))) continue;
    const away = /(?<!\p{L})cách\s+$/u.test(before) ? DISTANCE_AFTER.exec(lowerVi(text.slice(m.index + m[0].length))) : null;
    if (away && Number(away[1]) > NEAR_KM) continue;

    let at = LEAD.exec(m[0])![0].length;
    for (;;) {
      NAMES.lastIndex = at;
      const name = NAMES.exec(m[0]);
      if (!name) break;
      const from = m.index + name.index;
      if (from >= start && from + name[0].length <= end) names.add(lowerVi(name[0]));
      const next = JOINED.exec(m[0].slice(NAMES.lastIndex));
      if (!next) break;
      at = NAMES.lastIndex + next.index + next[0].length;
    }
  }
  return names;
}

/** A name from the model: without "ga" and without what stands in brackets. */
const nameOnly = (name: string): string =>
  lowerVi(cleanText(name.replace(/\([^)]*\)/g, ' '))).replace(/^(?:nhà )?ga /, '');

/**
 * The stations the model named that every passage gives as the place, north to
 * south. City names are also station names, so a name counts only as a station.
 */
function namedStations(e: Extraction, line: NetworkStation[], passages: Passage[]): NetworkStation[] {
  const wanted = [e.stationFrom, e.stationTo].flatMap((name) => (name ? [nameOnly(name)] : []));
  const placed = passages.map(placedNames);
  return line
    .filter((s) => {
      const names = [s.nameVi, ...s.aliases.filter((a) => a.length >= MIN_ALIAS_LENGTH)].map((n) => lowerVi(cleanText(n)));
      return names.some((n) => wanted.includes(n)) && placed.every((p) => names.some((n) => p.has(n)));
    })
    .sort((a, b) => a.km - b.km);
}

function placeName(stations: NetworkStation[], at: KmRange): { placeVi: string; placeEn: string } {
  const [a, b] = stations;
  if (a && b) return { placeVi: `đoạn ga ${a.nameVi} – ga ${b.nameVi}`, placeEn: `between ${a.nameEn} and ${b.nameEn} stations` };
  if (a) return { placeVi: `khu vực ga ${a.nameVi}`, placeEn: `near ${a.nameEn} station` };
  const label = at.kmEnd === null ? kmLabel(at.km) : `${kmLabel(at.km)} – ${kmLabel(at.kmEnd)}`;
  return { placeVi: label, placeEn: label };
}

/** The section between two stations, or around one: to the next station each way, at most `NEAR_KM`. */
function sectionOf(stations: NetworkStation[], line: NetworkStation[]): KmRange | null {
  const [a, b] = stations;
  if (!a) return null;
  if (b) return { km: a.km, kmEnd: b.km };
  const i = line.indexOf(a);
  return { km: Math.max((line[i - 1] ?? a).km, a.km - NEAR_KM), kmEnd: Math.min((line[i + 1] ?? a).km, a.km + NEAR_KM) };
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
  line: NetworkStation[],
  passages?: Passage[],
): { km: number; kmEnd: number | null; placeVi: string; placeEn: string } | null {
  const stations = namedStations(e, line, passages ?? alone(e));
  if (stations.length === 0 && passages?.some((p) => !ON_RAILS.test(lowerVi(p.text)))) return null;
  const at = parseKm(e.locationQuote) ?? sectionOf(stations, line);
  return at && { ...at, ...placeName(stations, at) };
}

/** Whether `a` and `b` are more than `limitKm` apart, compared in whole metres. */
const tooFar = (a: number, b: number, limitKm: number): boolean => Math.round(Math.abs(a - b) * 1000) > limitKm * 1000;

/**
 * Whether the location quote contradicts itself or is too vague: a km marker
 * that belongs to a road, lies off the line or far from the station named with
 * it, or a km range or section too long for one incident.
 */
export function hasLocationConflict(e: Extraction, line: NetworkStation[], passages: Passage[] = alone(e)): boolean {
  if (passages.some((p) => hasRoadKm(p.text))) return true;
  const stations = namedStations(e, line, passages);
  const first = stations[0];
  const last = stations.at(-1);
  if (first && last && tooFar(first.km, last.km, MAX_SECTION_KM)) return true;

  const at = parseKm(e.locationQuote);
  if (!at) return false;
  const ends = [at.km, at.kmEnd ?? at.km];
  if (ends.some((km) => km < 0 || km > LINE_END_KM) || tooFar(ends[0]!, ends[1]!, MAX_APART_KM)) return true;
  if (!first || !last) return false;
  return ends.some((km) => tooFar(km, Math.min(Math.max(km, first.km), last.km), MAX_APART_KM));
}
