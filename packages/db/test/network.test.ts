import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MAIN_LINE_ID } from '@vr/core';
import { migrate as drizzleMigrate } from 'drizzle-orm/pglite/migrator';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createDb,
  getTrain,
  lineStations,
  linePoints,
  listLinePoints,
  listNetworkLines,
  listTrains,
  loadTrainsServing,
  migrate,
  railLines,
  seedDataset,
  trains,
  validateNetwork,
  type Db,
} from '../src/index';
import { mainTrains, network, station, stations, train } from './network-fixtures';

const MAIN_NAMES = { id: 'BN', nameVi: 'Hà Nội – Sài Gòn', nameEn: 'Ha Noi – Sai Gon', shortVi: 'Bắc–Nam', shortEn: 'North–South' };
const codes = (list: { code: string }[]) => list.map((x) => x.code);
const placesOf = (line: { stations: { code: string; km: number }[] }) => line.stations.map((s) => [s.code, s.km]);

let db: Db;

describe('rail lines in the database', () => {
  beforeEach(async () => {
    db = await createDb('pglite:memory');
    await migrate(db);
  }, 30_000);

  it('seeds every line, train and track, and gives the lines in order', async () => {
    await seedDataset(db, { stations, trains: mainTrains, network });

    const lines = await listNetworkLines(db);
    expect(lines.map((l) => l.id)).toEqual(['HP', 'BN']);
    const [hp, bn] = lines as [(typeof lines)[0], (typeof lines)[0]];
    expect(hp).toEqual({
      ...network.lines[0],
      stations: [
        { ...station('AAA', 21), aliases: [], km: 0 },
        { ...station('EEE', 20.5), aliases: [], km: 100 },
      ],
      track: network.tracks.HP,
    });
    expect(bn).toMatchObject({ kmMarkers: true, timetableDate: '2026-12-23', track: network.tracks.BN });
    expect(placesOf(bn)).toEqual([['AAA', 0], ['BBB', 300], ['CCC', 800], ['DDD', 1700]]);
    expect(await listLinePoints(db)).toEqual(network.tracks.BN);
  });

  it('gives each train its line, and the trains of one source on request', async () => {
    await seedDataset(db, { stations, trains: mainTrains, network });

    expect(codes(await listTrains(db)).sort()).toEqual(['HP1', 'HĐ1', 'SE1', 'SE2']);
    expect(codes(await listTrains(db, { source: 'thongnhat' }))).toEqual(['SE1', 'SE2']);
    expect(codes(await listTrains(db, { source: 'network' })).sort()).toEqual(['HP1', 'HĐ1']);
    expect((await getTrain(db, 'HP1'))?.lineId).toBe('HP');
    expect((await loadTrainsServing(db, 'AAA', 'EEE')).map((t) => [t.code, t.lineId])).toEqual([['HP1', 'HP']]);
    expect((await db.select().from(trains)).map((t) => t.type).sort()).toEqual(['HP', 'HĐ', 'SE', 'SE']);
  });

  it('is idempotent, and leaves only what the dataset has', async () => {
    await seedDataset(db, { stations, trains: mainTrains, network });
    const before = [await listNetworkLines(db), await listTrains(db)];
    await seedDataset(db, { stations, trains: mainTrains, network });
    expect([await listNetworkLines(db), await listTrains(db)]).toEqual(before);

    const [, bn] = network.lines;
    const smaller = { trains: [], lines: [{ ...bn!, stations: bn!.stations.filter((s) => s.code !== 'CCC') }], tracks: { BN: network.tracks.BN! } };
    await seedDataset(db, { stations: stations.filter((s) => !['CCC', 'EEE'].includes(s.code)), trains: mainTrains, network: smaller });
    expect((await listNetworkLines(db)).map((l) => [l.id, codes(l.stations)])).toEqual([['BN', ['AAA', 'BBB', 'DDD']]]);
    expect(codes(await listTrains(db))).toEqual(['SE1', 'SE2']);
    expect(await db.select().from(linePoints)).toHaveLength(3);
  });

  it('without a network seeds the main line alone, its stations from the trains', async () => {
    await seedDataset(db, { stations, trains: mainTrains, network });
    await seedDataset(db, { stations, trains: mainTrains });

    const lines = await listNetworkLines(db);
    expect(lines).toMatchObject([{ ...MAIN_NAMES, kmMarkers: true, timetableDate: null }]);
    expect(placesOf(lines[0]!)).toEqual([['AAA', 0], ['BBB', 300], ['DDD', 1700]]);
    expect(codes(await listTrains(db))).toEqual(['SE1', 'SE2']);
    expect(await db.select().from(lineStations)).toHaveLength(3);
  });

  it('takes the main line from the trains that run all of it, and places the others on it', async () => {
    const partial = [train('SE22', 'BN', [['DDD', 0], ['CCC', 900], ['BBB', 1400]]), train('SE21', 'BN', [['BBB', 0], ['DDD', 1400]])];
    await seedDataset(db, { stations, trains: [...partial, ...mainTrains] });
    const expected = [['AAA', 0], ['BBB', 300], ['CCC', 800], ['DDD', 1700]];
    expect(placesOf((await listNetworkLines(db))[0]!)).toEqual(expected);
    await db.delete(lineStations);
    expect(placesOf((await listNetworkLines(db))[0]!)).toEqual(expected);
  });

  it('draws a line without a track straight between its stations', async () => {
    await seedDataset(db, { stations, trains: mainTrains, network: { ...network, tracks: { BN: network.tracks.BN! } } });
    expect((await listNetworkLines(db))[0]!.track).toEqual([{ lat: 21, lng: 107, km: 0 }, { lat: 20.5, lng: 107, km: 100 }]);
  });

  it('works out the main line from the North–South trains when it has no stations', async () => {
    await seedDataset(db, { stations, trains: mainTrains, network });
    await db.delete(lineStations);
    const bn = (await listNetworkLines(db)).find((l) => l.id === MAIN_LINE_ID)!;
    expect(placesOf(bn)).toEqual([['AAA', 0], ['BBB', 300], ['DDD', 1700]]);
  });
});

