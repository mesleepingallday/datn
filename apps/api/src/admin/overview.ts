/** `GET /admin/api/overview`: what needs attention, what is running, how fresh the data is (admin spec, section 5). */
import type { AdminOverviewDto, AttentionDto } from '@vr/core';
import { latestVersion, listAudit, listSourceStates, listTrains, type SourceState, type TimetableVersion } from '@vr/db';
import type { Hono } from 'hono';
import { SOURCES, TIMETABLE_SOURCE, type Source } from '../ingest/sources';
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
  hasTimetable: boolean;
  /** The time the demo clock shows and the real time it was set; null while it is off. */
  demo: { now: Date; since: Date } | null;
  /** Those that are on and have a stored state. */
  sources: ({ source: Source } & Pick<SourceState, 'lastAttemptAt' | 'lastSuccessAt' | 'lastError' | 'failures'>)[];
  /** The timetable in use, and the latest one refused. */
  active: Pick<TimetableVersion, 'lastSeenAt'> | null;
  rejected: Pick<TimetableVersion, 'lastSeenAt' | 'rejectReason'> | null;
};

/** What the operator should deal with, in the order of `AttentionDto`. */
export function attention({ now, hasTimetable, demo, sources, active, rejected }: AttentionInput): AttentionDto[] {
  const found: AttentionDto[] = [];
  if (!hasTimetable) found.push({ kind: 'no_timetable' });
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

  if (rejected && (!active || rejected.lastSeenAt > active.lastSeenAt)) {
    found.push({ kind: 'timetable_rejected', reason: rejected.rejectReason, lastSeenAt: rejected.lastSeenAt.toISOString() });
  }
  return found;
}

/** One part of the page. If it cannot be read, the others still are. */
async function part<T, F>(name: string, read: () => Promise<T>, fallback: F): Promise<T | F> {
  try {
    return await read();
  } catch (err) {
    console.error(`Admin overview: could not read ${name}`, err);
    return fallback;
  }
}

export function registerOverviewRoute(app: Hono, deps: Pick<AdminDeps, 'db' | 'realNow' | 'live' | 'clock' | 'ingest'>): void {
  const { db, realNow, live, clock, ingest } = deps;

  async function running(): Promise<AdminOverviewDto['live']> {
    const r = await live.snapshot();
    if (!r.ok) throw new Error(`${r.code}: ${r.message}`);
    const { runs, incidents } = r.value;
    const count = (status: 'delayed' | 'stopped') => runs.filter((run) => run.status === status).length;
    return { onLine: runs.length, delayed: count('delayed'), stopped: count('stopped'), incidents: incidents.length };
  }

  app.get('/admin/api/overview', async (c) => {
    const version = (status: 'active' | 'rejected') => latestVersion(db, TIMETABLE_SOURCE.id, status);
    const [hasTimetable, states, versions, liveNow, recent] = await Promise.all([
      // A timetable that cannot be read is not usable either.
      part('the trains', async () => (await listTrains(db)).length > 0, false),
      part('the sources', () => listSourceStates(db), []),
      part('the timetable versions', () => Promise.all([version('active'), version('rejected')]), [null, null] as const),
      part('the live status', running, null),
      part('the audit log', async () => (await listAudit(db, { limit: RECENT })).map(auditDto), []),
    ]);

    const [active, rejected] = versions;
    const isOn = (source: Source) => (ingest?.info(source.id) ?? null) !== null;
    const stateOf = (source: Source) => states.find((s) => s.id === source.id);
    const demo = clock?.state ? { now: clock.now(), since: clock.state.anchorReal } : null;
    const sources = SOURCES.filter(isOn).flatMap((source) => {
      const state = stateOf(source);
      return state ? [{ ...state, source }] : [];
    });
    return c.json({
      attention: attention({ now: realNow(), hasTimetable, demo, sources, active, rejected }),
      live: liveNow,
      sources: SOURCES.filter((s) => s === TIMETABLE_SOURCE || isOn(s)).map((source) => ({
        id: source.id,
        name: source.name,
        enabled: isOn(source),
        lastSuccessAt: stateOf(source)?.lastSuccessAt?.toISOString() ?? null,
      })),
      recent,
    } satisfies AdminOverviewDto);
  });
}
