import type { Train } from '../src/index';

const hm = (h: number, m: number): number => h * 60 + m;

/** Southbound Hà Nội → Sài Gòn, daily. Reaches Đà Nẵng the next morning. */
export const SE1: Train = {
  code: 'SE1',
  nameVi: 'Tàu Thống Nhất SE1',
  nameEn: 'Reunification Express SE1',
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
  operatingDays: 0b0011111,
  stops: [
    { stationCode: 'HN', seq: 1, dayOffset: 0, arrMin: null, depMin: hm(8, 50), km: 0 },
    { stationCode: 'DN', seq: 2, dayOffset: 1, arrMin: hm(1, 10), depMin: hm(1, 25), km: 791 },
    { stationCode: 'SG', seq: 3, dayOffset: 1, arrMin: hm(22, 30), depMin: null, km: 1726 },
  ],
};

export const trains: Train[] = [SE1, SE2, SE5];
