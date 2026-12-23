import {
  lineOrder,
  MAIN_LINE_ID,
  normalizeVi,
  type LinePoint,
  type NetworkStation,
  type RailLine,
  type Train,
} from '@vr/core';
import { eq, inArray, notInArray, sql } from 'drizzle-orm';
import type { Db, Tx } from './client';
import type { StationInput } from './queries';
import { linePoints, lineStations, railLines, stations, trainStops, trains, type TrainSource } from './schema';

type LineStation = { code: string; km: number };

/** The rail lines, their tracks by line id, and the trains the North–South table does not have. */
export type NetworkSeed = {
  trains: Train[];
  lines: (RailLine & { stations: LineStation[] })[];
  tracks: Record<string, LinePoint[]>;
};

/** `track` is the main line's, for a dataset without `network`. */
type SeedData = { stations: StationInput[]; trains: Train[]; track?: LinePoint[]; network?: NetworkSeed };

/** The main line of a dataset without `network`. The migration that adds `rail_lines` inserts the same row. */
const MAIN_LINE: RailLine = {
  id: MAIN_LINE_ID,
  nameVi: 'Hà Nội – Sài Gòn',
  nameEn: 'Ha Noi – Sai Gon',
  shortVi: 'Bắc–Nam',
  shortEn: 'North–South',
  kmMarkers: true,
  timetableDate: null,
};

/** `type` survives validation at runtime but is not on the core Train type. */
function trainType(t: Train): string {
  const declared = (t as Train & { type?: string }).type;
  return declared ?? (t.code.startsWith('TN') ? 'TN' : 'SE');
}

/** The main line's stations, from the trains of the North–South table. */
export function mainLineStations(data: { stations: StationInput[]; trains: Train[] }): NetworkStation[] {
  return lineOrder(
    data.trains,
    data.stations.map((s) => ({ ...s, aliases: s.aliases ?? [] })),
  );
}

export async function upsertStations(tx: Tx, list: StationInput[]): Promise<void> {
  for (const s of list) {
    const row = { ...s, aliases: s.aliases ?? [], nameSearch: normalizeVi(s.nameVi) };
    const { code: _code, ...update } = row;
    await tx.insert(stations).values(row).onConflictDoUpdate({ target: stations.code, set: update });
  }
}

/** Upserts the trains, a code of another source included, and replaces their stops. */
export async function replaceTrains(tx: Tx, list: Train[], source: TrainSource): Promise<void> {
  if (list.length === 0) return;
  await tx.delete(trainStops).where(inArray(trainStops.trainCode, list.map((t) => t.code)));
  for (const t of list) {
    const row = {
      code: t.code,
      nameVi: t.nameVi,
      nameEn: t.nameEn,
      type: trainType(t),
      operatingDays: t.operatingDays,
      lineId: t.lineId,
      source,
    };
    const { code: _code, ...update } = row;
    await tx.insert(trains).values(row).onConflictDoUpdate({ target: trains.code, set: update });
    await tx.insert(trainStops).values(
      t.stops.map((s) => ({
        trainCode: t.code,
        seq: s.seq,
        stationCode: s.stationCode,
        dayOffset: s.dayOffset,
        arrMin: s.arrMin,
        depMin: s.depMin,
        km: s.km,
      })),
    );
  }
}

export async function upsertLineStations(tx: Tx, lineId: string, list: LineStation[]): Promise<void> {
  if (list.length === 0) return;
  await tx
    .insert(lineStations)
    .values(list.map((s) => ({ lineId, stationCode: s.code, km: s.km })))
    .onConflictDoUpdate({ target: [lineStations.lineId, lineStations.stationCode], set: { km: sql`excluded.km` } });
}

async function replaceTrack(tx: Tx, lineId: string, track: LinePoint[]): Promise<void> {
  await tx.delete(linePoints).where(eq(linePoints.lineId, lineId));
  for (let i = 0; i < track.length; i += 1000) {
    await tx
      .insert(linePoints)
      .values(track.slice(i, i + 1000).map((p, j) => ({ lineId, seq: i + j, lat: p.lat, lng: p.lng, km: p.km })));
  }
}

/**
 * Makes the DB mirror the dataset, idempotently. The dataset is the source of
 * truth: stations, trains, stops and lines not in it are deleted. Without
 * `network` it is the main line alone, and that line's track stays as it is
 * unless `track` is given.
 */
export async function seedDataset(db: Db, data: SeedData): Promise<void> {
  const lines = data.network?.lines ?? [{ ...MAIN_LINE, stations: mainLineStations(data) }];
  const tracks = data.network?.tracks ?? (data.track ? { [MAIN_LINE_ID]: data.track } : {});
  const lineIds = lines.map((l) => l.id);

  await db.transaction(async (tx) => {
    // What refers to stations, trains and lines goes first.
    await tx.delete(trainStops);
    await tx.delete(trains);
    await tx.delete(lineStations);
    await tx.delete(linePoints).where(notInArray(linePoints.lineId, lineIds));
    await tx.delete(railLines).where(notInArray(railLines.id, lineIds));
    await tx.delete(stations).where(notInArray(stations.code, data.stations.map((s) => s.code)));

    await upsertStations(tx, data.stations);
    for (const [seq, { stations: calls, ...line }] of lines.entries()) {
      const { id: _id, ...update } = { ...line, seq };
      await tx.insert(railLines).values({ ...line, seq }).onConflictDoUpdate({ target: railLines.id, set: update });
      await upsertLineStations(tx, line.id, calls);
      const track = tracks[line.id];
      if (track || data.network) await replaceTrack(tx, line.id, track ?? []);
    }
    await replaceTrains(tx, data.trains, 'thongnhat');
    await replaceTrains(tx, data.network?.trains ?? [], 'network');
  });
}
