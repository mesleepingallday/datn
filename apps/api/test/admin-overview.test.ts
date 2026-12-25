import type { AdminOverviewDto, AttentionDto } from '@vr/core';
import { adminAudit, createDb, insertRunEvents, insertVersion, migrate, recordAttempt, sources, timetableVersions, upsertSource, type Db } from '@vr/db';
import type { Hono } from 'hono';
import { inspect } from 'node:util';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { attention, type AttentionInput } from '../src/admin/overview';
import { createApp } from '../src/app';
import type { Auth } from '../src/auth/auth';
import { DemoClock } from '../src/clock';
import { createIngestRunner } from '../src/ingest/runner';
import { SOURCES, TIMETABLE_SOURCE } from '../src/ingest/sources';
import { createLiveService, type LiveService } from '../src/live/service';
import { signUpAndConfirm, testAuth } from './auth-helpers';
import { insertScript, liveDb, vn } from './live-fixtures';

const HOUR = 3_600_000;
/** SE3 is stopped by the incident; see `insertScript`. */
const NOW = vn('2026-12-11 09:20');
const ago = (hours: number) => new Date(NOW.getTime() - hours * HOUR);
const sourceOf = (id: string) => SOURCES.find((s) => s.id === id)!;
const [TIMETABLE, TUOITRE] = [TIMETABLE_SOURCE.id, 'tuoitre'];

async function signedIn(db: Db): Promise<{ auth: Auth; cookie: string }> {
  const { auth, mailer } = testAuth(db);
  return { auth, cookie: await signUpAndConfirm(createApp(db, { auth }), mailer, 'boss@example.com') };
}

type Setup = { on?: string[]; clock?: DemoClock; live?: (real: LiveService) => LiveService };

/** The overview at NOW, with ingestion on for the sources `on`. */
async function overview(db: Db, as: { auth: Auth; cookie: string }, { on = [TIMETABLE], clock = new DemoClock(null, () => NOW), live = (l) => l }: Setup = {}): Promise<AdminOverviewDto> {
  const realNow = () => NOW;
  const app: Hono = createApp(db, {
    auth: as.auth,
    clock,
    live: live(createLiveService(db, { now: () => clock.now(), clock })),
    ingest: createIngestRunner({ db, now: realNow, jobs: on.map((id) => ({ source: sourceOf(id), run: async () => {} })) }),
    clientIp: () => '127.0.0.1',
    trustProxyHops: 0,
    admin: { emails: ['boss@example.com'], realNow },
  });
  const res = await app.request('/admin/api/overview', { headers: { cookie: as.cookie } });
  expect(res.status).toBe(200);
  return (await res.json()) as AdminOverviewDto;
}

