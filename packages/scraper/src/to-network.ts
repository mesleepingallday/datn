import { MAIN_LINE_ID, normalizeTrainCode, type LocalDate, type RailLine, type RailLineId, type Stop, type Train, vnToday } from '@vr/core';
import type { RawNetworkDay, RawNetworkTrain } from './network-api';
import { minutes } from './to-curated';

/**
 * Turns captured days of the "train times by date" API into trains and lines.
 * The rules are described in data/curated/SOURCES.md.
 */

export type NetworkTrain = Train & { type: string };
export type LineStation = { code: string; km: number };
export type CuratedLine = RailLine & { stations: LineStation[] };
export type NetworkData = {
  trains: NetworkTrain[];
  lines: CuratedLine[];
  /** Codes left out because they are the same train as `sameAs`. */
  dropped: { code: string; sameAs: string }[];
  /** Choices a person should know about, one per line. */
  notes: string[];
};

type LineDef = Omit<RailLine, 'timetableDate'> & {
  maTuyen: number;
  /** Stations whose km is known before any train is read. */
  seed: LineStation[];
  /** The BN station where a branch joins; the branch runs on down the main line. */
  junction?: string;
};

const HANOI: LineStation[] = [
  { code: 'HNO', km: 0 },
  { code: 'GLA', km: 5 },
];

const LINES: readonly LineDef[] = [
  { id: MAIN_LINE_ID, maTuyen: 1, nameVi: 'Hà Nội – Sài Gòn', nameEn: 'Ha Noi – Sai Gon', shortVi: 'Bắc–Nam', shortEn: 'North–South', kmMarkers: true, seed: [] },
  { id: 'LC', maTuyen: 5, nameVi: 'Hà Nội – Lào Cai', nameEn: 'Ha Noi – Lao Cai', shortVi: 'Lào Cai', shortEn: 'Lao Cai', kmMarkers: true, seed: HANOI },
  { id: 'HP', maTuyen: 2, nameVi: 'Hà Nội – Hải Phòng', nameEn: 'Ha Noi – Hai Phong', shortVi: 'Hải Phòng', shortEn: 'Hai Phong', kmMarkers: true, seed: HANOI },
  { id: 'DD', maTuyen: 3, nameVi: 'Hà Nội – Đồng Đăng', nameEn: 'Ha Noi – Dong Dang', shortVi: 'Đồng Đăng', shortEn: 'Dong Dang', kmMarkers: true, seed: HANOI },
  { id: 'TN', maTuyen: 4, nameVi: 'Hà Nội – Thái Nguyên', nameEn: 'Ha Noi – Thai Nguyen', shortVi: 'Thái Nguyên', shortEn: 'Thai Nguyen', kmMarkers: true, seed: HANOI },
  { id: 'PT', maTuyen: 8, nameVi: 'Phan Thiết – Sài Gòn', nameEn: 'Phan Thiet – Sai Gon', shortVi: 'Phan Thiết', shortEn: 'Phan Thiet', kmMarkers: false, seed: [{ code: 'PTH', km: 0 }], junction: 'MMA' },
  { id: 'QN', maTuyen: 9, nameVi: 'Quy Nhơn – Sài Gòn', nameEn: 'Quy Nhon – Sai Gon', shortVi: 'Quy Nhơn', shortEn: 'Quy Nhon', kmMarkers: false, seed: [{ code: 'QNH', km: 0 }], junction: 'DTR' },
];

/** The last station in Vietnam: trains to China end there for us. */
const BORDER_STATION = 'DDA';
/** The North–South timetable has these, from its own source. */
const NORTH_SOUTH_CODE = /^SE([1-9]|10)$/;
/** Km are whole numbers in the source, so two trains may be a little apart. */
const MAX_KM_GAP = 1.5;
/** JSE17 is SE17, but its page has it leave Đông Hà 8 minutes later. */
const MAX_TWIN_GAP_MIN = 10;

