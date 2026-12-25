import type { NetworkLineDto, RunSummaryDto, StopEstimateDto } from '@vr/core';
import { describe, expect, it } from 'vitest';
import { createI18n } from '../../src/lib/i18n';
import type { PlacedTrain } from '../../src/lib/map/positions';
import {
  keepRows,
  legSpeed,
  minutesText,
  runStatusText,
  searchStations,
  searchTrains,
  stationRows,
  trainRows,
  whereNow,
} from '../../src/lib/map/train-list';

const T0 = '2026-12-23T01:00:00.000Z';
const at = new Date(T0);
const iso = (min: number) => new Date(Date.parse(T0) + min * 60_000).toISOString();
const vi = createI18n('vi').t;
const en = createI18n('en').t;
const NAMES: Record<string, string> = { HNO: 'Hà Nội', HUE: 'Huế', DNA: 'Đà Nẵng', LCO: 'Lăng Cô', SGO: 'Sài Gòn', HPG: 'Hải Phòng' };
const nameOf = (code: string) => NAMES[code] ?? code;

const stop = (p: Partial<StopEstimateDto> = {}) =>
  ({ stationCode: 'DNA', km: 791, expectedArriveAt: iso(12), expectedAt: iso(20), ...p }) as StopEstimateDto;
const run = (p: Partial<RunSummaryDto> = {}): RunSummaryDto =>
  ({
    trainCode: 'SE1',
    serviceDate: '2026-12-23',
    lineId: 'BN',
    originCode: 'HNO',
    terminusCode: 'SGO',
    phase: 'running',
    status: 'on_time',
    basis: 'reported',
    delayMin: 0,
    km: 781,
    motion: { toKm: 791, toAt: iso(12) },
    prev: { code: 'LCO', km: 755 },
    next: { code: 'DNA', km: 791 },
    atStationCode: null,
    nextStop: stop(),
    ...p,
  }) as RunSummaryDto;
const placed = (p: Partial<RunSummaryDto> = {}): PlacedTrain => {
  const r = run(p);
  return { key: `${r.trainCode}@${r.serviceDate}`, run: r, lat: 0, lng: 0, km: r.km };
};
const rowsOf = (runs: Partial<RunSummaryDto>[], when = at) => trainRows(runs.map(placed), when, vi, nameOf);

describe('whereNow', () => {
  it('counts to the arrival, not to the departure', () => {
    expect(whereNow(run(), at)).toEqual({ kind: 'ahead', code: 'DNA', minutes: 12, time: '08:12' });
    expect(whereNow(run(), new Date(iso(0.5)))).toMatchObject({ minutes: 12 });
    expect(whereNow(run(), new Date(iso(11.9)))).toMatchObject({ minutes: 1 });
  });
  it('takes the one time an old server has', () => {
    const { expectedArriveAt: _, ...old } = stop();
    expect(whereNow(run({ nextStop: old as StopEstimateDto }), at)).toMatchObject({ minutes: 20, time: '08:20' });
  });
  it('stands at a station, also between two answers of the server', () => {
    expect(whereNow(run({ atStationCode: 'HUE' }), at)).toEqual({ kind: 'at', code: 'HUE' });
    expect(whereNow(run(), new Date(iso(12)))).toEqual({ kind: 'at', code: 'DNA' });
  });
  it('infers a stop only until the train should leave, or a minute after a stop without one', () => {
    expect(whereNow(run(), new Date(iso(19.9)))).toEqual({ kind: 'at', code: 'DNA' });
    expect(whereNow(run(), new Date(iso(20)))).toEqual({ kind: 'due', code: 'DNA' });
    const end = run({ nextStop: stop({ expectedAt: iso(12) }) });
    expect(whereNow(end, new Date(iso(12.9)))).toEqual({ kind: 'at', code: 'DNA' });
    expect(whereNow(end, new Date(iso(13)))).toEqual({ kind: 'due', code: 'DNA' });
    // What the server says itself has no limit.
    expect(whereNow(run({ atStationCode: 'DNA' }), new Date(iso(500)))).toEqual({ kind: 'at', code: 'DNA' });
  });
  it('knows no time for a train stopped without an estimate', () => {
    const r = run({ status: 'stopped', phase: 'stopped', motion: null, nextStop: stop({ expectedArriveAt: null, expectedAt: null }) });
    expect(whereNow(r, at)).toEqual({ kind: 'ahead', code: 'DNA', minutes: null, time: null });
    expect(whereNow(run({ nextStop: null, motion: null }), at)).toBeNull();
  });
});