describe('migration 0006', () => {
  /** The migrations as they were before this one. */
  function olderMigrations(): string {
    const dir = mkdtempSync(join(tmpdir(), 'vr-drizzle-'));
    cpSync(join(import.meta.dirname, '../drizzle'), dir, { recursive: true });
    const file = join(dir, 'meta/_journal.json');
    const journal = JSON.parse(readFileSync(file, 'utf8')) as { entries: { idx: number }[] };
    writeFileSync(file, JSON.stringify({ ...journal, entries: journal.entries.filter((e) => e.idx < 6) }));
    return dir;
  }

  it('puts the trains and the track of an existing database on the main line', async () => {
    db = await createDb('pglite:memory');
    await drizzleMigrate(db, { migrationsFolder: olderMigrations() });
    await db.$client.exec(`
      insert into stations (code, name_vi, name_en, name_search, province, lat, lng) values
        ('AAA', 'A', 'A', 'a', 'P', 21, 107), ('BBB', 'B', 'B', 'b', 'P', 11, 107);
      insert into trains (code, name_vi, name_en, type) values ('SE1', 'SE1', 'SE1', 'SE');
      insert into train_stops (train_code, seq, station_code, day_offset, arr_min, dep_min, km) values
        ('SE1', 1, 'AAA', 0, null, 600, 0), ('SE1', 2, 'BBB', 0, 700, null, 1700);
      insert into line_points (seq, lat, lng, km) values (0, 21, 107, 0), (1, 11, 107, 1700);
    `);

    await migrate(db);

    expect(await db.select().from(railLines)).toMatchObject([{ ...MAIN_NAMES, kmMarkers: true, timetableDate: null }]);
    expect(await listTrains(db, { source: 'thongnhat' })).toMatchObject([{ code: 'SE1', lineId: 'BN' }]);
    const lines = await listNetworkLines(db);
    expect(lines).toHaveLength(1);
    expect(placesOf(lines[0]!)).toEqual([['AAA', 0], ['BBB', 1700]]);
    expect(lines[0]!.track).toHaveLength(2);
  }, 30_000);
});