/** `down`: the listed direction, away from the start of the line. */
type Placeable = { train: NetworkTrain; down: boolean };
/** One code on one day. `midnight`: the stations where it stands across midnight. */
type Run = { date: LocalDate; stops: Stop[]; midnight: string[]; tuyens: Set<number>; down: boolean };

/** `mainLine`: the North–South stations with their km, from its own timetable. */
export function convertNetwork(days: RawNetworkDay[], mainLine: LineStation[]): NetworkData {
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const firstDay = sorted[0];
  if (!firstDay) throw new Error('no captured days');

  const notes: string[] = [];
  const regular = withoutCharters(runsByCode(sorted), notes);
  const placeables = [...regular].map(([code, runs]) => toTrain(code, runs, notes));
  const kept = dropDuplicates(placeables);
  const km = placeStations(kept.placeables, mainLine);

  const order = LINES.map((l) => l.id);
  return {
    trains: kept.placeables
      .map((p) => p.train)
      .sort((a, b) => order.indexOf(a.lineId) - order.indexOf(b.lineId)),
    lines: LINES.map(({ maTuyen: _, seed: __, junction: ___, ...line }) => ({
      ...line,
      timetableDate: vnToday(new Date(firstDay.capturedAt)),
      stations: [...km.get(line.id)!]
        .map(([code, k]) => ({ code, km: k }))
        .sort((a, b) => a.km - b.km || a.code.localeCompare(b.code)),
    })),
    dropped: kept.dropped,
    notes,
  };
}

function runsByCode(days: RawNetworkDay[]): Map<string, Run[]> {
  const byCode = new Map<string, Run[]>();
  for (const day of days) {
    for (const raw of day.trains) {
      const code = normalizeTrainCode(raw.macTau);
      if (NORTH_SOUTH_CODE.test(code)) continue;
      const lists = day.lists.filter((l) => l.macTaus.some((t) => t.paTau === raw.paTau));
      const runs = byCode.get(code) ?? [];
      if (runs.some((r) => r.date === day.date)) throw new Error(`${code} is listed twice on ${day.date}`);
      byCode.set(code, runs);
      runs.push({
        date: day.date,
        ...readStops(code, day.date, raw),
        tuyens: new Set(lists.map((l) => l.maTuyen)),
        down: lists.some((l) => l.chieu === 1),
      });
    }
  }
  return byCode;
}

const routeOf = (run: Run): string => run.stops.map((s) => s.stationCode).join('-');
const datesOf = (runs: Run[]): string => runs.map((r) => r.date).join(', ');

/**
 * A code whose route changes between days is a charter: next week it runs
 * elsewhere, so it has no timetable to show. One of its runs may also be listed
 * under a second code, on a single day.
 */
function withoutCharters(byCode: Map<string, Run[]>, notes: string[]): Map<string, Run[]> {
  const isCharter = (runs: Run[]) => new Set(runs.map(routeOf)).size > 1;
  const charterCodeByRun = new Map(
    [...byCode]
      .filter(([, runs]) => isCharter(runs))
      .flatMap(([code, runs]) => runs.map((r) => [JSON.stringify(r.stops), code] as const)),
  );
  return new Map(
    [...byCode].filter(([code, runs]) => {
      if (isCharter(runs)) {
        notes.push(`${code}: left out, a charter: ${runs.map((r) => `${r.date} ${routeOf(r)}`).join(', ')}`);
        return false;
      }
      const sameAs = runs.length === 1 ? charterCodeByRun.get(JSON.stringify(runs[0]!.stops)) : undefined;
      if (sameAs) notes.push(`${code}: left out, a run of the charter ${sameAs}: ${datesOf(runs)} ${routeOf(runs[0]!)}`);
      return !sameAs;
    }),
  );
}

type Version<T> = { key: string; items: T[] };

