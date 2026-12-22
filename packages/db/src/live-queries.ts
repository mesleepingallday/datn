import type { Incident, IncidentKind, IncidentStage, IncidentUpdate, LinePoint, RunEvent } from '@vr/core';
import { and, asc, eq, gt, inArray, isNotNull, isNull, lte, max, notInArray, or } from 'drizzle-orm';
import type { Db } from './client';
import { demoClock, incidentUpdates, incidents, linePoints, runEvents } from './schema';

/**
 * Every read here takes `now` and never returns rows dated after it: scenario
 * rows are written ahead of time and become visible as the clock passes them.
 * Nor do they return a retracted incident, its updates or its run events.
 */

export type VisibleRunEvent = { id: string; trainCode: string; serviceDate: string; event: RunEvent };

export type RunEventFilter = { trainCode?: string; serviceDate?: string; since?: Date };

type RunEventRow = typeof runEvents.$inferSelect;

function toRunEvent(r: RunEventRow): RunEvent {
  if (r.kind === 'delay') return { kind: 'delay', at: r.at, delayMin: r.delayMin ?? 0 };
  if (r.kind === 'stop') {
    return { kind: 'stop', at: r.at, incidentId: r.incidentId, expectedResumeAt: r.expectedResumeAt };
  }
  return { kind: 'resume', at: r.at };
}

export async function visibleRunEvents(db: Db, now: Date, filter: RunEventFilter = {}): Promise<VisibleRunEvent[]> {
  const retracted = db.select({ id: incidents.id }).from(incidents).where(isNotNull(incidents.retractedAt));
  const where = [lte(runEvents.at, now), or(isNull(runEvents.incidentId), notInArray(runEvents.incidentId, retracted))];
  if (filter.trainCode !== undefined) where.push(eq(runEvents.trainCode, filter.trainCode));
  if (filter.serviceDate !== undefined) where.push(eq(runEvents.serviceDate, filter.serviceDate));
  if (filter.since !== undefined) where.push(gt(runEvents.at, filter.since));
  const rows = await db
    .select()
    .from(runEvents)
    .where(and(...where))
    .orderBy(asc(runEvents.at), asc(runEvents.id));
  return rows.map((r) => ({ id: r.id, trainCode: r.trainCode, serviceDate: r.serviceDate, event: toRunEvent(r) }));
}

type UpdateRow = typeof incidentUpdates.$inferSelect;

function toUpdate(r: UpdateRow): IncidentUpdate {
  return {
    at: r.at,
    stage: r.stage,
    messageVi: r.messageVi,
    messageEn: r.messageEn,
    expectedClearAt: r.expectedClearAt,
  };
}

export async function visibleIncidents(db: Db, now: Date, opts: { id?: string } = {}): Promise<Incident[]> {
  const where = [lte(incidents.announcedAt, now), isNull(incidents.retractedAt)];
  if (opts.id !== undefined) where.push(eq(incidents.id, opts.id));
  const rows = await db
    .select()
    .from(incidents)
    .where(and(...where))
    .orderBy(asc(incidents.announcedAt), asc(incidents.id));
  if (rows.length === 0) return [];
  const updates = await db
    .select()
    .from(incidentUpdates)
    .where(
      and(
        inArray(
          incidentUpdates.incidentId,
          rows.map((r) => r.id),
        ),
        lte(incidentUpdates.at, now),
      ),
    )
    .orderBy(asc(incidentUpdates.at), asc(incidentUpdates.id));
  const byIncident = new Map<string, IncidentUpdate[]>();
  for (const u of updates) {
    const list = byIncident.get(u.incidentId) ?? [];
    list.push(toUpdate(u));
    byIncident.set(u.incidentId, list);
  }
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    km: r.kmM / 1000,
    kmEnd: r.kmEndM === null ? null : r.kmEndM / 1000,
    titleVi: r.titleVi,
    titleEn: r.titleEn,
    placeVi: r.placeVi,
    placeEn: r.placeEn,
    announcedAt: r.announcedAt,
    updates: byIncident.get(r.id) ?? [],
  }));
}

export async function visibleIncidentUpdates(
  db: Db,
  now: Date,
  since?: Date,
): Promise<{ id: string; incidentId: string; update: IncidentUpdate }[]> {
  const where = [lte(incidentUpdates.at, now), lte(incidents.announcedAt, now), isNull(incidents.retractedAt)];
  if (since !== undefined) where.push(gt(incidentUpdates.at, since));
  const rows = await db
    .select({ u: incidentUpdates })
    .from(incidentUpdates)
    .innerJoin(incidents, eq(incidents.id, incidentUpdates.incidentId))
    .where(and(...where))
    .orderBy(asc(incidentUpdates.at), asc(incidentUpdates.id));
  return rows.map(({ u }) => ({ id: u.id, incidentId: u.incidentId, update: toUpdate(u) }));
}

