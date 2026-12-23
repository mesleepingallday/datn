import type { Train } from '@vr/core';
import type { NetworkSeed } from '../src/seed';

export const station = (code: string, lat: number) => ({
  code,
  nameVi: `Ga ${code}`,
  nameEn: `${code} Station`,
  province: 'P',
  lat,
  lng: 107,
  facilities: [] as string[],
});

/** Calls an hour apart; `km` is from the train's own origin. */
export const train = (code: string, lineId: string, calls: [station: string, km: number][]): Train & { type: string } => ({
  code,
  nameVi: code,
  nameEn: code,
  type: code.replace(/\d+$/, ''),
  lineId,
  operatingDays: 127,
  stops: calls.map(([stationCode, km], i) => ({
    stationCode,
    seq: i + 1,
    dayOffset: 0,
    arrMin: i === 0 ? null : 600 + i * 60,
    depMin: i === calls.length - 1 ? null : 605 + i * 60,
    km,
  })),
});

/** AAA to DDD on the main line, north to south; EEE is on a branch from AAA. */
export const stations = [station('AAA', 21), station('BBB', 19), station('CCC', 16), station('DDD', 11), station('EEE', 20.5)];

export const mainTrains = [
  train('SE1', 'BN', [['AAA', 0], ['BBB', 300], ['DDD', 1700]]),
  train('SE2', 'BN', [['DDD', 0], ['BBB', 1400], ['AAA', 1700]]),
];

const names = (id: string) => ({ nameVi: `Tuyến ${id}`, nameEn: `Line ${id}`, shortVi: id, shortEn: id });

/** The branch is before the main line, so that the order is seen to be the given one. */
export const network: NetworkSeed = {
  trains: [
    // Starts in the middle of the main line.
    train('HĐ1', 'BN', [['CCC', 0], ['DDD', 900]]),
    train('HP1', 'HP', [['AAA', 0], ['EEE', 100]]),
  ],
  lines: [
    { id: 'HP', ...names('HP'), kmMarkers: false, timetableDate: null, stations: [{ code: 'AAA', km: 0 }, { code: 'EEE', km: 100 }] },
    {
      id: 'BN',
      ...names('BN'),
      kmMarkers: true,
      timetableDate: '2026-12-23',
      stations: [{ code: 'AAA', km: 0 }, { code: 'BBB', km: 300 }, { code: 'CCC', km: 800 }, { code: 'DDD', km: 1700 }],
    },
  ],
  tracks: {
    BN: [{ lat: 21, lng: 107, km: 0 }, { lat: 15, lng: 107.5, km: 900 }, { lat: 11, lng: 107, km: 1700 }],
    HP: [{ lat: 21, lng: 107, km: 0 }, { lat: 20.5, lng: 107, km: 100 }],
  },
};
