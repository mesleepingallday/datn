import type { Stop } from '@vr/core';
import { describe, expect, it } from 'vitest';
import { bookingTrip, BOOKING_URL } from '../src/lib/booking';
import { dayLabel, segmentSummary, timelineRows, type StopRow } from '../src/lib/timeline';

// SE1 from data/curated/trains.json: [code, dayOffset, arrMin, depMin, km].
const SE1_RAW: [string, number, number | null, number | null, number][] = [
  ['HNO', 0, null, 1305, 0], ['PLY', 0, null, 1370, 56], ['NDI', 0, null, 1406, 87], ['NBI', 1, null, 3, 115],
  ['THO', 1, null, 70, 175], ['VIN', 1, null, 208, 319], ['HPO', 1, null, 287, 387], ['DHO', 1, null, 453, 522],
  ['DHA', 1, null, 553, 622], ['HUE', 1, null, 630, 688], ['DNA', 1, null, 809, 791], ['TKY', 1, null, 889, 865],
  ['QNG', 1, null, 959, 928], ['DTR', 1, null, 1130, 1096], ['THA', 1, null, 1238, 1198], ['NTR', 1, null, 1362, 1315],
  ['BHO', 2, null, 332, 1697], ['DIA', 2, null, 349, 1707], ['SGO', 2, 390, null, 1726],
];
const SE1: Stop[] = SE1_RAW.map(([stationCode, dayOffset, arrMin, depMin, km], seq) => ({ stationCode, seq, dayOffset, arrMin, depMin, km }));

const shape = (rows: ReturnType<typeof timelineRows>) =>
  rows.map((r) => (r.kind === 'stop' ? r.stop.stationCode : r.kind === 'day' ? `day${r.dayOffset}` : r.kind === 'collapsed' ? `${r.side}:${r.count}` : 'here'));

describe('timelineRows', () => {
  it('SE1 HNO→HUE: divider between NDI and NBI, later stops collapsed', () => {
    const rows = timelineRows(SE1, { from: 'HNO', to: 'HUE' });
    expect(shape(rows)).toEqual(['HNO', 'PLY', 'NDI', 'day1', 'NBI', 'THO', 'VIN', 'HPO', 'DHO', 'DHA', 'HUE', 'after:9']);
    const day = rows[3]!;
    expect(day.kind === 'day' && day.seg).toBe('go');
    const stops = rows.filter((r): r is StopRow => r.kind === 'stop');
    expect(stops[0]).toMatchObject({ role: 'board', dot: 'start', above: 'none', below: 'go', time: '21:45' });
    expect(stops.at(-1)).toMatchObject({ role: 'alight', dot: 'end', above: 'go', below: 'idle', time: '10:30', approx: true });
  });

  it('expanding the later stops shows them with the day-2 divider', () => {
    const rows = timelineRows(SE1, { from: 'HNO', to: 'HUE', expanded: { after: true } });
    const s = shape(rows);
    expect(s.slice(-5)).toEqual(['NTR', 'day2', 'BHO', 'DIA', 'SGO']);
    const sgo = rows.at(-1) as StopRow;
    expect(sgo).toMatchObject({ role: 'outside', below: 'none', time: '06:30', approx: false });
  });

  it('adds a top divider when the first visible stop is on a later day', () => {
    const rows = timelineRows(SE1, { from: 'NBI', to: 'HUE' });
    expect(shape(rows).slice(0, 3)).toEqual(['before:3', 'day1', 'NBI']);
  });

  it('collapses only when 2 or more stops are hidden', () => {
    expect(shape(timelineRows(SE1, { from: 'PLY', to: 'DIA' })).slice(0, 2)).toEqual(['HNO', 'PLY']);
    expect(shape(timelineRows(SE1, { from: 'PLY', to: 'DIA' })).at(-1)).toBe('SGO');
  });

  it('without a segment the whole train is the segment', () => {
    const rows = timelineRows(SE1);
    expect(rows.filter((r) => r.kind === 'stop')).toHaveLength(19);
    expect(rows.filter((r) => r.kind === 'day').map((r) => r.kind === 'day' && r.dayOffset)).toEqual([1, 2]);
  });
});

describe('segmentSummary', () => {
  it('uses ~departure at an alighting stop without arrival', () => {
    expect(segmentSummary(SE1, 'HNO', 'HUE')).toMatchObject({ dep: '21:45', arr: '10:30', arrApprox: true, durationMin: 765, km: 688 });
  });
  it('exact arrival at the terminus', () => {
    expect(segmentSummary(SE1)).toMatchObject({ arr: '06:30', arrApprox: false, km: 1726 });
  });
});

describe('dayLabel and booking', () => {
  it('labels days from the service date', () => {
    expect(dayLabel('2026-12-12', 1, 'vi')).toBe('Chủ Nhật, 13/12');
    expect(dayLabel(undefined, 1, 'vi')).toBeNull();
  });
  it('booking uses the boarding date', () => {
    expect(BOOKING_URL).toBe('https://dsvn.vn');
    expect(bookingTrip({ code: 'SE1', fromName: 'A', toName: 'B', service: '2026-12-12', boardDayOffset: 1 }).date).toBe('13/12');
  });
});
