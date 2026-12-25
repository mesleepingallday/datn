import {
  DELAYED_FROM_MIN,
  normalizeTrainCode,
  normalizeVi,
  vnToday,
  type NetworkLineDto,
  type NetworkStation,
  type RunSummaryDto,
} from '@vr/core';
import type { TFunction } from 'i18next';
import { durationParts } from '../format';
import { localName, type Lang } from '../i18n';
import { capitalize, statusLabel, statusTone, vnDayMonth, vnTime, type Tone } from '../live-format';
import { shortLineName } from '../network-lines';
import type { PlacedTrain } from './positions';

/** The lists beside the map, as text. Pure: no react-native import. */

type NameOf = (code: string) => string;

/**
 * Where a train is on its way: standing at a station, or `minutes` before it arrives at its next
 * stop at `time`, both null when nobody knows; or `due`: it should have been there by now, and
 * where it is since is not known.
 */
export type Where =
  | { kind: 'at'; code: string }
  | { kind: 'due'; code: string }
  | { kind: 'ahead'; code: string; minutes: number | null; time: string | null };

/** A train is taken to stand at a stop at least this long after it got there. */
const STANDS_MS = 60_000;

export function whereNow(run: RunSummaryDto, at: Date): Where | null {
  if (run.atStationCode) return { kind: 'at', code: run.atStationCode };
  const stop = run.nextStop;
  if (!stop) return null;
  if (run.motion) {
    // Between two answers of the server a train gets to its stop and waits there until it should leave.
    const there = Date.parse(run.motion.toAt);
    const leaves = Math.max(there + STANDS_MS, stop.expectedAt ? Date.parse(stop.expectedAt) : 0);
    if (at.getTime() >= there) return { kind: at.getTime() < leaves ? 'at' : 'due', code: stop.stationCode };
  }
  // An API from before arrivals were given apart has one time per stop.
  const arrive = stop.expectedArriveAt ?? stop.expectedAt;
  if (!arrive) return { kind: 'ahead', code: stop.stationCode, minutes: null, time: null };
  const minutes = Math.max(1, Math.ceil((Date.parse(arrive) - at.getTime()) / 60_000));
  return { kind: 'ahead', code: stop.stationCode, minutes, time: vnTime(arrive) };
}

/** "12 phút", "1 giờ 5 phút". */
export function minutesText(t: TFunction, minutes: number): string {
  return minutes < 60 ? t('map.minutes', { count: minutes }) : t('results.duration', durationParts(minutes));
}

/**
 * "Theo lịch", "Đúng giờ", "Chậm 25 phút", "Đang dừng, chậm 40 phút". For a moment to come (`forecast`) the delay
 * of a stopped train is left out: it only says that the train is taken to stand until then.
 */
export function runStatusText(t: TFunction, run: Pick<RunSummaryDto, 'status' | 'basis' | 'delayMin'>, forecast = false): string {
  const status = statusLabel(t, run.status, run.delayMin, run.basis);
  if (forecast || run.status !== 'stopped' || run.delayMin < DELAYED_FROM_MIN) return status;
  const late = statusLabel(t, 'delayed', run.delayMin, run.basis);
  return `${status}, ${late.charAt(0).toLowerCase()}${late.slice(1)}`;
}

/** "Giữa A và B"; null at the end of the line. */
export function betweenText(t: TFunction, run: Pick<RunSummaryDto, 'prev' | 'next'>, nameOf: NameOf): string | null {
  if (!run.prev || !run.next) return null;
  return capitalize(t('live.between', { a: nameOf(run.prev.code), b: nameOf(run.next.code) }));
}

export type TrainRowData = {
  key: string;
  code: string;
  /** "Hà Nội → Sài Gòn", with the date when two runs of the train are on the line. */
  route: string;
  /** "Khởi hành 19:25" while sorted by it, for an older run with the date, which `route` then leaves out; else empty. */
  departs: string;
  status: string;
  tone: Tone;
  /** "Ga Huế · còn 12 phút", "Đang dừng ở ga Huế", "Dự kiến đã đến ga Huế". */
  where: string;
  /** The stations a search finds it by. */
  names: string;
};

function whereText(t: TFunction, run: RunSummaryDto, where: Where | null, nameOf: NameOf): string {
  if (where?.kind === 'at') return t('map.standingAt', { station: nameOf(where.code) });
  if (where?.kind === 'due') return t('map.dueAt', { station: nameOf(where.code) });
  if (run.status === 'stopped' || !where) return betweenText(t, run, nameOf) ?? '';
  const station = nameOf(where.code);
  return where.minutes === null
    ? t('map.nextUnknown', { station })
    : t('map.nextIn', { station, duration: minutesText(t, where.minutes) });
}

const codeParts = (code: string) => {
  const [, letters = '', digits = '0'] = /^(\D*)(\d*)/.exec(normalizeVi(code)) ?? [];
  return { letters, number: Number(digits) };
};

/** SE2 before SE10; codes that read alike (HD1, HĐ1) side by side. */
function byCode(a: PlacedTrain, b: PlacedTrain): number {
  const [x, y] = [codeParts(a.run.trainCode), codeParts(b.run.trainCode)];
  if (x.letters !== y.letters) return x.letters < y.letters ? -1 : 1;
  return x.number - y.number || (a.key < b.key ? -1 : 1);
}

