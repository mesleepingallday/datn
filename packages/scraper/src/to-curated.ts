import type { Train } from '@vr/core';
import type { Station } from '@vr/db';

export type RawStop = { maGa: string; tenGa: string; km: number; gioDi: string; ngaySo: number };
export type RawTrain = { source: string; train: string; chieu: 'L' | 'C'; stops: RawStop[] };
export type StationCoord = {
  code: string;
  nameVi: string;
  nameEn: string;
  province: string;
  lat: number;
  lng: number;
  source: string;
};
export type CuratedTrain = Train & { type: 'SE' | 'TN' };

export function minutes(hhmmss: string): number {
  const m = /^(\d{2}):(\d{2}):00$/.exec(hhmmss);
  if (!m) throw new Error(`invalid time "${hhmmss}" (seconds must be 00)`);
  return Number(m[1]) * 60 + Number(m[2]);
}

export function convertGiotaugiave(
  raw: RawTrain[],
  coords: StationCoord[],
): { stations: Station[]; trains: CuratedTrain[] } {
  const byCode = new Map(coords.map((c) => [c.code, c]));
  const used = new Set<string>();
  const trains = raw.map((r): CuratedTrain => {
    const last = r.stops.length - 1;
    return {
      code: r.train,
      type: 'SE',
      operatingDays: 127,
      nameVi: `Tàu Thống Nhất ${r.train}`,
      nameEn: `Reunification Express ${r.train}`,
      stops: r.stops.map((s, i) => {
        if (!byCode.has(s.maGa)) throw new Error(`missing coordinates for ${s.maGa}`);
        used.add(s.maGa);
        const t = minutes(s.gioDi);
        return {
          stationCode: s.maGa,
          seq: i + 1,
          dayOffset: s.ngaySo,
          arrMin: i === last ? t : null,
          depMin: i === last ? null : t,
          km: s.km,
        };
      }),
    };
  });
  const stations = [...used].map((code): Station => {
    const c = byCode.get(code)!;
    return {
      code,
      nameVi: c.nameVi,
      nameEn: c.nameEn,
      province: c.province,
      lat: c.lat,
      lng: c.lng,
      facilities: [],
    };
  });
  return { stations, trains };
}
