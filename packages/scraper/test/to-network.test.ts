import { describe, expect, it } from 'vitest';
import type { RawNetworkDay, RawNetworkTrain, RawTrainList } from '../src/network-api';
import { convertNetwork } from '../src/to-network';

/** Thursday 2026-12-24 to Wednesday 2026-12-30. */
const WEEK = Array.from({ length: 7 }, (_, i) => `2026-12-${24 + i}`);
const MAIN = [
  { code: 'HNO', km: 0 },
  { code: 'HUE', km: 688 },
  { code: 'DNA', km: 791 },
  { code: 'DTR', km: 1096 },
  { code: 'NTR', km: 1315 },
  { code: 'MMA', km: 1551 },
  { code: 'SGO', km: 1726 },
];

/** `[code, km, departure, arrival = departure, day = 0]` */
type S = [string, number, string, string?, number?];
/** `tuyen`: the lines it is listed under. */
type T = { code: string; tuyen: number | number[]; chieu: 0 | 1; stops: S[] };

const dateOf = (date: string, day: number) => `2026-12-${Number(date.slice(8)) + day}T00:00:00`;

function rawTrain(date: string, t: T): RawNetworkTrain {
  return {
    paTau: 1,
    macTau: t.code,
    gas: t.stops.map(([maGa, km]) => ({ maGa, tenGa: `Ga ${maGa}`, km })),
    gioTaus: t.stops.map(([maGa, km, di, den = di, day = 0]) => ({
      tenGa: `Ga ${maGa}`,
      km,
      ngayDi: dateOf(date, day),
      gioDi: `${di}:00`,
      gioDen: `${den}:00`,
    })),
  };
}
const day = (date: string, trains: T[]): RawNetworkDay => ({
  date,
  // Already the 23rd in Vietnam.
  capturedAt: '2026-12-22T18:00:00.000Z',
  lists: trains.flatMap((t, i) =>
    [t.tuyen].flat().map(
      (maTuyen): RawTrainList => ({ option: 2, maTuyen, chieu: t.chieu, macTaus: [{ paTau: i + 1, macTau: t.code }] }),
    ),
  ),
  trains: trains.map((t, i) => ({ ...rawTrain(date, t), paTau: i + 1 })),
});
const week = (trains: T[], on: (date: string, t: T) => boolean = () => true) =>
  WEEK.map((date) => day(date, trains.filter((t) => on(date, t))));
const convert = (trains: T[], on?: (date: string, t: T) => boolean) => convertNetwork(week(trains, on), MAIN);

const HD1: T = { code: 'HÐ1', tuyen: 1, chieu: 1, stops: [['HUE', 0, '07:45'], ['LCO', 67, '09:20', '09:10'], ['DNA', 103, '10:35']] };
const HD2_NORTH: T = { code: 'HÐ2', tuyen: 1, chieu: 0, stops: [['DNA', 0, '07:50'], ['LCO', 36, '09:07', '08:57'], ['HUE', 103, '10:50']] };
const HP2: T = { code: 'HD2', tuyen: 2, chieu: 0, stops: [['HDU', 0, '06:00'], ['GLA', 52, '07:00', '06:58'], ['HNO', 57, '07:20']] };
const BT61: T = { code: 'BT61', tuyen: 8, chieu: 1, stops: [['PTH', 0, '10:00'], ['MMA', 10, '10:15']] };
const SE29: T = { code: 'SE29', tuyen: 9, chieu: 1, stops: [['QNH', 0, '18:00'], ['DTR', 10, '18:40', '18:20'], ['SGO', 640, '06:00', '06:00', 1]] };
const MR1: T = {
  code: 'MR1',
  tuyen: 3,
  chieu: 1,
  stops: [['GLA', 0, '21:20'], ['BGI', 44, '22:14', '22:11'], ['DDA', 157, '02:50', '00:55', 1], ['BTU', 176, '06:05', '04:31', 1]],
};
const twin = (code: string, dep = '19:20', arrHue = '08:00'): T => ({
  code,
  tuyen: 1,
  chieu: 1,
  stops: [['HNO', 0, dep], ['HUE', 688, '08:10', arrHue, 1], ['DNA', 791, '11:00', '11:00', 1]],
});

const kmOf = (r: ReturnType<typeof convertNetwork>, line: string) =>
  Object.fromEntries(r.lines.find((l) => l.id === line)!.stations.map((s) => [s.code, s.km]));

