import { MAIN_LINE_ID, type Train } from '@vr/core';
import type { StationInput } from '@vr/db';

export type RawStop = { maGa: string; tenGa: string; km: number; gioDi: string; ngaySo: number };
export type RawTrain = { source: string; train: string; chieu: 'L' | 'C'; stops: RawStop[] };
/** One row of the official table: a station and the trains that stop there. */
export type RawRow = {
  maGa: string;
  tenGa: string;
  km: number;
  gioTaus: Record<string, Pick<RawStop, 'gioDi' | 'ngaySo'>>;
};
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

/**
 * Other names users type for a station, keyed by official code. Stations not
 * listed get no `aliases` field.
 */
export const STATION_ALIASES: Readonly<Record<string, readonly string[]>> = {
  HNO: ['HN', 'Hanoi', 'Ha Noi'],
  SGO: ['SG', 'Saigon', 'Sai Gon', 'HCM', 'TP HCM', 'TPHCM', 'Ho Chi Minh', 'Hồ Chí Minh', 'Thành phố Hồ Chí Minh'],
  DNA: ['DN', 'Danang'],
  HUE: ['Hue'],
  NTR: ['Nhatrang'],
  MMA: ['Mương Mán', 'Muong Man'],
  VIN: ['Vinh'],
  // The last station passenger trains reach on the Thái Nguyên line.
  LXA: ['Thái Nguyên', 'Thai Nguyen'],
};

export function minutes(hhmmss: string): number {
  const m = /^(\d{2}):(\d{2}):00$/.exec(hhmmss);
  if (!m) throw new Error(`invalid time "${hhmmss}" (seconds must be 00)`);
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Splits one direction of the official table into its trains. */
export function rawTrainsOf(
  table: { chieu: 'L' | 'C'; macTaus: string[]; rows: RawRow[] },
  source: string,
): RawTrain[] {
  return table.macTaus.map((train) => ({
    source,
    train,
    chieu: table.chieu,
    stops: table.rows.flatMap((row) => {
      const time = row.gioTaus[train];
      return time ? [{ maGa: row.maGa, tenGa: row.tenGa, km: row.km, ...time }] : [];
    }),
  }));
}

export function convertGiotaugiave(
  raw: RawTrain[],
  coords: StationCoord[],
): { stations: StationInput[]; trains: CuratedTrain[] } {
  const byCode = new Map(coords.map((c) => [c.code, c]));
  const used = new Set<string>();
  const trains = raw.map((r): CuratedTrain => {
    const last = r.stops.length - 1;
    return {
      code: r.train,
      type: 'SE',
      lineId: MAIN_LINE_ID,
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
  return { stations: stationInputs(used, coords), trains };
}

/** The dataset entries of `codes`, in that order. */
export function stationInputs(codes: Iterable<string>, coords: StationCoord[]): StationInput[] {
  const byCode = new Map(coords.map((c) => [c.code, c]));
  return [...codes].map((code): StationInput => {
    const c = byCode.get(code);
    if (!c) throw new Error(`missing coordinates for ${code}`);
    const aliases = STATION_ALIASES[code];
    return {
      code,
      nameVi: c.nameVi,
      nameEn: c.nameEn,
      province: c.province,
      lat: c.lat,
      lng: c.lng,
      facilities: [],
      ...(aliases ? { aliases: [...aliases] } : {}),
    };
  });
}