describe('validateNetwork', () => {
  const allTrains = [...mainTrains, ...network.trains];
  const tracksOf = (tracks: Record<string, unknown>) => ({
    lines: Object.fromEntries(Object.entries(tracks).map(([id, points]) => [id, { points }])),
  });
  const check = (over: { trains?: unknown; lines?: unknown[]; tracks?: Record<string, unknown> } = {}) => {
    const r = validateNetwork(
      stations,
      over.trains ?? allTrains,
      { lines: over.lines ?? network.lines },
      tracksOf(over.tracks ?? network.tracks),
    );
    return r.ok ? [] : r.errors;
  };
  /** The lines with the stations of the main line replaced. */
  const mainStations = (list: { code: string; km: number }[]) => [network.lines[0], { ...network.lines[1], stations: list }];

  it('accepts a valid network and returns it', () => {
    const r = validateNetwork(stations, allTrains, { lines: network.lines }, tracksOf(network.tracks));
    expect(r).toMatchObject({ ok: true, data: { lines: network.lines, tracks: network.tracks } });
    expect(r.ok && codes(r.data.trains)).toEqual(['SE1', 'SE2', 'HĐ1', 'HP1']);
  });

  it('reports what validateDataset finds', () => {
    expect(check({ trains: [...allTrains, train('SE1', 'BN', [['AAA', 0], ['BBB', 300]])] })).toEqual(['duplicate train code SE1']);
  });

  it('rejects unknown, repeated and missing lines', () => {
    expect(check({ trains: [...allTrains, train('X1', 'XX', [['AAA', 0], ['BBB', 300]])] })).toEqual(['X1: unknown line XX']);
    expect(check({ lines: [...network.lines, network.lines[0]] })).toEqual(['duplicate line id HP']);
    expect(check({ trains: [network.trains[1]], lines: [network.lines[0]], tracks: { HP: network.tracks.HP } })).toEqual([
      'lines: the main line BN is missing',
    ]);
    expect(check({ lines: [network.lines[0], { ...network.lines[1], nameEn: '' }] })[0]).toMatch(/^line\[1\] nameEn: /);
  });

  it('rejects a line with unknown stations or km that do not increase', () => {
    const list = network.lines[1]!.stations;
    expect(check({ lines: mainStations([...list, { code: 'ZZZ', km: 1701 }]), tracks: { ...network.tracks, BN: [{ lat: 21, lng: 107, km: 0 }, { lat: 11, lng: 107, km: 1701 }] } })).toEqual([
      'line BN: unknown station ZZZ',
    ]);
    expect(check({ lines: mainStations(list.map((s) => (s.code === 'CCC' ? { ...s, km: 300 } : s))) })).toEqual([
      'line BN station CCC: km must be strictly increasing',
    ]);
  });

  it('rejects a train that leaves its line or turns round on it', () => {
    expect(check({ trains: [...mainTrains, train('HP1', 'HP', [['AAA', 0], ['BBB', 100]])] })).toEqual(['HP1: station BBB is not on line HP']);
    expect(check({ trains: [...allTrains, train('SE9', 'BN', [['BBB', 0], ['DDD', 1400], ['CCC', 2300]])] })).toEqual([
      'SE9: km on line BN must only rise or only fall',
    ]);
  });

  it('rejects tracks that are missing, malformed, too short or of no line', () => {
    const { BN, HP } = network.tracks;
    expect(check({ tracks: { BN } })).toEqual(['line HP: no track']);
    expect(check({ tracks: { BN, HP, XX: HP } })).toEqual(['track of unknown line XX']);
    expect(check({ tracks: { BN, HP: [HP![1], HP![0]] } })[0]).toBe('line HP track point[1]: km must be strictly increasing');
    expect(check({ tracks: { HP, BN: BN!.slice(0, 2) } })).toEqual(['line BN: the track goes from km 0 to 900, the line from km 0 to 1700']);
  });
});