export type TrainSort = 'code' | 'time';

/** The earliest scheduled departure first. An API from before `departAt` does not send it. */
function byTime(a: PlacedTrain, b: PlacedTrain): number {
  const [x, y] = [a, b].map(({ run }) => (run.departAt ? Date.parse(run.departAt) : Infinity)) as [number, number];
  return x === y ? byCode(a, b) : x - y;
}

/** A row per train at the moment `at`; `forecast` when that is still to come. */
export function trainRows(
  trains: readonly PlacedTrain[],
  at: Date,
  t: TFunction,
  nameOf: NameOf,
  { sort = 'code', forecast = false }: { sort?: TrainSort; forecast?: boolean } = {},
): TrainRowData[] {
  const latest = new Map<string, string>();
  for (const { run } of trains) if (run.serviceDate > (latest.get(run.trainCode) ?? '')) latest.set(run.trainCode, run.serviceDate);
  return [...trains].sort(sort === 'time' ? byTime : byCode).map(({ key, run }) => {
    const where = whereNow(run, at);
    const ends = `${nameOf(run.originCode)} → ${nameOf(run.terminusCode)}`;
    const older = run.serviceDate !== latest.get(run.trainCode);
    const departAt = sort === 'time' && run.departAt ? run.departAt : null;
    const departs = departAt ? vnTime(departAt) + (older ? `, ${vnDayMonth(vnToday(new Date(departAt)))}` : '') : '';
    return {
      key,
      code: run.trainCode,
      route: older && !departs ? `${ends} · ${t('live.runDate', { date: vnDayMonth(run.serviceDate) })}` : ends,
      departs: departs && t('map.departs', { time: departs }),
      status: runStatusText(t, run, forecast),
      tone: statusTone(run.status, run.basis),
      where: whereText(t, run, where, nameOf),
      names: [run.originCode, run.terminusCode, where?.code].map((c) => (c ? nameOf(c) : '')).join('|'),
    };
  });
}

/** `next` with every row of `prev` that reads the same, or `prev` itself: only a changed row is drawn again. */
export function keepRows(prev: readonly TrainRowData[], next: readonly TrainRowData[]): readonly TrainRowData[] {
  const before = new Map(prev.map((r) => [r.key, r]));
  const same = (a: TrainRowData, b: TrainRowData) => (Object.keys(b) as (keyof TrainRowData)[]).every((k) => a[k] === b[k]);
  const rows = next.map((r) => {
    const old = before.get(r.key);
    return old && same(old, r) ? old : r;
  });
  return rows.length === prev.length && rows.every((r, i) => r === prev[i]) ? prev : rows;
}

/** What is looked for, without the "Ga" that the rows write before a station's name. */
const searched = (query: string) => normalizeVi(query).replace(/^ga\s+/, '');

/** The trains whose code or stations have `query` in them, whatever its accents, case and spaces. */
export function searchTrains(rows: readonly TrainRowData[], query: string): readonly TrainRowData[] {
  const name = searched(query);
  if (!name) return rows;
  const code = normalizeVi(normalizeTrainCode(query));
  return rows.filter((r) => (code !== '' && normalizeVi(r.code).includes(code)) || normalizeVi(r.names).includes(name));
}

/** The average to the next stop in whole km/h, as read at `asOf`; null for a train that does not move. */
export function legSpeed(run: RunSummaryDto, asOf: Date): number | null {
  if (!run.motion || run.atStationCode) return null;
  const km = Math.abs(run.motion.toKm - run.km);
  const hours = (Date.parse(run.motion.toAt) - asOf.getTime()) / 3_600_000;
  return hours > 0 && km > 0 ? Math.round(km / hours) : null;
}

export type StationRowData = {
  code: string;
  name: string;
  /** The province and, with every line shown, the lines it is on. */
  detail: string;
  search: string;
  lat: number;
  lng: number;
};

/** The stations of the chosen line, or of every line in turn, each once. */
export function stationRows(lines: readonly NetworkLineDto[], lineId: string | null, lang: Lang): StationRowData[] {
  const found = new Map<string, { station: NetworkStation; on: string[] }>();
  for (const line of lines) {
    if (lineId !== null && line.id !== lineId) continue;
    for (const station of line.stations) {
      const entry = found.get(station.code) ?? { station, on: [] };
      entry.on.push(shortLineName(line, lang));
      found.set(station.code, entry);
    }
  }
  return [...found.values()].map(({ station: s, on }) => ({
    code: s.code,
    name: localName(s, lang),
    detail: [s.province, lineId === null ? on.join(', ') : ''].filter(Boolean).join(' · '),
    search: normalizeVi([s.nameVi, s.nameEn, s.code, ...s.aliases].join('|')),
    lat: s.lat,
    lng: s.lng,
  }));
}

export function searchStations(rows: readonly StationRowData[], query: string): readonly StationRowData[] {
  const q = searched(query);
  return q ? rows.filter((r) => r.search.includes(q)) : rows;
}
