import { MAIN_LINE_ID, type Station, type Stop, type Train } from '@vr/core';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { Db, Tx } from './client';
import { stations, trainStops, trains } from './schema';

export type { Station };

/** A station as written in the dataset; `aliases` may be omitted. */
export type StationInput = Omit<Station, 'aliases'> & { aliases?: string[] };

const stationCols = {
  code: stations.code,
  nameVi: stations.nameVi,
  nameEn: stations.nameEn,
  province: stations.province,
  lat: stations.lat,
  lng: stations.lng,
  facilities: stations.facilities,
  aliases: stations.aliases,
};

export async function listStations(db: Db | Tx): Promise<Station[]> {
  return db.select(stationCols).from(stations).orderBy(asc(stations.code));
}

export async function getStation(db: Db, code: string): Promise<Station | null> {
  const rows = await db.select(stationCols).from(stations).where(eq(stations.code, code));
  return rows[0] ?? null;
}

const trainCols = {
  code: trains.code,
  nameVi: trains.nameVi,
  nameEn: trains.nameEn,
  operatingDays: trains.operatingDays,
};

async function withStops(db: Db | Tx, rows: Omit<Train, 'stops' | 'lineId'>[]): Promise<Train[]> {
  if (rows.length === 0) return [];
  const stops = await db
    .select()
    .from(trainStops)
    .where(inArray(trainStops.trainCode, rows.map((r) => r.code)))
    .orderBy(asc(trainStops.trainCode), asc(trainStops.seq));
  const byTrain = new Map<string, Stop[]>();
  for (const s of stops) {
    const list = byTrain.get(s.trainCode) ?? [];
    list.push({
      stationCode: s.stationCode,
      seq: s.seq,
      dayOffset: s.dayOffset,
      arrMin: s.arrMin,
      depMin: s.depMin,
      km: s.km,
    });
    byTrain.set(s.trainCode, list);
  }
  // Every stored train is on the main line until `trains` has a line column.
  return rows.map((r) => ({ ...r, lineId: MAIN_LINE_ID, stops: byTrain.get(r.code) ?? [] }));
}

export async function getTrain(db: Db, code: string): Promise<Train | null> {
  const rows = await db.select(trainCols).from(trains).where(eq(trains.code, code));
  return (await withStops(db, rows))[0] ?? null;
}

/** Trains that stop at both stations (in either order; direction is core's job). */
export async function loadTrainsServing(db: Db, fromCode: string, toCode: string): Promise<Train[]> {
  const serving = async (station: string) =>
    (await db.select({ c: trainStops.trainCode }).from(trainStops).where(eq(trainStops.stationCode, station))).map((r) => r.c);
  const [a, b] = await Promise.all([serving(fromCode), serving(toCode)]);
  const both = a.filter((c) => b.includes(c));
  if (both.length === 0) return [];
  const rows = await db.select(trainCols).from(trains).where(inArray(trains.code, both)).orderBy(asc(trains.code));
  return withStops(db, rows);
}

/** All trains with their stops, ordered by code. */
export async function listTrains(db: Db | Tx): Promise<Train[]> {
  const rows = await db.select(trainCols).from(trains).orderBy(asc(trains.code));
  return withStops(db, rows);
}
