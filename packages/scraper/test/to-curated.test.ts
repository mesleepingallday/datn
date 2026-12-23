import { describe, expect, it } from 'vitest';
import { convertGiotaugiave, type RawTrain, type StationCoord } from '../src/to-curated';

const coord = (code: string): StationCoord => ({
  code,
  nameVi: code,
  nameEn: code,
  province: 'P',
  lat: 1,
  lng: 2,
  source: 's',
});
const raw = (gio: string): RawTrain => ({
  source: 'x',
  train: 'SE1',
  chieu: 'L',
  stops: [
    { maGa: 'HNO', tenGa: 'a', km: 0, gioDi: '21:45:00', ngaySo: 0 },
    { maGa: 'DNA', tenGa: 'b', km: 791, gioDi: '13:15:00', ngaySo: 1 },
    { maGa: 'SGO', tenGa: 'c', km: 1726, gioDi: gio, ngaySo: 2 },
  ],
});
const coords = [coord('HNO'), coord('DNA'), coord('SGO'), coord('UNUSED')];

describe('convertGiotaugiave', () => {
  it('maps stops with origin/middle/terminus rules', () => {
    const { trains } = convertGiotaugiave([raw('05:30:00')], coords);
    expect(trains[0]).toMatchObject({
      code: 'SE1',
      type: 'SE',
      lineId: 'BN',
      operatingDays: 127,
      nameVi: 'Tàu Thống Nhất SE1',
      nameEn: 'Reunification Express SE1',
    });
    expect(trains[0]!.stops).toEqual([
      { stationCode: 'HNO', seq: 1, dayOffset: 0, arrMin: null, depMin: 1305, km: 0 },
      { stationCode: 'DNA', seq: 2, dayOffset: 1, arrMin: null, depMin: 795, km: 791 },
      { stationCode: 'SGO', seq: 3, dayOffset: 2, arrMin: 330, depMin: null, km: 1726 },
    ]);
  });
  it('throws on missing coordinates', () => {
    expect(() => convertGiotaugiave([raw('05:30:00')], [coord('HNO'), coord('DNA')])).toThrow(
      'missing coordinates for SGO',
    );
  });
  it('throws on non-zero seconds', () => {
    expect(() => convertGiotaugiave([raw('21:45:30')], coords)).toThrow();
  });
  it('emits only used stations', () => {
    const { stations } = convertGiotaugiave([raw('05:30:00')], coords);
    expect(stations.map((s) => s.code).sort()).toEqual(['DNA', 'HNO', 'SGO']);
    expect(stations[0]).toMatchObject({ facilities: [], lat: 1, lng: 2 });
  });
  it('adds aliases from the alias map, and nothing for unlisted stations', () => {
    const { stations } = convertGiotaugiave([raw('05:30:00')], coords);
    const by = new Map(stations.map((s) => [s.code, s]));
    expect(by.get('HNO')?.aliases).toEqual(['HN', 'Hanoi', 'Ha Noi']);
    expect(by.get('SGO')?.aliases).toContain('TP HCM');
    expect(by.get('DNA')?.aliases).toEqual(['DN', 'Danang']);
    const other = convertGiotaugiave(
      [{ ...raw('05:30:00'), stops: raw('05:30:00').stops.map((s, i) => (i === 1 ? { ...s, maGa: 'UNUSED' } : s)) }],
      coords,
    ).stations.find((s) => s.code === 'UNUSED');
    expect(other).not.toHaveProperty('aliases');
  });
});