/** The key most items share; on a tie, the one seen last. Items are in date order. */
function mostCommon<T>(items: T[], keyOf: (item: T) => string): { best: Version<T>; others: Version<T>[] } {
  const versions = new Map<string, Version<T>>();
  for (const item of items) {
    const key = keyOf(item);
    const version = versions.get(key) ?? { key, items: [] };
    version.items.push(item);
    // Put back at the end, so that the version seen last comes last.
    versions.delete(key);
    versions.set(key, version);
  }
  const all = [...versions.values()];
  const best = all.reduce((a, b) => (b.items.length >= a.items.length ? b : a));
  return { best, others: all.filter((v) => v !== best) };
}

function toTrain(code: string, runs: Run[], notes: string[]): Placeable {
  const times = mostCommon(runs, (r) => JSON.stringify(r.stops));
  for (const other of times.others) {
    notes.push(`${code}: other times on ${datesOf(other.items)}; kept those of ${datesOf(times.best.items)}`);
  }

  const { stops, midnight, tuyens, down } = times.best.items.at(-1)!;
  for (const station of midnight) {
    notes.push(`${code}: stands at ${station} across midnight; only the departure is kept`);
  }
  return {
    train: {
      code,
      type: /^\p{L}+/u.exec(code)?.[0] ?? code,
      lineId: lineOf(code, tuyens, stops),
      operatingDays: runs.reduce((mask, r) => mask | (1 << weekday(r.date)), 0),
      nameVi: `Tàu ${code}`,
      nameEn: `Train ${code}`,
      stops,
    },
    down,
  };
}

