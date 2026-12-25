import { normalizeVi, type LinePoint, type Train } from '@vr/core';
import { notInArray } from 'drizzle-orm';
import type { Db, Tx } from './client';
import type { StationInput } from './queries';
import { linePoints, stations, trainStops, trains } from './schema';

/** `type` survives validation at runtime but is not on the core Train type. */
function trainType(t: Train): string {
  const declared = (t as Train & { type?: string }).type;
  return declared ?? (t.code.startsWith('TN') ? 'TN' : 'SE');
}

type SeedData = { stations: StationInput[]; trains: Train[]; track?: LinePoint[] };

/**
 * Makes the DB mirror the dataset, idempotently. The dataset is the source of
 * truth: stations, trains and stops not in it are deleted, rows in it are
 * upserted, and every train's stops are replaced wholesale.
 */
export async function seedDataset(db: Db, data: SeedData): Promise<void> {
  await db.transaction((tx) => seedInTransaction(tx, data));
}

/** The work of `seedDataset`, for a caller that writes more in the same transaction. */
export async function seedInTransaction(tx: Tx, data: SeedData): Promise<void> {
  const stationCodes = data.stations.map((s) => s.code);
  const trainCodes = data.trains.map((t) => t.code);
  // Stops go first: they reference both trains and stations.
  await tx.delete(trainStops);
  if (trainCodes.length > 0) await tx.delete(trains).where(notInArray(trains.code, trainCodes));
  else await tx.delete(trains);
  for (const s of data.stations) {
    const row = { ...s, aliases: s.aliases ?? [], nameSearch: normalizeVi(s.nameVi) };
    const { code: _code, ...update } = row;
    await tx.insert(stations).values(row).onConflictDoUpdate({ target: stations.code, set: update });
  }
  for (const t of data.trains) {
    const row = { code: t.code, nameVi: t.nameVi, nameEn: t.nameEn, type: trainType(t), operatingDays: t.operatingDays };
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
  if (stationCodes.length > 0) await tx.delete(stations).where(notInArray(stations.code, stationCodes));
  else await tx.delete(stations);
  if (data.track) {
    await tx.delete(linePoints);
    for (let i = 0; i < data.track.length; i += 1000) {
      await tx.insert(linePoints).values(
        data.track.slice(i, i + 1000).map((p, j) => ({ seq: i + j, lat: p.lat, lng: p.lng, km: p.km })),
      );
    }
  }
}
