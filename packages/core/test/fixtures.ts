import type { NetworkStation, Train } from '../src/index';

const hm = (h: number, m: number): number => h * 60 + m;

/** A VN wall-clock time `YYYY-MM-DD HH:mm` (UTC+7) as an instant. */
export const vn = (local: string): Date => new Date(`${local.replace(' ', 'T')}:00+07:00`);

/** Southbound Hà Nội → Sài Gòn, daily. Reaches Đà Nẵng the next morning. */
export const SE1: Train = {
  code: 'SE1',
  nameVi: 'Tàu Thống Nhất SE1',
  nameEn: 'Reunification Express SE1',
  lineId: 'BN',
  operatingDays: 127,
  stops: [
    { stationCode: 'HN', seq: 1, dayOffset: 0, arrMin: null, depMin: hm(19, 25), km: 0 },
    { stationCode: 'DN', seq: 2, dayOffset: 1, arrMin: hm(10, 30), depMin: hm(10, 42), km: 791 },
    { stationCode: 'SG', seq: 3, dayOffset: 2, arrMin: hm(5, 5), depMin: null, km: 1726 },
  ],
};

/** Northbound Sài Gòn → Hà Nội, daily. */
export const SE2: Train = {
  code: 'SE2',
  nameVi: 'Tàu Thống Nhất SE2',
  nameEn: 'Reunification Express SE2',
  lineId: 'BN',
  operatingDays: 127,
  stops: [
    { stationCode: 'SG', seq: 1, dayOffset: 0, arrMin: null, depMin: hm(20, 35), km: 0 },
    { stationCode: 'DN', seq: 2, dayOffset: 1, arrMin: hm(13, 20), depMin: hm(13, 35), km: 935 },
    { stationCode: 'HN', seq: 3, dayOffset: 2, arrMin: hm(4, 40), depMin: null, km: 1726 },
  ],
};

/** Southbound Hà Nội → Sài Gòn, Monday to Friday only (mask 0b0011111). */
export const SE5: Train = {
  code: 'SE5',
  nameVi: 'Tàu Thống Nhất SE5',
  nameEn: 'Reunification Express SE5',
  lineId: 'BN',
  operatingDays: 0b0011111,
  stops: [
    { stationCode: 'HN', seq: 1, dayOffset: 0, arrMin: null, depMin: hm(8, 50), km: 0 },
    { stationCode: 'DN', seq: 2, dayOffset: 1, arrMin: hm(1, 10), depMin: hm(1, 25), km: 791 },
    { stationCode: 'SG', seq: 3, dayOffset: 1, arrMin: hm(22, 30), depMin: null, km: 1726 },
  ],
};

export const trains: Train[] = [SE1, SE2, SE5];

// ------------------------------------------------------------ live status

const lineStation = (code: string, nameVi: string, nameEn: string, km: number, lat: number, lng: number): NetworkStation => ({
  code,
  nameVi,
  nameEn,
  province: nameVi,
  lat,
  lng,
  facilities: [],
  aliases: [],
  km,
});

/** A slice of the North–South line with its real line km (HNO 0 … SGO 1726). */
export const liveLine: NetworkStation[] = [
  lineStation('HNO', 'Hà Nội', 'Ha Noi', 0, 21.02417, 105.84083),
  lineStation('VIN', 'Vinh', 'Vinh', 319, 18.68833, 105.66444),
  lineStation('DHA', 'Đông Hà', 'Dong Ha', 622, 16.81111, 107.11167),
  lineStation('HUE', 'Huế', 'Hue', 688, 16.4565, 107.578),
  lineStation('DNA', 'Đà Nẵng', 'Da Nang', 791, 16.0716, 108.2092),
  lineStation('QNG', 'Quảng Ngãi', 'Quang Ngai', 928, 15.12078, 108.78114),
  lineStation('DTR', 'Diêu Trì', 'Dieu Tri', 1096, 13.80722, 109.14361),
  lineStation('NTR', 'Nha Trang', 'Nha Trang', 1315, 12.24833, 109.18417),
  lineStation('SGO', 'Sài Gòn', 'Sai Gon', 1726, 10.78121, 106.6772),
];

