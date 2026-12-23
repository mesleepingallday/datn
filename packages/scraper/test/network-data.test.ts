// Checks the generated files of data/curated, not the code.
import { readFileSync } from 'node:fs';
import { validateDataset } from '@vr/db';
import { describe, expect, it } from 'vitest';
import type { StationCoord } from '../src/to-curated';
import type { CuratedLine, NetworkTrain } from '../src/to-network';

const read = <T>(name: string): T =>
  JSON.parse(readFileSync(new URL(`../../../data/curated/${name}`, import.meta.url), 'utf8')) as T;
const stations = read<StationCoord[]>('stations.json');
const northSouth = read<NetworkTrain[]>('trains.json');
const trains = read<NetworkTrain[]>('network-trains.json');
const { lines } = read<{ lines: CuratedLine[] }>('lines.json');

const hm = (h: number, m: number) => h * 60 + m;

describe('generated network data', () => {
  it('is a valid dataset together with the North–South timetable', () => {
    const result = validateDataset(stations, [...northSouth, ...trains]);
    expect(result.ok ? [] : result.errors).toEqual([]);
  });

  it('has the seven lines, each with trains', () => {
    expect(lines.map((l) => l.id)).toEqual(['BN', 'LC', 'HP', 'DD', 'TN', 'PT', 'QN']);
    for (const line of lines) expect(trains.some((t) => t.lineId === line.id), line.id).toBe(true);
  });

  it('puts every stop on the line of its train, with the same distances', () => {
    for (const t of [...northSouth, ...trains]) {
      const km = new Map(lines.find((l) => l.id === t.lineId)!.stations.map((s) => [s.code, s.km]));
      const first = km.get(t.stops[0]!.stationCode)!;
      for (const s of t.stops) {
        const at = `${t.code} ${s.stationCode}`;
        expect(km.has(s.stationCode), at).toBe(true);
        expect(Math.abs(Math.abs(km.get(s.stationCode)! - first) - s.km), at).toBeLessThanOrEqual(1.5);
      }
    }
  });

  it('gives every train of 30 km or more a believable average speed', () => {
    const speeds = trains.flatMap((t) => {
      const first = t.stops[0]!;
      const last = t.stops.at(-1)!;
      const hours = (last.dayOffset * 1440 + last.arrMin! - first.depMin!) / 60;
      return last.km < 30 ? [] : [{ code: t.code, kmh: last.km / hours }];
    });
    expect(speeds.filter((s) => !(s.kmh >= 20 && s.kmh <= 120))).toEqual([]);
  });

  it('has no second copy of a train, no charter and nothing of the North–South timetable', () => {
    const codes = trains.map((t) => t.code);
    for (const code of ['JSE17', 'JSE18', 'SE45', 'SE46', 'SE47', 'SE48', 'SE61', ...northSouth.map((t) => t.code)]) expect(codes).not.toContain(code);
  });

  it('has SP3 leaving Hà Nội at 22:00 and reaching Lào Cai at 05:50', () => {
    const sp3 = trains.find((t) => t.code === 'SP3')!;
    expect(sp3.stops[0]).toMatchObject({ stationCode: 'HNO', dayOffset: 0, depMin: hm(22, 0) });
    expect(sp3.stops.at(-1)).toMatchObject({ stationCode: 'LCA', dayOffset: 1, arrMin: hm(5, 50) });
  });
});
