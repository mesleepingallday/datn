import type { LocalDate, Stop } from '@vr/core';
import { addDays, WEEKDAY_LONG_EN, WEEKDAY_VI, weekdayIndex } from './dates';
import { formatMinutes } from './format';
import type { Place } from './live-format';

/**
 * The train-detail timeline (spec §3 "Train detail"): which rows to draw for a train's stops and
 * your segment. Pure: no react-native import.
 */

export type StopRole = 'board' | 'alight' | 'inside' | 'outside';
/** Mirrors `RailSeg` in components/line/TimelineRail. */
export type Seg = 'go' | 'idle' | 'none';
export type Dot = 'start' | 'end' | 'mid' | 'outside';

export type StopRow = {
  kind: 'stop';
  key: string;
  stop: Stop;
  role: StopRole;
  above: Seg;
  below: Seg;
  dot: Dot;
  /** The main time shown (`HH:mm`), or null for none. */
  time: string | null;
  /** True when `time` is an estimate (`~`): the alighting stop with no published arrival. */
  approx: boolean;
  /** A published arrival shown next to the departure, when the stop has both. */
  arrival: string | null;
  /** M4 slot: the live expected time, shown next to the scheduled one. */
  expected?: string;
  /** M4 slot: the train has passed this stop (dimmed). */
  passed?: boolean;
};
export type DayRow = { kind: 'day'; key: string; dayOffset: number; seg: Seg };
export type CollapsedRow = { kind: 'collapsed'; key: string; side: 'before' | 'after'; count: number; seg: Seg };
/** M4 slot: "the train is here", between two stops. */
export type HereRow = { kind: 'here'; key: string; place: Place; seg: Seg };
export type TimelineRow = StopRow | DayRow | CollapsedRow | HereRow;

export type TimelineOptions = {
  from?: string;
  to?: string;
  expanded?: { before?: boolean; after?: boolean };
};

/** Board and alight indexes; the whole train when the segment is missing or invalid. */
export function segmentIndexes(stops: Stop[], from?: string, to?: string): { board: number; alight: number; whole: boolean } {
  const b = from ? stops.findIndex((s) => s.stationCode === from) : -1;
  const a = to ? stops.findIndex((s) => s.stationCode === to) : -1;
  if (b >= 0 && a > b) return { board: b, alight: a, whole: false };
  return { board: 0, alight: Math.max(0, stops.length - 1), whole: true };
}

/** Below this many hidden stops, they are shown instead of a collapsed row. */
const MIN_COLLAPSE = 2;

export function timelineRows(stops: Stop[], opts: TimelineOptions = {}): TimelineRow[] {
  if (stops.length === 0) return [];
  const { board, alight } = segmentIndexes(stops, opts.from, opts.to);
  const last = stops.length - 1;
  const segBelow = (i: number): Seg => (i >= last ? 'none' : i >= board && i < alight ? 'go' : 'idle');
  const segAbove = (i: number): Seg => (i <= 0 ? 'none' : segBelow(i - 1));

  const before = board;
  const after = last - alight;
  const hideBefore = before >= MIN_COLLAPSE && !opts.expanded?.before;
  const hideAfter = after >= MIN_COLLAPSE && !opts.expanded?.after;

  const rows: TimelineRow[] = [];
  let lastDay: number | null = null;
  for (let i = 0; i < stops.length; i++) {
    if (hideBefore && i < board) {
      if (i === 0) rows.push({ kind: 'collapsed', key: 'before', side: 'before', count: before, seg: 'idle' });
      continue;
    }
    if (hideAfter && i > alight) {
      if (i === alight + 1) rows.push({ kind: 'collapsed', key: 'after', side: 'after', count: after, seg: 'idle' });
      continue;
    }
    const stop = stops[i]!;
    if (lastDay === null ? stop.dayOffset > 0 : stop.dayOffset > lastDay) {
      rows.push({ kind: 'day', key: `day-${stop.dayOffset}`, dayOffset: stop.dayOffset, seg: lastDay === null ? 'none' : segAbove(i) });
    }
    lastDay = stop.dayOffset;

    const role: StopRole = i === board ? 'board' : i === alight ? 'alight' : i > board && i < alight ? 'inside' : 'outside';
    const dot: Dot = role === 'board' ? 'start' : role === 'alight' ? 'end' : role === 'inside' ? 'mid' : 'outside';
    let time: string | null;
    let approx = false;
    let arrival: string | null = null;
    if (role === 'alight' || stop.depMin === null) {
      time = stop.arrMin !== null ? formatMinutes(stop.arrMin) : stop.depMin !== null ? formatMinutes(stop.depMin) : null;
      approx = stop.arrMin === null && stop.depMin !== null;
    } else {
      time = formatMinutes(stop.depMin);
      if (stop.arrMin !== null && role !== 'board') arrival = formatMinutes(stop.arrMin);
    }
    rows.push({
      kind: 'stop',
      key: `${stop.seq}-${stop.stationCode}`,
      stop,
      role,
      above: segAbove(i),
      below: segBelow(i),
      dot,
      time,
      approx,
      arrival,
    });
  }
  return rows;
}

const abs = (s: Stop, min: number) => s.dayOffset * 1440 + min;

export type SegmentSummary = {
  from: Stop;
  to: Stop;
  dep: string;
  arr: string;
  /** No published arrival at `to`: `arr` is its departure, shown as `~`. */
  arrApprox: boolean;
  durationMin: number;
  km: number;
};

/** Your segment in one line: "Hà Nội 19:20 → Đà Nẵng ~07:45, 12h 25m, 791 km". */
export function segmentSummary(stops: Stop[], from?: string, to?: string): SegmentSummary | null {
  if (stops.length < 2) return null;
  const { board, alight } = segmentIndexes(stops, from, to);
  const f = stops[board]!;
  const t = stops[alight]!;
  const depMin = f.depMin ?? f.arrMin;
  const arrMin = t.arrMin ?? t.depMin;
  if (depMin === null || arrMin === null) return null;
  return {
    from: f,
    to: t,
    dep: formatMinutes(depMin),
    arr: formatMinutes(arrMin),
    arrApprox: t.arrMin === null,
    durationMin: abs(t, arrMin) - abs(f, depMin),
    km: t.km - f.km,
  };
}

/** A day divider's label: "Thứ Bảy, 13/12" with a service date, else null (use "Ngày N"). */
export function dayLabel(service: LocalDate | undefined, dayOffset: number, lang: string): string | null {
  if (!service) return null;
  const date = addDays(service, dayOffset);
  const [, m, d] = date.split('-');
  const w = weekdayIndex(date);
  return `${(lang === 'vi' ? WEEKDAY_VI : WEEKDAY_LONG_EN)[w]}, ${d}/${m}`;
}
