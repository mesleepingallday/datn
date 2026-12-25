import type { LinePoint, Train } from '@vr/core';
import {
  createDb,
  insertIncident,
  insertIncidentUpdates,
  insertRunEvents,
  migrate,
  seedDataset,
  type Db,
  type IncidentUpdateInput,
  type RunEventInput,
  type StationInput,
} from '@vr/db';

const hm = (h: number, m: number): number => h * 60 + m;

/** VN wall-clock `YYYY-MM-DD HH:mm` as an instant. */
export const vn = (local: string): Date => new Date(`${local.replace(' ', 'T')}:00+07:00`);

const st = (code: string, nameVi: string, nameEn: string, lat: number, lng: number): StationInput => ({
  code,
  nameVi,
  nameEn,
  province: nameVi,
  lat,
  lng,
  facilities: [],
});

export const stations: StationInput[] = [
  st('HNO', 'Hà Nội', 'Ha Noi', 21.02417, 105.84083),
  st('VIN', 'Vinh', 'Vinh', 18.68833, 105.66444),
  st('HUE', 'Huế', 'Hue', 16.4565, 107.578),
  st('DNA', 'Đà Nẵng', 'Da Nang', 16.0716, 108.2092),
  st('NTR', 'Nha Trang', 'Nha Trang', 12.24833, 109.18417),
  st('SGO', 'Sài Gòn', 'Sai Gon', 10.78121, 106.6772),
];

const stops = (rows: [string, number, number | null, number | null, number][]) =>
  rows.map(([stationCode, dayOffset, arrMin, depMin, km], i) => ({ stationCode, seq: i + 1, dayOffset, arrMin, depMin, km }));

/** Southbound daily: HNO 19:00 · VIN 01:00 · HUE 08:00 · DNA 10:00 · NTR 20:00 · SGO +2 05:00. */
export const SE3: Train = {
  code: 'SE3',
  nameVi: 'SE3',
  nameEn: 'SE3',
  lineId: 'BN',
  operatingDays: 127,
  stops: stops([
    ['HNO', 0, null, hm(19, 0), 0],
    ['VIN', 1, null, hm(1, 0), 319],
    ['HUE', 1, null, hm(8, 0), 688],
    ['DNA', 1, null, hm(10, 0), 791],
    ['NTR', 1, null, hm(20, 0), 1315],
    ['SGO', 2, hm(5, 0), null, 1726],
  ]),
};

/** Northbound daily (km from Sài Gòn): SGO 19:00 · NTR 03:00 · DNA 09:30 · HUE 11:30 · VIN 18:30 · HNO +2 00:30. */
export const SE4: Train = {
  code: 'SE4',
  nameVi: 'SE4',
  nameEn: 'SE4',
  lineId: 'BN',
  operatingDays: 127,
  stops: stops([
    ['SGO', 0, null, hm(19, 0), 0],
    ['NTR', 1, null, hm(3, 0), 411],
    ['DNA', 1, null, hm(9, 30), 935],
    ['HUE', 1, null, hm(11, 30), 1038],
    ['VIN', 1, null, hm(18, 30), 1407],
    ['HNO', 2, hm(0, 30), null, 1726],
  ]),
};

/** Southbound daily, 38.5 h: two runs are on the line every afternoon. */
export const SE9: Train = {
  code: 'SE9',
  nameVi: 'SE9',
  nameEn: 'SE9',
  lineId: 'BN',
  operatingDays: 127,
  stops: stops([
    ['HNO', 0, null, hm(13, 0), 0],
    ['VIN', 0, null, hm(19, 0), 319],
    ['HUE', 1, null, hm(2, 0), 688],
    ['DNA', 1, null, hm(4, 0), 791],
    ['NTR', 1, null, hm(14, 0), 1315],
    ['SGO', 2, hm(3, 30), null, 1726],
  ]),
};

/** Runs Mondays only (11 Dec 2026 is a Friday). */
export const SE7: Train = { ...SE3, code: 'SE7', operatingDays: 0b0000001 };

export const trains: Train[] = [SE3, SE4, SE7, SE9];

export async function liveDb(track?: LinePoint[]): Promise<Db> {
  const db = await createDb('pglite:memory');
  await migrate(db);
  await seedDataset(db, track ? { stations, trains, track } : { stations, trains });
  return db;
}

export const DATE = '2026-12-10';
export const SCENARIO = 'hai-van-test';

const upd = (id: string, at: string, stage: IncidentUpdateInput['stage'], clear?: string): IncidentUpdateInput => ({
  id,
  incidentId: 'inc-1',
  at: vn(at),
  stage,
  messageVi: `vi ${id}`,
  messageEn: `en ${id}`,
  expectedClearAt: clear ? vn(clear) : null,
});

const ev = (id: string, at: string, over: Partial<RunEventInput>): RunEventInput => ({
  id,
  trainCode: 'SE3',
  serviceDate: DATE,
  at: vn(at),
  kind: 'delay',
  scenarioId: SCENARIO,
  ...over,
});

/**
 * The scripted feed on 11 Dec: SE3 of the 10th +10 at 08:00, stopped at 09:00
 * by a fallen tree (announced 09:00), handling with a 10:30 estimate at 09:10,
 * revised to 10:50 at 09:30, reopened 10:05, SE3 moving again 10:10.
 */
export async function insertScript(db: Db): Promise<void> {
  await insertIncident(db, {
    id: 'inc-1',
    kind: 'fallen_tree',
    km: 765.2,
    titleVi: 'Cây đổ',
    titleEn: 'Fallen tree',
    placeVi: 'đèo Hải Vân',
    placeEn: 'Hai Van pass',
    announcedAt: vn('2026-12-11 09:00'),
    scenarioId: SCENARIO,
  });
  await insertIncidentUpdates(db, [
    upd('1', '2026-12-11 09:00', 'announced'),
    upd('2', '2026-12-11 09:10', 'handling', '2026-12-11 10:30'),
    upd('3', '2026-12-11 09:30', 'handling', '2026-12-11 10:50'),
    upd('4', '2026-12-11 10:05', 'reopened'),
  ]);
  await insertRunEvents(db, [
    ev('1', '2026-12-11 08:00', { kind: 'delay', delayMin: 10 }),
    ev('2', '2026-12-11 09:00', { kind: 'stop', incidentId: 'inc-1' }),
    ev('3', '2026-12-11 10:10', { kind: 'resume' }),
  ]);
}
