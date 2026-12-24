import { describe, expect, it } from 'vitest';
import { diffTimetable, isEmptyDiff, type Train } from '../src/index';

type Spec = [code: string, dayOffset: number, min: number, km: number];

const train = (code: string, specs: Spec[]): Train => ({
  code,
  nameVi: code,
  nameEn: code,
  lineId: 'BN',
  operatingDays: 127,
  stops: specs.map(([stationCode, dayOffset, min, km], i) => ({
    stationCode,
    seq: i + 1,
    dayOffset,
    arrMin: i === specs.length - 1 ? min : null,
    depMin: i === specs.length - 1 ? null : min,
    km,
  })),
});

const HUE: Spec = ['HUE', 1, 630, 688.3];
const se1 = train('SE1', [['HNO', 0, 1305, 0], HUE, ['SGO', 2, 330, 1726]]);
const se9 = train('SE9', [['HNO', 0, 780, 0], ['SGO', 2, 600, 1726]]);
const withHue = (hue: Spec) => train('SE1', [['HNO', 0, 1305, 0], hue, ['SGO', 2, 330, 1726]]);

describe('diffTimetable', () => {
  it('is empty for the same timetable, in any train order', () => {
    const diff = diffTimetable([se1, se9], [se9, se1]);
    expect(diff).toEqual({ added: [], removed: [], changed: [] });
    expect(isEmptyDiff(diff)).toBe(true);
  });

  it('reports only the stop whose time changed', () => {
    const diff = diffTimetable([se1], [withHue(['HUE', 1, 640, 688.3])]);
    expect(diff.changed).toEqual([
      { trainCode: 'SE1', stops: [{ stationCode: 'HUE', before: '10:30+1', after: '10:40+1' }] },
    ]);
    expect(isEmptyDiff(diff)).toBe(false);
  });

  it('lists added and removed trains', () => {
    expect(diffTimetable([se1, se9], [se1])).toEqual({ added: [], removed: ['SE9'], changed: [] });
    expect(diffTimetable([se1], [se1, se9])).toEqual({ added: ['SE9'], removed: [], changed: [] });
  });

  it('puts null on the side where a train does not stop, in km order', () => {
    const after = train('SE1', [['HNO', 0, 1305, 0], ['VIN', 1, 200, 319], ['SGO', 2, 330, 1726]]);
    expect(diffTimetable([se1], [after]).changed[0]!.stops).toEqual([
      { stationCode: 'VIN', before: null, after: '03:20+1' },
      { stationCode: 'HUE', before: '10:30+1', after: null },
    ]);
  });

  it('adds the km to both sides when it differs by 0.1 or more', () => {
    expect(diffTimetable([se1], [withHue(['HUE', 1, 630, 688.4])]).changed[0]!.stops).toEqual([
      { stationCode: 'HUE', before: '10:30+1 km 688.3', after: '10:30+1 km 688.4' },
    ]);
  });

  it('ignores the float32 noise of stored km values', () => {
    expect(isEmptyDiff(diffTimetable([withHue(['HUE', 1, 630, Math.fround(688.3)])], [se1]))).toBe(true);
  });
});