/**
 * Southbound, daily, 34 h: leaves Hà Nội 19:00, Sài Gòn 05:00 two days later.
 * Runs through Đông Hà, Quảng Ngãi and Diêu Trì without stopping.
 * Huế 08:00 → Đà Nẵng 10:00 covers 103 km.
 */
export const liveSE3: Train = {
  code: 'SE3',
  nameVi: 'Tàu Thống Nhất SE3',
  nameEn: 'Reunification Express SE3',
  lineId: 'BN',
  operatingDays: 127,
  stops: [
    { stationCode: 'HNO', seq: 1, dayOffset: 0, arrMin: null, depMin: hm(19, 0), km: 0 },
    { stationCode: 'VIN', seq: 2, dayOffset: 1, arrMin: null, depMin: hm(1, 0), km: 319 },
    { stationCode: 'HUE', seq: 3, dayOffset: 1, arrMin: null, depMin: hm(8, 0), km: 688 },
    { stationCode: 'DNA', seq: 4, dayOffset: 1, arrMin: null, depMin: hm(10, 0), km: 791 },
    { stationCode: 'NTR', seq: 5, dayOffset: 1, arrMin: null, depMin: hm(20, 0), km: 1315 },
    { stationCode: 'SGO', seq: 6, dayOffset: 2, arrMin: hm(5, 0), depMin: null, km: 1726 },
  ],
};

/**
 * Northbound, daily: leaves Sài Gòn 19:00, reaches Hà Nội 00:30 two days later.
 * Stop km run from Sài Gòn, as in the dataset.
 */
export const liveSE4: Train = {
  code: 'SE4',
  nameVi: 'Tàu Thống Nhất SE4',
  nameEn: 'Reunification Express SE4',
  lineId: 'BN',
  operatingDays: 127,
  stops: [
    { stationCode: 'SGO', seq: 1, dayOffset: 0, arrMin: null, depMin: hm(19, 0), km: 0 },
    { stationCode: 'NTR', seq: 2, dayOffset: 1, arrMin: null, depMin: hm(3, 0), km: 411 },
    { stationCode: 'DNA', seq: 3, dayOffset: 1, arrMin: null, depMin: hm(9, 30), km: 935 },
    { stationCode: 'HUE', seq: 4, dayOffset: 1, arrMin: null, depMin: hm(11, 30), km: 1038 },
    { stationCode: 'VIN', seq: 5, dayOffset: 1, arrMin: null, depMin: hm(18, 30), km: 1407 },
    { stationCode: 'HNO', seq: 6, dayOffset: 2, arrMin: hm(0, 30), depMin: null, km: 1726 },
  ],
};

/** Southbound, daily, 38.5 h like SE9: two runs of it are on the line every afternoon. */
export const liveSE9: Train = {
  code: 'SE9',
  nameVi: 'Tàu Thống Nhất SE9',
  nameEn: 'Reunification Express SE9',
  lineId: 'BN',
  operatingDays: 127,
  stops: [
    { stationCode: 'HNO', seq: 1, dayOffset: 0, arrMin: null, depMin: hm(13, 0), km: 0 },
    { stationCode: 'VIN', seq: 2, dayOffset: 0, arrMin: null, depMin: hm(19, 0), km: 319 },
    { stationCode: 'HUE', seq: 3, dayOffset: 1, arrMin: null, depMin: hm(2, 0), km: 688 },
    { stationCode: 'DNA', seq: 4, dayOffset: 1, arrMin: null, depMin: hm(4, 0), km: 791 },
    { stationCode: 'NTR', seq: 5, dayOffset: 1, arrMin: null, depMin: hm(14, 0), km: 1315 },
    { stationCode: 'SGO', seq: 6, dayOffset: 2, arrMin: hm(3, 30), depMin: null, km: 1726 },
  ],
};
