/** `GET /admin/api/overview`: what needs attention, what is running, how fresh the data is (admin spec, section 5). */
import type { AdminOverviewDto, AttentionDto, OverviewPart } from '@vr/core';
import { latestVersion, listAudit, listSourceStates, listTrains, type SourceState, type TimetableVersion } from '@vr/db';
import type { Hono } from 'hono';
import { SOURCES, TIMETABLE_SOURCE, type Source } from '../ingest/sources';
import { loggable } from '../log';
import { auditDto } from './accounts';
import type { AdminDeps } from './routes';

/** So many failures in a row are no passing trouble. */
const FAILING_FROM = 3;
/** Data is stale when it is older than this many periods of its source. */
const STALE_PERIODS = 3;
const RECENT = 5;

export type AttentionInput = {
  /** Real time. */
  now: Date;
  /** Null when the trains could not be read. */
  hasTimetable: boolean | null;
  /** The time the demo clock shows and the real time it was set; null while it is off. */
  demo: { now: Date; since: Date } | null;
  /** Those that are on and have a stored state. */
  sources: ({ source: Source } & Pick<SourceState, 'lastAttemptAt' | 'lastSuccessAt' | 'lastError' | 'failures'>)[];
  /** The timetable in use, the one that waits to be confirmed, and the latest one refused. */
  active: Pick<TimetableVersion, 'lastSeenAt'> | null;
  candidate: Pick<TimetableVersion, 'lastSeenAt'> | null;
  rejected: Pick<TimetableVersion, 'lastSeenAt' | 'rejectReason'> | null;
};

/** What the operator should deal with, in the order of `AttentionDto`. */
export function attention({ now, hasTimetable, demo, sources, active, candidate, rejected }: AttentionInput): AttentionDto[] {
  const found: AttentionDto[] = [];
  if (hasTimetable === false) found.push({ kind: 'no_timetable' });
  if (demo) found.push({ kind: 'demo_clock', demoNow: demo.now.toISOString(), since: demo.since.toISOString() });

  const failing = sources.filter((s) => s.failures >= FAILING_FROM);
  for (const { source, failures, lastError, lastAttemptAt } of failing) {
    found.push({ kind: 'source_failing', sourceId: source.id, name: source.name, failures, lastError, lastAttemptAt: lastAttemptAt?.toISOString() ?? null });
  }
  for (const s of sources) {
    // Nothing is fetched while the demo clock is on.
    if (demo || failing.includes(s) || !s.lastSuccessAt) continue;
    if (now.getTime() - s.lastSuccessAt.getTime() <= STALE_PERIODS * s.source.everyMs) continue;
    found.push({ kind: 'source_stale', sourceId: s.source.id, name: s.source.name, lastSuccessAt: s.lastSuccessAt.toISOString() });
  }

  // A timetable refused before a newer one was seen is no news.
  if (rejected && [active, candidate].every((v) => !v || rejected.lastSeenAt > v.lastSeenAt)) {
    found.push({ kind: 'timetable_rejected', reason: rejected.rejectReason, lastSeenAt: rejected.lastSeenAt.toISOString() });
  }
  return found;
}

/** Null if the part cannot be read; the others still are. */
async function readPart<T>(part: OverviewPart, read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch (err) {
    console.error(`Admin overview: could not read ${part}`, loggable(err));
    return null;
  }
}

export function registerOverviewRoute(app: Hono, deps: Pick<AdminDeps, 'db' | 'realNow' | 'live' | 'clock' | 'ingest'>): void {
  const { db, realNow, live, clock, ingest } = deps;

  async function running(): Promise<NonNullable<AdminOverviewDto['live']>> {
    const r = await live.snapshot();
    if (!r.ok) throw new Error(`${r.code}: ${r.message}`);
    const { runs, incidents } = r.value;
    const count = (status: 'delayed' | 'stopped') => runs.filter((run) => run.status === status).length;
    return { onLine: runs.length, delayed: count('delayed'), stopped: count('stopped'), incidents: incidents.length };
  }

  app.get('/admin/api/overview', async (c) => {
    const version = (status: 'active' | 'candidate' | 'rejected') => latestVersion(db, TIMETABLE_SOURCE.id, status);
    const [trains, liveNow, states, timetable, audit] = await Promise.all([
      readPart('trains', () => listTrains(db)),
      readPart('live', running),
      readPart('sources', () => listSourceStates(db)),
      readPart('timetable', () => Promise.all([version('active'), version('candidate'), version('rejected')])),
      readPart('audit', () => listAudit(db, { limit: RECENT })),
    ]);
    const parts: Record<OverviewPart, unknown> = { trains, live: liveNow, sources: states, timetable, audit };

    const [active, candidate, rejected] = timetable ?? [null, null, null];
    const isOn = (source: Source) => (ingest?.info(source.id) ?? null) !== null;
    const stateOf = (source: Source) => states?.find((s) => s.id === source.id);
    const demo = clock?.state ? { now: clock.now(), since: clock.state.anchorReal } : null;
    const sources = SOURCES.filter(isOn).flatMap((source) => {
      const state = stateOf(source);
      return state ? [{ ...state, source }] : [];
    });
    return c.json({
      attention: attention({ now: realNow(), hasTimetable: trains && trains.length > 0, demo, sources, active, candidate, rejected }),
      live: liveNow,
      sources: SOURCES.filter((s) => s === TIMETABLE_SOURCE || isOn(s)).map((source) => ({
        id: source.id,
        name: source.name,
        enabled: isOn(source),
        lastSuccessAt: stateOf(source)?.lastSuccessAt?.toISOString() ?? null,
      })),
      recent: (audit ?? []).map(auditDto),
      unreadable: (Object.keys(parts) as OverviewPart[]).filter((part) => parts[part] === null),
    } satisfies AdminOverviewDto);
  });
}
