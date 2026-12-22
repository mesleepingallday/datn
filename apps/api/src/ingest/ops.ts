import { latestVersion, listSourceStates, type Db } from '@vr/db';
import type { Hono } from 'hono';
import { z } from 'zod';
import { ApiError } from '../http';
import type { IngestRunner } from './runner';
import { SOURCES, TIMETABLE_SOURCE, type Source } from './sources';

const runBody = z.object({ source: z.string() });

/** `/data/status`: how fresh the data is. Public, so it says nothing about errors. */
export function registerDataStatusRoute(app: Hono, db: Db): void {
  app.get('/data/status', async (c) => {
    const [states, active] = await Promise.all([listSourceStates(db), latestVersion(db, TIMETABLE_SOURCE.id, 'active')]);
    return c.json({
      sources: states.map(({ id, name, kind, lastSuccessAt }) => ({ id, name, kind, lastSuccessAt })),
      // changedAt is when the change was first seen. There is no diff when the version matched the data
      // already in use: the first one, or one adopted after a reseed.
      timetable: active && { lastSeenAt: active.lastSeenAt, changedAt: active.diff === null ? null : active.fetchedAt },
    });
  });
}

/** `/ops/ingest/*`, for the operator. The key check on `/ops/*` must be registered before. */
export function registerIngestOpsRoutes(app: Hono, deps: { db: Db; ingest: IngestRunner | undefined }): void {
  const { db, ingest } = deps;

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
    const [sources, active, candidate, rejected] = await Promise.all([
      sourceStatuses(ingest ? SOURCES : []),
      version('active'),
      version('candidate'),
      version('rejected'),
    ]);
    return c.json({ sources, timetable: { active, candidate, rejected } });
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
}