describe('texts', () => {
  it('says how long in hours from one hour on', () => {
    expect(minutesText(vi, 12)).toBe('12 phút');
    expect(minutesText(vi, 65)).toBe('1 giờ 5 phút');
    expect(minutesText(en, 1)).toBe('1 minute');
  });
  it('says the status in words, with the delay of a stopped train', () => {
    expect(runStatusText(vi, run())).toBe('Đúng giờ');
    // Nobody has reported on it.
    expect(runStatusText(vi, run({ basis: 'timetable' }))).toBe('Theo lịch');
    expect(runStatusText(vi, run({ status: 'delayed', delayMin: 25 }))).toBe('Chậm 25 phút');
    expect(runStatusText(vi, run({ status: 'stopped', delayMin: 2 }))).toBe('Đang dừng');
    expect(runStatusText(vi, run({ status: 'stopped', delayMin: 40 }))).toBe('Đang dừng, chậm 40 phút');
    // How late it will be by then is not known: it may run again before.
    expect(runStatusText(vi, run({ status: 'stopped', delayMin: 640 }), true)).toBe('Đang dừng');
    expect(runStatusText(vi, run({ status: 'delayed', delayMin: 25 }), true)).toBe('Chậm 25 phút');
  });
});

describe('trainRows', () => {
  it('does not call a train on time that nobody has reported on', () => {
    expect(rowsOf([{ basis: 'timetable' }])[0]).toMatchObject({ status: 'Theo lịch', tone: 'muted' });
  });
  it('has the route, the status and the next station', () => {
    expect(rowsOf([{}])[0]).toMatchObject({
      key: 'SE1@2026-12-23',
      code: 'SE1',
      route: 'Hà Nội → Sài Gòn',
      status: 'Đúng giờ',
      tone: 'ok',
      where: 'Ga Đà Nẵng · còn 12 phút',
    });
  });
  it('says where a train stands or was stopped', () => {
    expect(rowsOf([{ atStationCode: 'HUE' }])[0]!.where).toBe('Đang dừng ở ga Huế');
    expect(rowsOf([{}], new Date(iso(60)))[0]!.where).toBe('Dự kiến đã đến ga Đà Nẵng');
    expect(rowsOf([{ status: 'stopped', motion: null }])[0]).toMatchObject({ where: 'Giữa Lăng Cô và Đà Nẵng', tone: 'danger' });
    expect(rowsOf([{ nextStop: stop({ expectedArriveAt: null, expectedAt: null }) }])[0]!.where).toBe('Ga Đà Nẵng · chưa xác định giờ đến');
  });
  it('sorts by the number in the code, and dates two runs of one train', () => {
    const rows = rowsOf([
      { trainCode: 'SE10' }, { trainCode: 'HP1' }, { trainCode: 'SE2' }, { trainCode: 'SE1', serviceDate: '2026-12-23' }, { trainCode: 'HĐ2' },
      { trainCode: 'SE1', serviceDate: '2026-12-22' }, { trainCode: 'HD1' },
    ]);
    expect(rows.map((r) => r.code)).toEqual(['HD1', 'HĐ2', 'HP1', 'SE1', 'SE1', 'SE2', 'SE10']);
    expect(rows[3]!.route).toBe('Hà Nội → Sài Gòn · Chuyến ngày 22/12');
    expect(rows[5]!.route).toBe('Hà Nội → Sài Gòn');
  });
  it('sorts by the scheduled departure, then by code; a run without one comes last', () => {
    const trains = [
      { trainCode: 'SE10', departAt: iso(-60) }, { trainCode: 'SE9' }, { trainCode: 'SE4', departAt: iso(-60) },
      { trainCode: 'SE1', departAt: iso(-30) }, { trainCode: 'SE1', serviceDate: '2026-12-22', departAt: iso(-1470) },
    ].map(placed);
    expect(trainRows(trains, at, vi, nameOf, { sort: 'time' }).map((r) => r.key)).toEqual([
      'SE1@2026-12-22', 'SE4@2026-12-23', 'SE10@2026-12-23', 'SE1@2026-12-23', 'SE9@2026-12-23',
    ]);
    expect(trainRows(trains, at, vi, nameOf, { sort: 'code' }).map((r) => r.code)).toEqual(['SE1', 'SE1', 'SE4', 'SE9', 'SE10']);
  });
});

describe('keepRows', () => {
  it('keeps every row whose text is the same, and the list when all are', () => {
    const two = [{}, { trainCode: 'SE2', nextStop: stop({ expectedArriveAt: iso(12.6) }) }];
    const a = rowsOf(two);
    expect(keepRows(a, rowsOf(two, new Date(iso(0.4))))).toBe(a);
    const b = keepRows(a, rowsOf(two, new Date(iso(0.8))));
    expect(b).not.toBe(a);
    expect(b[0]).toBe(a[0]);
    expect(b[1]!.where).toContain('12 phút');
    expect(keepRows(a, a.slice(0, 1))).toHaveLength(1);
  });
});

