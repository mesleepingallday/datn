import {
  MAIN_LINE_ID,
  trackFromStations,
  type LinePoint,
  type NetworkLine,
  type NetworkStation,
  type Station,
  type Stop,
  type Train,
} from '@vr/core';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { Db, Tx } from './client';
import { mainLineStations } from './main-line';
import { linePoints, lineStations, railLines, stations, trainStops, trains, type TrainSource } from './schema';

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
  lineId: trains.lineId,
  operatingDays: trains.operatingDays,
};

async function withStops(db: Db | Tx, rows: Omit<Train, 'stops'>[]): Promise<Train[]> {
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
  return rows.map((r) => ({ ...r, stops: byTrain.get(r.code) ?? [] }));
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

/** All trains with their stops, or those of one source, ordered by code. */
export async function listTrains(db: Db | Tx, opts: { source?: TrainSource } = {}): Promise<Train[]> {
  const rows = await db
    .select(trainCols)
    .from(trains)
    .where(opts.source === undefined ? undefined : eq(trains.source, opts.source))
    .orderBy(asc(trains.code));
  return withStops(db, rows);
}

/**
 * The rail lines in their order, with stations and track by km. A database that
 * was migrated but not seeded again has no line stations: the main line then
 * gets them from the North–South trains. A line without a track is drawn
 * straight between its stations.
 */
export async function listNetworkLines(db: Db): Promise<(NetworkLine & { track: LinePoint[] })[]> {
  const [lines, calls, points] = await Promise.all([
    db.select().from(railLines).orderBy(asc(railLines.seq), asc(railLines.id)),
    db
      .select({ ...stationCols, lineId: lineStations.lineId, km: lineStations.km })
      .from(lineStations)
      .innerJoin(stations, eq(stations.code, lineStations.stationCode))
      .orderBy(asc(lineStations.km), asc(stations.code)),
    db.select().from(linePoints).orderBy(asc(linePoints.seq)),
  ]);
  const stationsOf = async (lineId: string): Promise<NetworkStation[]> => {
    const own = calls.filter((c) => c.lineId === lineId).map(({ lineId: _lineId, ...station }) => station);
    if (own.length > 0 || lineId !== MAIN_LINE_ID) return own;
    const [northSouth, all] = await Promise.all([listTrains(db, { source: 'thongnhat' }), listStations(db)]);
    const byCode = new Map(all.map((s) => [s.code, s]));
    return mainLineStations(northSouth, all).map(({ code, km }) => ({ ...byCode.get(code)!, km }));
  };
  return Promise.all(
    lines.map(async ({ seq: _seq, ...line }) => {
      const own = await stationsOf(line.id);
      const track = points.filter((p) => p.lineId === line.id).map(({ lat, lng, km }) => ({ lat, lng, km }));
      return { ...line, stations: own, track: track.length >= 2 ? track : trackFromStations(own) };
    }),
  );
}