describe('convertNetwork: trains', () => {
  it('maps names, type and stops', () => {
    const { trains } = convert([HD1]);
    expect(trains).toEqual([
      {
        code: 'HĐ1',
        type: 'HĐ',
        lineId: 'BN',
        operatingDays: 127,
        nameVi: 'Tàu HĐ1',
        nameEn: 'Train HĐ1',
        stops: [
          { stationCode: 'HUE', seq: 1, dayOffset: 0, arrMin: null, depMin: 465, km: 0 },
          { stationCode: 'LCO', seq: 2, dayOffset: 0, arrMin: 550, depMin: 560, km: 67 },
          { stationCode: 'DNA', seq: 3, dayOffset: 0, arrMin: 635, depMin: null, km: 103 },
        ],
      },
    ]);
  });

  it('keeps HĐ2 and HD2 apart', () => {
    const { trains } = convert([HD2_NORTH, HP2]);
    expect(trains.map((t) => [t.code, t.type, t.lineId])).toEqual([
      ['HĐ2', 'HĐ', 'BN'],
      ['HD2', 'HD', 'HP'],
    ]);
  });

  it('sets a bit for every weekday a train appears, Monday first', () => {
    // 24 and 25 December 2026 are a Thursday and a Friday.
    const { trains } = convert([HD1, HP2], (date, t) => t === HP2 || date <= '2026-12-25');
    expect(trains.map((t) => t.operatingDays)).toEqual([0b0011000, 127]);
  });

  it('takes the times seen on most days, the latest on a tie, and notes it', () => {
    const late = twin('SE19', '19:50');
    const early = twin('SE19', '19:20');
    const dep = (n: number) => {
      const r = convertNetwork(WEEK.slice(0, 6).map((d, i) => day(d, [i < n ? early : late])), MAIN);
      expect(r.notes.join()).toContain('SE19');
      return r.trains[0]!.stops[0]!.depMin;
    };
    expect(dep(4)).toBe(1160);
    expect(dep(3)).toBe(1190);
    expect(convert([early]).notes).toEqual([]);
  });

  it('leaves out a charter, whose route changes between days, under any code', () => {
    const north: S[] = [['HNO', 0, '14:55'], ['DNA', 791, '09:40', '09:40', 1]];
    const south: S[] = [['DNA', 0, '16:50'], ['MMA', 760, '09:40', '09:40', 1]];
    const run = (code: string, stops: S[]): T => ({ code, tuyen: 1, chieu: 1, stops });
    // SE47 is SE45's southern run on another day; SE49 leaves at another time.
    const extra: Record<string, T[]> = {
      '2026-12-24': [run('SE47', south)],
      '2026-12-26': [run('SE49', [['DNA', 0, '17:00'], south[1]!])],
      '2026-12-27': [run('SE45', north)],
      '2026-12-29': [run('SE45', south)],
    };
    const days = WEEK.map((d) => day(d, [HD1, ...(extra[d] ?? [])]));
    const { trains, notes } = convertNetwork(days, MAIN);
    expect(trains.map((t) => t.code)).toEqual(['HĐ1', 'SE49']);
    expect(notes).toHaveLength(2);
    expect(notes[0]).toMatch(/SE47.*SE45/);
    expect(notes[1]).toMatch(/SE45.*HNO-DNA.*DNA-MMA/);
  });

  it('leaves out SE1–SE10', () => {
    expect(convert([{ ...twin('SE1') }, twin('SE10'), twin('SE11')]).trains.map((t) => t.code)).toEqual(['SE11']);
  });

  it('drops a train sold under a second code, whatever its arrivals on the way', () => {
    const r = convert([twin('JSE17', '19:20', '07:55'), twin('SE17')]);
    expect(r.trains.map((t) => t.code)).toEqual(['SE17']);
    expect(r.dropped).toEqual([{ code: 'JSE17', sameAs: 'SE17' }]);
  });

  it('drops a second code that is a few minutes off at a stop on the way', () => {
    const off = (dep: string): T => {
      const t = twin('JSE17');
      t.stops[1] = ['HUE', 688, dep, '08:00', 1];
      return t;
    };
    expect(convert([off('08:18'), twin('SE17')]).dropped).toEqual([{ code: 'JSE17', sameAs: 'SE17' }]);
    expect(convert([off('08:30'), twin('SE17')]).dropped).toEqual([]);
  });

  it('keeps a second code that runs on a day its twin does not, or at other times', () => {
    const even = (date: string) => Number(date.slice(8)) % 2 === 0;
    const other = convert([twin('SE17'), twin('JSE17')], (date, t) => even(date) === (t.code === 'SE17'));
    expect(other.trains.map((t) => t.code)).toEqual(['SE17', 'JSE17']);
    expect(convert([twin('SE17'), twin('JSE17', '19:25')]).dropped).toEqual([]);
  });

  it('ends a train to China at Đồng Đăng, with its arrival there', () => {
    const { trains, lines } = convert([MR1]);
    expect(trains[0]!.stops.map((s) => s.stationCode)).toEqual(['GLA', 'BGI', 'DDA']);
    expect(trains[0]!.stops[2]).toMatchObject({ dayOffset: 1, arrMin: 55, depMin: null, km: 157 });
    expect(lines.find((l) => l.id === 'DD')!.stations.map((s) => s.code)).not.toContain('BTU');
  });

  it('keeps only the departure of a stop across midnight', () => {
    const t = twin('SE19');
    t.stops[1] = ['HUE', 688, '00:05', '23:58', 1];
    const { trains, notes } = convert([t]);
    expect(trains[0]!.stops[1]).toMatchObject({ dayOffset: 1, arrMin: null, depMin: 5 });
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatch(/SE19.*HUE/);
  });

  it('refuses times whose station does not match the station list', () => {
    const days = week([HD1]);
    days[0]!.trains[0]!.gioTaus[1]!.tenGa = 'Ga khác';
    expect(() => convertNetwork(days, MAIN)).toThrow(/HĐ1.*Ga khác/);
  });
});

