import { describe, expect, it } from 'vitest';
import { validateDataset } from '../src/index';

const station = (code: string, lat: number, lng: number, extra: object = {}) => ({
  code,
  nameVi: `Ga ${code}`,
  nameEn: `${code} Station`,
  province: 'P',
  lat,
  lng,
  facilities: [],
  ...extra,
});

const stations = () => [station('HN', 21.0245, 105.8412), station('DN', 16.0718, 108.2093), station('SG', 10.782, 106.6772)];

const train = (stops: object[], code = 'SE1') => ({
  code,
  nameVi: 'Tàu',
  nameEn: 'Train',
  operatingDays: 127,
  stops,
});

const goodStops = () => [
  { stationCode: 'HN', seq: 1, dayOffset: 0, arrMin: null, depMin: 1165, km: 0 },
  { stationCode: 'DN', seq: 2, dayOffset: 1, arrMin: 630, depMin: 642, km: 791 },
  { stationCode: 'SG', seq: 3, dayOffset: 2, arrMin: 305, depMin: null, km: 1726 },
];

const withStop = (i: number, patch: object) => goodStops().map((s, j) => (j === i ? { ...s, ...patch } : s));

const errorsOf = (st: unknown, tr: unknown): string[] => {
  const r = validateDataset(st, tr);
  if (r.ok) throw new Error('expected failure');
  return r.errors;
};

describe('validateDataset', () => {
  it('accepts a valid dataset', () => {
    const r = validateDataset(stations(), [train(goodStops())]);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.stations).toHaveLength(3);
      expect(r.data.trains[0]!.stops).toHaveLength(3);
    }
  });

  it('rejects an unknown station code in a stop', () => {
    expect(errorsOf(stations(), [train(withStop(2, { stationCode: 'XYZ' }))])).toEqual([
      'SE1 stop 3: unknown station XYZ',
    ]);
  });

  it('rejects seq that is not strictly increasing', () => {
    expect(errorsOf(stations(), [train(withStop(1, { seq: 1 }))])).toEqual([
      'SE1 stop 1: seq must be strictly increasing',
    ]);
  });

  it('rejects time going backwards', () => {
    expect(errorsOf(stations(), [train(withStop(2, { dayOffset: 0, arrMin: 100 }))])).toEqual([
      'SE1 stop 3: time goes backwards',
    ]);
  });

  it('rejects arrival after departure at a stop', () => {
    expect(errorsOf(stations(), [train(withStop(1, { arrMin: 700, depMin: 650 }))])).toEqual([
      'SE1 stop 2: arrival is after departure',
    ]);
  });

  it('rejects km that does not increase', () => {
    expect(errorsOf(stations(), [train(withStop(2, { km: 791 }))])).toEqual([
      'SE1 stop 3: km must be strictly increasing',
    ]);
  });

  it('rejects a station missing nameEn', () => {
    const st = stations();
    delete (st[0] as Partial<ReturnType<typeof station>>).nameEn;
    const errs = errorsOf(st, [train(goodStops())]);
    expect(errs).toEqual(['station[0] nameEn: Invalid input: expected string, received undefined']);
  });

  it('rejects coordinates outside the Vietnam bbox', () => {
    const st = stations();
    st[0] = station('HN', 30, 105.8);
    st[1] = station('DN', 16, 120);
    expect(errorsOf(st, [])).toEqual([
      'station[0] lat: Too big: expected number to be <=24',
      'station[1] lng: Too big: expected number to be <=110',
    ]);
  });

  it('rejects duplicate station and train codes', () => {
    const errs = errorsOf([...stations(), station('HN', 21, 105.8)], [train(goodStops()), train(goodStops())]);
    expect(errs).toEqual(['duplicate station code HN', 'duplicate train code SE1']);
  });

  it('collects all errors instead of stopping at the first', () => {
    const stops = withStop(2, { stationCode: 'XYZ', km: 100 });
    expect(errorsOf(stations(), [train(stops)])).toEqual([
      'SE1 stop 3: unknown station XYZ',
      'SE1 stop 3: km must be strictly increasing',
    ]);
  });

  it('keeps the optional train type', () => {
    const r = validateDataset(stations(), [{ ...train(goodStops()), type: 'SE' }]);
    expect(r.ok && r.data.trains[0]).toMatchObject({ type: 'SE' });
  });
});