describe('attention', () => {
  const quiet: AttentionInput = { now: NOW, hasTimetable: true, demo: null, sources: [], active: null, candidate: null, rejected: null };
  const timetable = (over: Partial<AttentionInput['sources'][number]> = {}) => ({
    source: TIMETABLE_SOURCE,
    lastAttemptAt: ago(1),
    lastSuccessAt: ago(1),
    lastError: null,
    failures: 0,
    ...over,
  });
  const kinds = (input: Partial<AttentionInput>) => attention({ ...quiet, ...input }).map((a) => a.kind);

  it('has nothing to say when all is well', () => {
    expect(kinds({})).toEqual([]);
    expect(kinds({ sources: [timetable()] })).toEqual([]);
  });

  it('calls a source failing from its third failure in a row', () => {
    expect(kinds({ sources: [timetable({ failures: 2, lastError: 'x' })] })).toEqual([]);
    expect(kinds({ sources: [timetable({ failures: 3, lastError: 'x' })] })).toEqual(['source_failing']);
  });

  it('calls a source stale after more than 3 of its own periods', () => {
    const at = (ms: number, source = TIMETABLE_SOURCE) => kinds({ sources: [timetable({ source, lastSuccessAt: new Date(NOW.getTime() - ms) })] });
    expect(at(18 * HOUR)).toEqual([]);
    expect(at(18 * HOUR + 1)).toEqual(['source_stale']);
    expect(at(HOUR / 2, sourceOf(TUOITRE))).toEqual([]);
    expect(at(HOUR / 2 + 1, sourceOf(TUOITRE))).toEqual(['source_stale']);
    expect(kinds({ sources: [timetable({ lastSuccessAt: null })] })).toEqual([]);
  });

  it('calls a source failing or stale, never both', () => {
    expect(kinds({ sources: [timetable({ failures: 3, lastSuccessAt: ago(100) })] })).toEqual(['source_failing']);
    expect(kinds({ sources: [timetable({ failures: 2, lastSuccessAt: ago(100) })] })).toEqual(['source_stale']);
  });

  it('is silent about stale data, not about failures, while the demo clock is on', () => {
    const demo = { now: ago(100), since: ago(30) };
    expect(kinds({ demo, sources: [timetable({ lastSuccessAt: ago(29) })] })).toEqual(['demo_clock']);
    expect(kinds({ demo, sources: [timetable({ failures: 3 })] })).toEqual(['demo_clock', 'source_failing']);
  });

  it('reports a refused timetable only when it is the newest one seen', () => {
    const rejected = { lastSeenAt: ago(2), rejectReason: 'bad_format' };
    const [older, same, newer] = [ago(3), ago(2), ago(1)].map((lastSeenAt) => ({ lastSeenAt }));
    expect(kinds({ rejected })).toEqual(['timetable_rejected']);
    for (const other of ['active', 'candidate'] as const) {
      expect(kinds({ rejected, [other]: older }), other).toEqual(['timetable_rejected']);
      expect(kinds({ rejected, [other]: same }), other).toEqual([]);
      expect(kinds({ rejected, [other]: newer }), other).toEqual([]);
    }
    expect(kinds({ rejected, active: older!, candidate: newer! })).toEqual([]);
    expect(kinds({ rejected, active: newer!, candidate: older! })).toEqual([]);
    expect(kinds({ rejected, active: older!, candidate: older! })).toEqual(['timetable_rejected']);
  });

  it('does not call trains missing that could not be read', () => {
    expect(kinds({ hasTimetable: null })).toEqual([]);
    expect(kinds({ hasTimetable: false })).toEqual(['no_timetable']);
  });

  it('keeps the documented order', () => {
    const input: AttentionInput = {
      now: NOW,
      hasTimetable: false,
      demo: null,
      sources: [timetable({ lastSuccessAt: ago(19) }), timetable({ source: sourceOf(TUOITRE), failures: 3 })],
      active: null,
      candidate: null,
      rejected: { lastSeenAt: ago(2), rejectReason: null },
    };
    expect(attention(input).map((a) => a.kind)).toEqual(['no_timetable', 'source_failing', 'source_stale', 'timetable_rejected']);
    expect(attention({ ...input, demo: { now: NOW, since: NOW } }).map((a) => a.kind)).toEqual(['no_timetable', 'demo_clock', 'source_failing', 'timetable_rejected']);
  });
});

it('GET /admin/api/overview answers on an empty database', async () => {
  const db = await createDb('pglite:memory');
  await migrate(db);
  const body = await overview(db, await signedIn(db), { on: [] });
  expect(body).toMatchObject({
    attention: [{ kind: 'no_timetable' }],
    sources: [{ id: TIMETABLE, name: TIMETABLE_SOURCE.name, enabled: false, lastSuccessAt: null }],
    live: { onLine: 0, delayed: 0, stopped: 0, incidents: 0 },
    recent: [],
    unreadable: [], // empty is not unreadable
  });
  await db.$client.close();
}, 30_000);

