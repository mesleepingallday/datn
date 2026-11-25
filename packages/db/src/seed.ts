import { normalizeVi, type Train } from '@vr/core';
import { eq } from 'drizzle-orm';
import type { Db } from './client';
import type { Station } from './queries';
import { stations, trainStops, trains } from './schema';

/** `type` survives validation at runtime but is not on the core Train type. */
function trainType(t: Train): string {
  const declared = (t as Train & { type?: string }).type;
  return declared ?? (t.code.startsWith('TN') ? 'TN' : 'SE');
}

/** Idempotent upsert. Each train's stops are replaced wholesale. */
export async function seedDataset(db: Db, data: { stations: Station[]; trains: Train[] }): Promise<void> {
  await db.transaction(async (tx) => {
    for (const s of data.stations) {
      const row = { ...s, nameSearch: normalizeVi(s.nameVi) };
      const { code: _code, ...update } = row;
      await tx.insert(stations).values(row).onConflictDoUpdate({ target: stations.code, set: update });
    }
    for (const t of data.trains) {
      const row = { code: t.code, nameVi: t.nameVi, nameEn: t.nameEn, type: trainType(t), operatingDays: t.operatingDays };
      const { code: _code, ...update } = row;
      await tx.insert(trains).values(row).onConflictDoUpdate({ target: trains.code, set: update });
      await tx.delete(trainStops).where(eq(trainStops.trainCode, t.code));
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
  });
}
