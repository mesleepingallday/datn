import { latestVersion, listSourceStates, recentNews, retractIncident, type Db } from '@vr/db';
import type { Hono } from 'hono';
import { z } from 'zod';
import { ApiError } from '../http';
import type { LiveBus } from '../live/bus';
import type { LiveService } from '../live/service';
import type { IngestRunner } from './runner';
import { SOURCES, TIMETABLE_SOURCE, type Source } from './sources';

const runBody = z.object({ source: z.string() });
const retractBody = z.object({ incidentId: z.string().min(1) });

/** How many of the latest articles the status shows. */
const RECENT_NEWS = 10;

/** `/data/status`: how fresh the data is, without the news sources when nothing of them is published. Public, so it says nothing about errors. */
export function registerDataStatusRoute(app: Hono, db: Db, publishesNews: boolean): void {
  app.get('/data/status', async (c) => {
    const [states, active] = await Promise.all([listSourceStates(db), latestVersion(db, TIMETABLE_SOURCE.id, 'active')]);
    return c.json({
      sources: states.filter((s) => publishesNews || s.kind === 'timetable').map(({ id, name, kind, lastSuccessAt }) => ({ id, name, kind, lastSuccessAt })),
      // changedAt is when the change was first seen. There is no diff when the version matched the data
      // already in use: the first one, or one adopted after a reseed.
      timetable: active && { lastSeenAt: active.lastSeenAt, changedAt: active.diff === null ? null : active.fetchedAt },
    });
  });
}

/** `/ops/ingest/*`, for the operator. The key check on `/ops/*` must be registered before. */
export function registerIngestOpsRoutes(
  app: Hono,
  deps: { db: Db; ingest: IngestRunner | undefined; live: LiveService; bus: LiveBus },
): void {
  const { db, ingest, live, bus } = deps;

  async function sourceStatuses(sources: readonly Source[]) {
    const states = new Map((await listSourceStates(db)).map((s) => [s.id, s]));
    return sources.map(({ id, name, kind, url }) => {
      const state = states.get(id);
      const info = ingest?.info(id) ?? null;
      return {
        id,
        name,
        kind,
        url,
        enabled: info !== null,
        lastAttemptAt: state?.lastAttemptAt ?? null,
        lastSuccessAt: state?.lastSuccessAt ?? null,
        lastError: state?.lastError ?? null,
        failures: state?.failures ?? 0,
        nextRunAt: info?.nextRunAt ?? null,
        detail: info?.detail ?? null,
      };
    });
  }

  app.get('/ops/ingest/status', async (c) => {
    const version = (status: 'active' | 'candidate' | 'rejected') => latestVersion(db, TIMETABLE_SOURCE.id, status);
    const [sources, active, candidate, rejected, news] = await Promise.all([
      sourceStatuses(ingest ? SOURCES : []),
      version('active'),
      version('candidate'),
      version('rejected'),
      recentNews(db, RECENT_NEWS, new Date()),
    ]);
    return c.json({ sources, timetable: { active, candidate, rejected }, news });
  });

  app.post('/ops/ingest/run', async (c) => {
    const parsed = runBody.safeParse(await c.req.json().catch(() => undefined));
    if (!parsed.success) throw new ApiError(400, 'INVALID_BODY', 'Body must be { source }');
    const { source: id } = parsed.data;
    const source = SOURCES.find((s) => s.id === id);
    if (!source) {
      throw new ApiError(400, 'UNKNOWN_SOURCE', `Unknown source ${id}; known: ${SOURCES.map((s) => s.id).join(', ')}`);
    }
    if (!ingest?.info(id)) throw new ApiError(409, 'SOURCE_DISABLED', `Ingestion of ${id} is turned off`);
    try {
      await ingest.runNow(id);
    } catch (err) {
      throw new ApiError(502, 'INGEST_FAILED', err instanceof Error ? err.message : String(err));
    }
    return c.json((await sourceStatuses([source]))[0]);
  });

  app.post('/ops/ingest/retract', async (c) => {
    const parsed = retractBody.safeParse(await c.req.json().catch(() => undefined));
    if (!parsed.success) throw new ApiError(400, 'INVALID_BODY', 'Body must be { incidentId }');
    const { incidentId } = parsed.data;
    if (!(await retractIncident(db, incidentId, new Date()))) {
      throw new ApiError(404, 'INCIDENT_NOT_FOUND', `No news incident ${incidentId} to retract`);
    }
    // Open apps read the live data again on every clock event.
    bus.publish({ type: 'clock', clock: await live.clock() });
    return c.json({ incidentId, retracted: true });
  });
}