// ------------------------------------------------------------------ writes

export type IncidentInput = {
  id: string;
  kind: IncidentKind;
  /** Line km; stored as whole metres. */
  km: number;
  kmEnd?: number | null;
  titleVi: string;
  titleEn: string;
  placeVi: string;
  placeEn: string;
  announcedAt: Date;
  scenarioId?: string | null;
};

export type IncidentUpdateInput = {
  id: string;
  incidentId: string;
  at: Date;
  stage: IncidentStage;
  messageVi: string;
  messageEn: string;
  expectedClearAt?: Date | null;
};

export type RunEventInput = {
  id: string;
  trainCode: string;
  serviceDate: string;
  at: Date;
  kind: 'delay' | 'stop' | 'resume';
  delayMin?: number | null;
  incidentId?: string | null;
  expectedResumeAt?: Date | null;
  scenarioId?: string | null;
};

const metres = (km: number): number => Math.round(km * 1000);

export async function insertIncident(db: Db, row: IncidentInput): Promise<void> {
  await db.insert(incidents).values({
    id: row.id,
    kind: row.kind,
    kmM: metres(row.km),
    kmEndM: row.kmEnd == null ? null : metres(row.kmEnd),
    titleVi: row.titleVi,
    titleEn: row.titleEn,
    placeVi: row.placeVi,
    placeEn: row.placeEn,
    announcedAt: row.announcedAt,
    scenarioId: row.scenarioId ?? null,
  });
}

export async function insertIncidentUpdates(db: Db, rows: IncidentUpdateInput[]): Promise<void> {
  if (rows.length === 0) return;
  await db.insert(incidentUpdates).values(rows.map((r) => ({ ...r, expectedClearAt: r.expectedClearAt ?? null })));
}

export async function insertRunEvents(db: Db, rows: RunEventInput[]): Promise<void> {
  if (rows.length === 0) return;
  await db.insert(runEvents).values(
    rows.map((r) => ({
      id: r.id,
      trainCode: r.trainCode,
      serviceDate: r.serviceDate,
      at: r.at,
      kind: r.kind,
      delayMin: r.delayMin ?? null,
      incidentId: r.incidentId ?? null,
      expectedResumeAt: r.expectedResumeAt ?? null,
      scenarioId: r.scenarioId ?? null,
    })),
  );
}

/** Deletes a scenario's run events and incidents (their updates cascade). */
export async function deleteScenarioRows(db: Db, scenarioId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(runEvents).where(eq(runEvents.scenarioId, scenarioId));
    await tx.delete(incidents).where(eq(incidents.scenarioId, scenarioId));
  });
}

// ------------------------------------------------------------------- clock

export type DemoClockState = { anchorReal: Date; anchorDemo: Date; speed: number };

export async function getDemoClock(db: Db): Promise<DemoClockState | null> {
  const [row] = await db.select().from(demoClock).where(eq(demoClock.id, 1));
  return row ? { anchorReal: row.anchorReal, anchorDemo: row.anchorDemo, speed: row.speed } : null;
}

/** `null` clears the demo clock (back to real time). */
export async function setDemoClock(db: Db, state: DemoClockState | null): Promise<void> {
  if (state === null) {
    await db.delete(demoClock).where(eq(demoClock.id, 1));
    return;
  }
  const values = { anchorReal: state.anchorReal, anchorDemo: state.anchorDemo, speed: state.speed };
  await db
    .insert(demoClock)
    .values({ id: 1, ...values })
    .onConflictDoUpdate({ target: demoClock.id, set: values });
}

// ------------------------------------------------------------------- epoch

/**
 * The scenario id of the feed rows stored, or null when none carries one.
 * The one read here that ignores `now`: the epoch changes as soon as a
 * scenario is written, before its first row is visible. At most one scenario
 * is expected; if several are stored, the greatest id wins.
 */
export async function storedScenarioId(db: Db): Promise<string | null> {
  const [a] = await db.select({ v: max(runEvents.scenarioId) }).from(runEvents).where(isNotNull(runEvents.scenarioId));
  const [b] = await db.select({ v: max(incidents.scenarioId) }).from(incidents).where(isNotNull(incidents.scenarioId));
  const ids = [a?.v, b?.v].filter((v): v is string => typeof v === 'string').sort();
  return ids.at(-1) ?? null;
}

// ------------------------------------------------------------------- track

export async function listLinePoints(db: Db): Promise<LinePoint[]> {
  const rows = await db.select().from(linePoints).orderBy(asc(linePoints.seq));
  return rows.map((r) => ({ lat: r.lat, lng: r.lng, km: r.km }));
}