describe('convertNetwork: lines', () => {
  it('lists the seven lines in order, dated with the day of capture in Vietnam', () => {
    const { lines } = convert([HD1]);
    expect(lines.map((l) => l.id)).toEqual(['BN', 'LC', 'HP', 'DD', 'TN', 'PT', 'QN']);
    expect(lines.map((l) => l.kmMarkers)).toEqual([true, true, true, true, true, false, false]);
    expect(lines[1]).toMatchObject({ nameVi: 'Hà Nội – Lào Cai', shortEn: 'Lao Cai', timetableDate: '2026-12-23' });
  });

  it('puts the stations of a train on the line, in either direction', () => {
    expect(kmOf(convert([HD1]), 'BN')).toMatchObject({ HUE: 688, LCO: 755, DNA: 791 });
    expect(kmOf(convert([HD2_NORTH]), 'BN')).toMatchObject({ HUE: 688, LCO: 755, DNA: 791 });
  });

  it('uses the listed direction when only one station is known', () => {
    expect(kmOf(convert([HP2]), 'HP')).toEqual({ HNO: 0, GLA: 5, HDU: 57 });
    const up: T = { code: 'HP15', tuyen: 2, chieu: 1, stops: [['HDU', 0, '05:00'], ['HPH', 45, '06:00']] };
    // Listed first, so it has to wait for a train that reaches Hải Dương.
    expect(kmOf(convert([up, HP2]), 'HP')).toMatchObject({ HDU: 57, HPH: 102 });
  });

  it('continues the branches down the main line', () => {
    const r = convert([{ ...BT61, tuyen: [1, 8] }, { ...SE29, tuyen: [1, 9] }]);
    expect(kmOf(r, 'PT')).toEqual({ PTH: 0, MMA: 10, SGO: 185 });
    expect(kmOf(r, 'QN')).toEqual({ QNH: 0, DTR: 10, NTR: 229, MMA: 465, SGO: 640 });
    expect(r.trains.map((t) => [t.code, t.lineId])).toEqual([
      ['BT61', 'PT'],
      ['SE29', 'QN'],
    ]);
  });

  it('keeps a train listed under a branch it does not touch on the main line', () => {
    expect(convert([{ ...HD1, tuyen: [1, 9] }]).trains[0]!.lineId).toBe('BN');
  });

  it('refuses trains that disagree on where a station is', () => {
    const off: T = { ...HD2_NORTH, stops: [['DNA', 0, '07:50'], ['LCO', 39, '09:07'], ['HUE', 103, '10:50']] };
    expect(() => convert([HD1, off])).toThrow(/HĐ2.*LCO/);
  });

  it('refuses a train that turns back on its line', () => {
    const back: T = { ...twin('SE19'), stops: [['HNO', 0, '19:20'], ['DNA', 791, '08:10', '08:00', 1], ['HUE', 790, '11:00', '11:00', 1]] };
    expect(() => convert([back])).toThrow(/SE19/);
  });
});