/** The stops of one run, and the stations where it stands across midnight. */
function readStops(code: string, date: LocalDate, raw: RawNetworkTrain): Pick<Run, 'stops' | 'midnight'> {
  const rows = raw.gioTaus.map((row) => {
    // The times have no station code: the km gives it, the name confirms it.
    const ga = raw.gas.find((g) => g.km === row.km);
    if (ga?.tenGa !== row.tenGa) {
      throw new Error(`${code} on ${date}: "${row.tenGa}" at km ${row.km} is not in its station list`);
    }
    return { ...row, maGa: ga.maGa };
  });
  const border = rows.findIndex((r) => r.maGa === BORDER_STATION);
  const inVietnam = border < 0 ? rows : rows.slice(0, border + 1);

  const midnight: string[] = [];
  const stops = inVietnam.map((row, i): Stop => {
    const isLast = i === inVietnam.length - 1;
    const depMin = minutes(row.gioDi);
    let arrMin: number | null = i === 0 ? null : minutes(row.gioDen);
    // A stop has one date. When arrival is on the day before, it cannot be written.
    if (!isLast && arrMin !== null && arrMin > depMin) {
      arrMin = null;
      midnight.push(row.maGa);
    }
    return {
      stationCode: row.maGa,
      seq: i + 1,
      dayOffset: (Date.parse(`${row.ngayDi}Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000,
      arrMin,
      depMin: isLast ? null : depMin,
      km: row.km,
    };
  });
  if (stops[0]?.dayOffset !== 0) throw new Error(`${code} on ${date}: does not leave its origin on that day`);
  return { stops, midnight };
}

/** 0 = Monday. */
const weekday = (date: LocalDate): number => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;

/**
 * Branch trains are listed under the main line too. The branch wins, unless the
 * train does not touch it: the site lists some main line runs there (SE48).
 */
function lineOf(code: string, tuyens: Set<number>, stops: Stop[]): RailLineId {
  const listed = LINES.filter((l) => tuyens.has(l.maTuyen));
  const branch = listed.find((l) => l.junction && stops.some((s) => s.stationCode === l.seed[0]?.code));
  const line = branch ?? listed.find((l) => !l.junction);
  if (!line) throw new Error(`${code}: no line for maTuyen ${[...tuyens].join(', ')}`);
  return line.id;
}

/** Same stations, same start and end, and nearly the same departures between. */
function isSameRun(a: Stop[], b: Stop[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((s, i) => {
    const o = b[i]!;
    const gap = Math.abs(timeOf(s) - timeOf(o));
    return s.stationCode === o.stationCode && gap <= (i === 0 || i === a.length - 1 ? 0 : MAX_TWIN_GAP_MIN);
  });
}

const timeOf = (s: Stop): number => s.dayOffset * 1440 + (s.depMin ?? s.arrMin ?? 0);

/** The same train under two codes: the longer code goes if the other covers all its days. */
function dropDuplicates(placeables: Placeable[]): { placeables: Placeable[]; dropped: NetworkData['dropped'] } {
  const dropped: NetworkData['dropped'] = [];
  const kept = placeables.filter((p) => {
    const twin = placeables.find(
      (o) =>
        o.train.code.length < p.train.code.length &&
        (p.train.operatingDays & ~o.train.operatingDays) === 0 &&
        isSameRun(o.train.stops, p.train.stops),
    );
    if (twin) dropped.push({ code: p.train.code, sameAs: twin.train.code });
    return !twin;
  });
  return { placeables: kept, dropped };
}

type KmByStation = Map<string, number>;

function put(axis: KmByStation, station: string, km: number, who: string): void {
  const known = axis.get(station);
  if (known === undefined) axis.set(station, km);
  else if (Math.abs(known - km) > MAX_KM_GAP) {
    throw new Error(`${who}: ${station} is at km ${km}, but at km ${known} by the trains before it`);
  }
}

/** Every line's stations with their km, from its seed and its trains. */
function placeStations(placeables: Placeable[], mainLine: LineStation[]): Map<RailLineId, KmByStation> {
  const result = new Map<RailLineId, KmByStation>();
  for (const line of LINES) {
    const seed = line.id === MAIN_LINE_ID ? mainLine : line.seed;
    const axis: KmByStation = new Map(seed.map((s) => [s.code, s.km]));
    placeTrains(axis, line.id, placeables.filter((p) => p.train.lineId === line.id));
    const main = result.get(MAIN_LINE_ID);
    if (line.junction && main) continueOnMainLine(axis, main, line.id, line.junction);
    result.set(line.id, axis);
  }
  return result;
}

function placeTrains(axis: KmByStation, lineId: RailLineId, placeables: Placeable[]): void {
  const shared = ({ train }: Placeable) => train.stops.filter((s) => axis.has(s.stationCode));
  const waiting = [...placeables];
  while (waiting.length > 0) {
    const next = waiting.findIndex((p) => shared(p).length > 0);
    if (next < 0) {
      throw new Error(`${lineId}: no station in common with the line: ${waiting.map((p) => p.train.code).join(', ')}`);
    }
    const [placeable] = waiting.splice(next, 1) as [Placeable];
    const { train, down } = placeable;
    const known = shared(placeable);
    const a = known[0]!;
    const b = known.at(-1)!;
    const origin = axis.get(a.stationCode)!;
    const increasing = known.length > 1 ? axis.get(b.stationCode)! > origin : down;
    const direction = increasing ? 1 : -1;
    for (const s of train.stops) put(axis, s.stationCode, origin + direction * (s.km - a.km), train.code);
    const kms = train.stops.map((s) => axis.get(s.stationCode)! * direction);
    if (kms.some((km, i) => i > 0 && km <= kms[i - 1]!)) {
      throw new Error(`${train.code}: does not run one way along ${lineId}`);
    }
  }
}

/** Adds the main line's stations south of the junction to a branch. */
function continueOnMainLine(axis: KmByStation, main: KmByStation, lineId: RailLineId, junction: string): void {
  const onBranch = axis.get(junction);
  const onMain = main.get(junction);
  // Without a train through the junction the branch has no km there to go on from.
  if (onBranch === undefined || onMain === undefined) return;
  for (const [station, km] of main) {
    if (km > onMain) put(axis, station, onBranch + km - onMain, lineId);
  }
}