describe('searchTrains', () => {
  const rows = rowsOf([{ trainCode: 'HĐ1' }, { trainCode: 'HD1' }, { trainCode: 'SE1' }, { trainCode: 'HP1', originCode: 'HNO', terminusCode: 'HPG', nextStop: null }]);
  const codes = (q: string) => searchTrains(rows, q).map((r) => r.code);
  it('finds codes however they are typed', () => {
    expect(codes('hd1')).toEqual(['HD1', 'HĐ1']);
    expect(codes('HĐ-1 ')).toEqual(['HD1', 'HĐ1']);
    expect(codes('se 1')).toEqual(['SE1']);
  });
  it('finds stations without accents: the ends and the next one', () => {
    expect(codes('hai phong')).toEqual(['HP1']);
    expect(codes('da nang')).toEqual(['HD1', 'HĐ1', 'SE1']);
  });
  it('takes "ga" before a name as the rows write it', () => {
    expect(codes('Ga Hải Phòng')).toEqual(['HP1']);
    expect(codes('ga  da nang')).toEqual(['HD1', 'HĐ1', 'SE1']);
  });
  it('does not search in the words around the names', () => expect(codes('phut')).toEqual([]));
  it('is every train without a query, and the same list', () => expect(searchTrains(rows, '  ')).toBe(rows));
});

describe('trainRows by departure', () => {
  const runs = [
    placed({ trainCode: 'SE1', serviceDate: '2026-12-23', departAt: '2026-12-23T13:50:00Z' }),
    placed({ trainCode: 'SE1', serviceDate: '2026-12-22', departAt: '2026-12-22T13:50:00Z' }),
    placed({ trainCode: 'SE3', serviceDate: '2026-12-23', departAt: undefined }),
  ];
  const texts = (sort: 'code' | 'time') => trainRows(runs, at, vi, nameOf, { sort }).map((r) => [r.route, r.departs]);
  it('says when each train left, with the date of an older run', () => {
    expect(texts('time')).toEqual([
      ['Hà Nội → Sài Gòn', 'Khởi hành 20:50, 22/12'],
      ['Hà Nội → Sài Gòn', 'Khởi hành 20:50'],
      ['Hà Nội → Sài Gòn', ''],
    ]);
  });
  it('says nothing of it while sorted by code', () => {
    expect(texts('code').map(([, departs]) => departs)).toEqual(['', '', '']);
    expect(texts('code').filter(([route]) => route!.includes('22/12'))).toHaveLength(1);
  });
});

describe('legSpeed', () => {
  it('is what is left of the leg over the time left, in whole km/h', () => {
    expect(legSpeed(run(), at)).toBe(50);
    expect(legSpeed(run({ km: 801 }), at)).toBe(50);
  });
  it('is not known for a train that stands, is stopped or has arrived', () => {
    expect(legSpeed(run({ motion: null }), at)).toBeNull();
    expect(legSpeed(run({ atStationCode: 'DNA', km: 791 }), at)).toBeNull();
    expect(legSpeed(run({ km: 791 }), at)).toBeNull();
    expect(legSpeed(run(), new Date(iso(12)))).toBeNull();
  });
});

describe('stationRows', () => {
  const s = (code: string, km: number) => ({ code, km, nameVi: nameOf(code), nameEn: code, province: `Tỉnh ${code}`, aliases: code === 'SGO' ? ['TP.HCM'] : [] });
  const lines = [
    { id: 'BN', shortVi: 'Bắc–Nam', shortEn: 'North–South', stations: [s('HNO', 0), s('HUE', 688), s('SGO', 1726)] },
    { id: 'HP', shortVi: 'Hải Phòng', shortEn: 'Hai Phong', stations: [s('HNO', 0), s('HPG', 102)] },
  ] as unknown as NetworkLineDto[];
  it('has each station once with the lines it is on, in the order of the lines', () => {
    expect(stationRows(lines, null, 'vi').map((r) => [r.code, r.detail])).toEqual([
      ['HNO', 'Tỉnh HNO · Bắc–Nam, Hải Phòng'],
      ['HUE', 'Tỉnh HUE · Bắc–Nam'],
      ['SGO', 'Tỉnh SGO · Bắc–Nam'],
      ['HPG', 'Tỉnh HPG · Hải Phòng'],
    ]);
    expect(stationRows(lines, 'HP', 'vi').map((r) => [r.code, r.detail])).toEqual([['HNO', 'Tỉnh HNO'], ['HPG', 'Tỉnh HPG']]);
  });
  it('is searched by name without accents, by code and by other names', () => {
    const rows = stationRows(lines, null, 'vi');
    const codes = (q: string) => searchStations(rows, q).map((r) => r.code);
    expect(codes('sai gon')).toEqual(['SGO']);
    expect(codes('hcm')).toEqual(['SGO']);
    expect(codes('hue')).toEqual(['HUE']);
    expect(codes('xyz')).toEqual([]);
  });
  it('takes "ga" before a name, also before one that begins with it', () => {
    const rows = stationRows(lines, null, 'vi');
    expect(searchStations(rows, 'ga huế').map((r) => r.code)).toEqual(['HUE']);
    const own = [{ ...rows[0]!, code: 'GAL', search: 'ga lang' }, { ...rows[0]!, code: 'GAN', search: 'gang' }];
    expect(searchStations(own, 'Ga Lăng').map((r) => r.code)).toEqual(['GAL']);
    expect(searchStations(own, 'gang').map((r) => r.code)).toEqual(['GAN']);
  });
});