describe('GET /admin/api/overview', () => {
  let db: Db;
  let as: { auth: Auth; cookie: string };
  const get = (setup?: Setup) => overview(db, as, setup);
  const attentionOf = async (setup?: Setup): Promise<AttentionDto[]> => (await get(setup)).attention;

  async function attempts(id: string, success: Date | null, failures = 0): Promise<void> {
    await upsertSource(db, sourceOf(id));
    if (success) await recordAttempt(db, id, success, null);
    for (let i = failures; i > 0; i--) await recordAttempt(db, id, ago(i), 'no answer');
  }
  const version = (id: string, status: 'active' | 'candidate' | 'rejected', at: Date) =>
    db.transaction((tx) => insertVersion(tx, { id, sourceId: TIMETABLE, contentHash: id, status, rejectReason: status === 'rejected' ? 'bad_format' : null, fetchedAt: at, lastSeenAt: at }));
  const demoClock = () => {
    const clock = new DemoClock(null, () => ago(30));
    clock.set(vn('2026-12-11 09:20'), 0);
    return clock;
  };

  beforeAll(async () => {
    db = await liveDb();
    await insertScript(db);
    await insertRunEvents(db, [
      { id: 'd1', trainCode: 'SE4', serviceDate: '2026-12-10', at: vn('2026-12-11 08:00'), kind: 'delay', delayMin: 20, scenarioId: 's' },
      { id: 'd2', trainCode: 'SE9', serviceDate: '2026-12-10', at: vn('2026-12-11 08:00'), kind: 'delay', delayMin: 30, scenarioId: 's' },
    ]);
    as = await signedIn(db);
  }, 30_000);

  beforeEach(async () => {
    await db.delete(timetableVersions);
    await db.delete(sources);
    await db.delete(adminAudit);
  });
  afterEach(() => vi.restoreAllMocks());

  it('is quiet when the data is fresh, and counts what is running', async () => {
    await attempts(TIMETABLE, ago(1));
    expect(await get()).toEqual({
      attention: [],
      live: { onLine: 3, delayed: 2, stopped: 1, incidents: 1 },
      sources: [{ id: TIMETABLE, name: TIMETABLE_SOURCE.name, enabled: true, lastSuccessAt: ago(1).toISOString() }],
      recent: [],
      unreadable: [],
    });
  });

  it('lists the other sources only when they are on', async () => {
    await attempts(TUOITRE, ago(0.1));
    expect((await get({ on: [] })).sources.map((s) => [s.id, s.enabled])).toEqual([[TIMETABLE, false]]);
    expect((await get({ on: [TUOITRE] })).sources).toEqual([
      { id: TIMETABLE, name: TIMETABLE_SOURCE.name, enabled: false, lastSuccessAt: null },
      { id: TUOITRE, name: 'Tuổi Trẻ', enabled: true, lastSuccessAt: ago(0.1).toISOString() },
    ]);
  });

  it('reports the demo clock: its time, and the real time it was set', async () => {
    const clock = demoClock();
    expect(await attentionOf({ clock })).toEqual([{ kind: 'demo_clock', demoNow: vn('2026-12-11 09:20').toISOString(), since: ago(30).toISOString() }]);
  });

  it('reports a source that failed 3 times in a row, not 2', async () => {
    await attempts(TIMETABLE, ago(4), 2);
    expect(await attentionOf()).toEqual([]);
    await recordAttempt(db, TIMETABLE, ago(0.5), 'HTTP 500');
    expect(await attentionOf()).toEqual([
      { kind: 'source_failing', sourceId: TIMETABLE, name: TIMETABLE_SOURCE.name, failures: 3, lastError: 'HTTP 500', lastAttemptAt: ago(0.5).toISOString() },
    ]);
  });

  it('reports data of 19 hours ago, not of 17, and not while the demo clock is on', async () => {
    await attempts(TIMETABLE, ago(17));
    expect(await attentionOf()).toEqual([]);
    await attempts(TIMETABLE, ago(19));
    expect(await attentionOf()).toEqual([{ kind: 'source_stale', sourceId: TIMETABLE, name: TIMETABLE_SOURCE.name, lastSuccessAt: ago(19).toISOString() }]);
    expect((await attentionOf({ clock: demoClock() })).map((a) => a.kind)).toEqual(['demo_clock']);
  });

  it('never reports a source that is off', async () => {
    await attempts(TIMETABLE, ago(100));
    await attempts(TUOITRE, ago(100), 5);
    expect(await attentionOf({ on: [] })).toEqual([]);
    expect((await attentionOf({ on: [TIMETABLE, TUOITRE] })).map((a) => a.kind)).toEqual(['source_failing', 'source_stale']);
  });

  it('reports a refused timetable that is newer than the one in use', async () => {
    await attempts(TIMETABLE, ago(1));
    await version('old', 'rejected', ago(5));
    expect(await attentionOf()).toEqual([{ kind: 'timetable_rejected', reason: 'bad_format', lastSeenAt: ago(5).toISOString() }]);
    await version('used', 'active', ago(4));
    expect(await attentionOf()).toEqual([]);
    await version('new', 'rejected', ago(3));
    expect(await attentionOf()).toEqual([{ kind: 'timetable_rejected', reason: 'bad_format', lastSeenAt: ago(3).toISOString() }]);
    await version('newest', 'candidate', ago(2));
    expect(await attentionOf()).toEqual([]);
  });

  it('gives the 5 latest actions, newest first', async () => {
    await db.insert(adminAudit).values(
      [1, 2, 3, 4, 5, 6].map((n) => ({
        at: ago(10 - n),
        actorId: 'boss',
        actorEmail: 'boss@example.com',
        action: 'account.ban',
        targetType: 'account',
        targetId: `u${n}`,
        targetLabel: 'ng•••@example.com',
        detail: { reason: `r${n}` },
      })),
    );
    const { recent } = await get();
    expect(recent.map((e) => e.detail.reason)).toEqual(['r6', 'r5', 'r4', 'r3', 'r2']);
    expect(recent[0]).toEqual({
      id: expect.any(Number),
      at: ago(4).toISOString(),
      actorEmail: 'boss@example.com',
      action: 'account.ban',
      target: { type: 'account', id: 'u6', label: 'ng•••@example.com' },
      detail: { reason: 'r6' },
    });
  });

  it.each([
    ['throws', async () => { throw new Error('no main line'); }],
    ['is refused', async () => ({ ok: false as const, code: 'X', message: 'x' })],
  ])('answers live: null, and the rest, when the snapshot %s', async (_how, snapshot) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await attempts(TIMETABLE, ago(19));
    const body = await get({ live: (real) => ({ ...real, snapshot }) });
    expect(body.live).toBeNull();
    expect(body.unreadable).toEqual(['live']);
    expect(body.attention.map((a) => a.kind)).toEqual(['source_stale']);
    expect(body.sources).toHaveLength(1);
    expect(log).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['admin_audit', ['audit']],
    ['timetable_versions', ['timetable']],
    ['sources', ['live', 'sources']], // incidents name the outlets that reported them
    ['trains', ['trains', 'live']],
  ])('answers with the other parts when %s cannot be read, and says so', async (table, unreadable) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await attempts(TIMETABLE, ago(19));
    await version('new', 'rejected', ago(3));
    await db.insert(adminAudit).values({ at: NOW, actorId: 'boss', actorEmail: 'boss@example.com', action: 'account.unban' });
    await db.$client.exec(`alter table ${table} rename to hidden`);
    try {
      const body = await get();
      expect(body.attention.map((a) => a.kind)).toEqual([
        ...(table === 'sources' ? [] : ['source_stale']),
        ...(table === 'timetable_versions' ? [] : ['timetable_rejected']),
      ]);
      expect(body.unreadable).toEqual(unreadable);
      expect(body.live === null).toBe(unreadable.includes('live'));
      expect(body.sources).toMatchObject([{ id: TIMETABLE, enabled: true }]);
      expect(body.recent).toHaveLength(table === 'admin_audit' ? 0 : 1);
      expect(log).toHaveBeenCalled();
      const logged = inspect(log.mock.calls, { depth: 10 });
      expect(logged).toMatch(/could not read \w+[^]*Failed query[^]*does not exist/);
      expect(logged).not.toContain('params:');
    } finally {
      await db.$client.exec(`alter table hidden rename to ${table}`);
    }
  });
});
