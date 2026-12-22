import { kmLabel, normalizeVi, type NetworkStation } from '@vr/core';
import type { Extraction } from './news-extract';

/** Line km of Sài Gòn station, the southern end (Hà Nội is 0). */
const LINE_END_KM = 1726;
/** A km marker further than this from the station named beside it contradicts it. */
const MAX_APART_KM = 60;
/** A longer section between two named stations is a route, not the place of an incident. */
const MAX_SECTION_KM = 150;
/** Shorter aliases ("HN", "SG") also mean other things. */
const MIN_ALIAS_LENGTH = 4;

type KmRange = { km: number; kmEnd: number | null };

/** One form for texts that differ only in spacing or Unicode composition. */
export const cleanText = (s: string): string => s.normalize('NFC').replace(/\s+/g, ' ').trim();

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

const ROAD = '(?<![\\p{L}\\d])(?:quốc lộ|tỉnh lộ|hương lộ|cao tốc|đường tỉnh|đường bộ|đường hồ chí minh|ql|tl|đt)(?!\\p{L})';
const ROAD_KM = new RegExp(
  `km\\s*\\d[\\d.,]*(?:\\s*\\+\\s*\\d+)?[\\s,(–-]*(?:(?:của|trên|thuộc|tuyến|đường|trục)\\s+)*${ROAD}` + `|${ROAD}[^.;]{0,20}?(?<!\\p{L})km\\s*\\d`,
  'u',
);

const STATION_WORD = /(?<![\p{L}\d])(?:ga|khu gian|khu đoạn)(?![\p{L}\d])/u;

/** Letters and digits without accents, one space between words and at both ends. */
export const wordsOf = (s: string): string => ` ${normalizeVi(s).replace(/[^\p{L}\d]+/gu, ' ').trim()} `;

/**
 * The stations the model named that the quote names too, north to south. City
 * names are also station names, so the quote must speak of a station or section.
 */
function namedStations(e: Extraction, line: NetworkStation[]): NetworkStation[] {
  if (!STATION_WORD.test(cleanText(e.locationQuote).toLowerCase())) return [];
  const quote = wordsOf(e.locationQuote);
  const wanted = [e.stationFrom, e.stationTo].flatMap((name) => (name ? [wordsOf(name).replace(/^ ga /, ' ')] : []));
  return line
    .filter((s) => {
      const names = [s.nameVi, ...s.aliases.filter((a) => a.length >= MIN_ALIAS_LENGTH)].map(wordsOf);
      return names.some((n) => wanted.includes(n)) && names.some((n) => quote.includes(n));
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

/** The section between two stations, or from the station before one to the station after it. */
function sectionOf(stations: NetworkStation[], line: NetworkStation[]): KmRange | null {
  const [a, b] = stations;
  if (!a) return null;
  if (b) return { km: a.km, kmEnd: b.km };
  const i = line.indexOf(a);
  return { km: (line[i - 1] ?? a).km, kmEnd: (line[i + 1] ?? a).km };
}

/**
 * Where on `line` (ordered by km) the incident is, read from the location
 * quote; null when the quote gives neither a km marker nor a known station.
 * Check `hasLocationConflict` before trusting the result.
 */
export function resolveLocation(
  e: Extraction,
  line: NetworkStation[],
): { km: number; kmEnd: number | null; placeVi: string; placeEn: string } | null {
  const stations = namedStations(e, line);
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
export function hasLocationConflict(e: Extraction, line: NetworkStation[]): boolean {
  if (ROAD_KM.test(cleanText(e.locationQuote).toLowerCase())) return true;
  const stations = namedStations(e, line);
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
