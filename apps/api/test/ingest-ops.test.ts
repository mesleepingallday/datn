// Timetable job, /data/status and /ops/ingest/*, on the curated timetable, in memory only.
import { readFileSync } from 'node:fs';
import { createDb, listSourceStates, listTrains, migrate, seedDataset, upsertSource, validateDataset, type Db } from '@vr/db';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { DemoClock } from '../src/clock';
import type { FetchText } from '../src/ingest/http';
import { parseSwitch, timetableJob } from '../src/ingest/jobs';
import { createIngestRunner, type IngestRunner } from '../src/ingest/runner';
import { SOURCES } from '../src/ingest/sources';
import { createLiveService, type LiveService } from '../src/live/service';

const read = (path: string) => readFileSync(new URL(`../../../data/${path}`, import.meta.url), 'utf8');
const official = { L: read('raw/giotaugiave/banggiotau-L.json'), C: read('raw/giotaugiave/banggiotau-C.json') };
const dataset = validateDataset(JSON.parse(read('curated/stations.json')), JSON.parse(read('curated/trains.json')));
if (!dataset.ok) throw new Error(dataset.errors.join('\n'));
const curated = dataset.data;

/** SE1 calls at Huế at another time. */
const changed = (() => {
  const table = JSON.parse(official.L);
  table.rows.find((r: any) => r.maGa === 'HUE').gioTaus.SE1.gioDi = '10:59:00';
  return { ...official, L: JSON.stringify(table) };
})();

const KEY = 'test-ops-key';
const MIN = 60_000;

let db: Db;
let at: Date;
let tables: { L: string; C: string };
let clock: DemoClock;
let live: LiveService;
let runner: IngestRunner;
let app: ReturnType<typeof createApp>;
const fetchText = vi.fn<FetchText>(async (url) => (url.endsWith('/L') ? tables.L : tables.C));

async function call(method: string, path: string, body?: unknown, key: string | null = KEY, on = app) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (key !== null) headers['x-ops-key'] = key;
  const res = await on.request(path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: res.status, body: (await res.json()) as any };
}
const run = () => call('POST', '/ops/ingest/run', { source: 'giotaugiave' });

beforeEach(async () => {
  db = await createDb('pglite:memory');
  await migrate(db);
  await seedDataset(db, curated);
  at = new Date('2026-12-22T03:00:00Z');
  tables = official;
  fetchText.mockClear();
  clock = new DemoClock();
  live = createLiveService(db, { now: () => clock.now(), clock });
  const now = () => at;
  runner = createIngestRunner({ db, now, jobs: [timetableJob({ db, fetchText, now, clock, live })] });
  app = createApp(db, { clock, live, ingest: runner, opsKey: KEY });
}, 30_000);

afterEach(async () => {
  await runner.stop();
  await db.$client.close();
});

describe('timetable job', () => {
  it('confirms a change after 10 minutes and shows it in the live data', async () => {
    const hue = async () => {
      const r = await live.trainLive('SE1');
      return r.ok ? r.value.stops.find((s) => s.stationCode === 'HUE')!.scheduledAt.slice(11, 16) : r.code;
    };
    await run();
    tables = changed;
    expect(await hue()).not.toBe('03:59');

    const first = await run();
    expect(first.body).toMatchObject({ detail: 'candidate', failures: 0, lastSuccessAt: at.toISOString() });
    expect(first.body.nextRunAt).toBe(new Date(+at + 10 * MIN).toISOString());
    expect(await hue()).not.toBe('03:59');

    const second = await run();
    expect(second.body).toMatchObject({ detail: 'applied' });
    expect(second.body.nextRunAt).toBe(new Date(+at + 360 * MIN).toISOString());
    expect(await hue()).toBe('03:59');
  });

  it('reports a rejected timetable as a failure', async () => {
    tables = { L: '<html>', C: '<html>' };
    const r = await run();
    expect(r).toMatchObject({ status: 502, body: { error: { code: 'INGEST_FAILED', message: 'rejected: bad_format' } } });
    expect((await listSourceStates(db))[0]).toMatchObject({
      failures: 1,
      lastError: 'rejected: bad_format',
      lastSuccessAt: null,
    });
    const status = await call('GET', '/ops/ingest/status');
    expect(status.body.timetable).toMatchObject({ active: null, candidate: null, rejected: { rejectReason: 'bad_format' } });
  });

  it('fetches nothing while the demo clock is on', async () => {
    clock.set(new Date('2026-12-01T00:00:00Z'), 0);
    const r = await run();
    expect(r).toMatchObject({ status: 200, body: { detail: 'skipped', lastAttemptAt: null } });
    expect(r.body.nextRunAt).toBe(new Date(+at + 10 * MIN).toISOString());
    expect(fetchText).not.toHaveBeenCalled();
  });

  it('changes nothing when a scenario starts during the confirming fetch', async () => {
    await run();
    tables = changed;
    expect((await run()).body.detail).toBe('candidate');
    const before = { trains: await listTrains(db), status: (await call('GET', '/ops/ingest/status')).body.timetable };
    const candidateAt = at.toISOString();

    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    let fetching = () => {};
    const started = new Promise<void>((resolve) => (fetching = resolve));
    fetchText.mockImplementationOnce(async () => {
      fetching();
      await held;
      return changed.L;
    });
    at = new Date(+at + 10 * MIN);
    const confirming = run();
    await started;
    clock.set(new Date('2026-12-01T00:00:00Z'), 0);
    release();

    expect(await confirming).toMatchObject({ status: 200, body: { detail: 'skipped', lastAttemptAt: candidateAt } });
    expect(await listTrains(db)).toEqual(before.trains);
    expect((await call('GET', '/ops/ingest/status')).body.timetable).toEqual(before.status);
  });
});

describe('LiveService.reloadStatics', () => {
  it('does not let an older load come back', async () => {
    const older = live.network();
    await seedDataset(db, {
      ...curated,
      stations: curated.stations.map((s) => (s.code === 'HUE' ? { ...s, nameVi: 'Huế mới' } : s)),
    });
    live.reloadStatics();
    const newer = live.network();
    await older;
    const names = [await newer, await live.network()].map((n) => n.line.find((s) => s.code === 'HUE')!.nameVi);
    expect(names).toEqual(['Huế mới', 'Huế mới']);
  });
});

describe('GET /data/status', () => {
  const status = (on = app) => call('GET', '/data/status', undefined, null, on);

  it('works without ingestion', async () => {
    expect(await status(createApp(db))).toEqual({ status: 200, body: { sources: [], timetable: null } });
  });

  it('gives when the data was last seen, and when it changed', async () => {
    await run();
    const seen = at.toISOString();
    expect((await status()).body).toEqual({
      sources: [{ id: 'giotaugiave', name: 'Giờ tàu, giá vé (ĐSVN)', kind: 'timetable', lastSuccessAt: seen }],
      timetable: { lastSeenAt: seen, changedAt: null },
    });

    tables = changed;
    at = new Date(+at + 60 * MIN);
    const changedAt = at.toISOString();
    await run();
    at = new Date(+at + 10 * MIN);
    await run();
    expect((await status()).body.timetable).toEqual({ lastSeenAt: at.toISOString(), changedAt });
  });

  it('lists the news sources only when their news is published', async () => {
    await upsertSource(db, SOURCES.find((s) => s.id === 'tuoitre')!);
    await run();
    const ids = async (on: ReturnType<typeof createApp>) => (await status(on)).body.sources.map((s: { id: string }) => s.id).sort();
    expect(await ids(createApp(db))).toEqual(['giotaugiave']);
    expect(await ids(createApp(db, { publishesNews: true }))).toEqual(['giotaugiave', 'tuoitre']);
  });

  it('does not show errors', async () => {
    fetchText.mockRejectedValueOnce(new Error('secret trouble'));
    expect((await run()).status).toBe(502);
    const { body } = await status();
    expect(body.sources).toHaveLength(1);
    expect(JSON.stringify(body)).not.toMatch(/lastError|failures|secret trouble|https?:/);
  });
});

describe('/ops/ingest', () => {
  it('needs the operator key', async () => {
    expect((await call('GET', '/ops/ingest/status', undefined, null)).status).toBe(401);
    expect((await call('POST', '/ops/ingest/run', { source: 'giotaugiave' }, 'wrong')).status).toBe(401);
    expect((await call('GET', '/ops/ingest/status', undefined, KEY, createApp(db))).status).toBe(404);
    expect(fetchText).not.toHaveBeenCalled();
  });

  it('refuses a bad body, an unknown source and a disabled one', async () => {
    expect(await call('POST', '/ops/ingest/run', {})).toMatchObject({ status: 400, body: { error: { code: 'INVALID_BODY' } } });
    expect(await call('POST', '/ops/ingest/run')).toMatchObject({ status: 400, body: { error: { code: 'INVALID_BODY' } } });
    expect(await call('POST', '/ops/ingest/run', { source: 'nope' })).toMatchObject({
      status: 400,
      body: { error: { code: 'UNKNOWN_SOURCE' } },
    });
    expect(await call('POST', '/ops/ingest/run', { source: 'tuoitre' })).toMatchObject({
      status: 409,
      body: { error: { code: 'SOURCE_DISABLED' } },
    });
  });

  it('answers without a runner', async () => {
    const bare = createApp(db, { opsKey: KEY });
    expect((await call('GET', '/ops/ingest/status', undefined, KEY, bare)).body.sources).toEqual([]);
    expect(await call('POST', '/ops/ingest/run', { source: 'giotaugiave' }, KEY, bare)).toMatchObject({
      status: 409,
      body: { error: { code: 'SOURCE_DISABLED' } },
    });
  });

  it('shows every source and the timetable versions, without the raw data', async () => {
    await run();
    tables = changed;
    await run();
    const { body } = await call('GET', '/ops/ingest/status');
    expect(body.sources.map((s: any) => [s.id, s.enabled])).toEqual([
      ['giotaugiave', true],
      ['tuoitre', false],
      ['vnexpress', false],
      ['baochinhphu', false],
      ['vr', false],
    ]);
    expect(body.sources[0]).toMatchObject({ lastError: null, failures: 0, detail: 'candidate' });
    expect(body.sources[1]).toMatchObject({ lastAttemptAt: null, nextRunAt: null });
    expect(body.timetable).toMatchObject({
      active: { status: 'active', diff: null, lastSeenAt: at.toISOString() },
      candidate: { status: 'candidate', diff: { changed: [{ trainCode: 'SE1' }] } },
      rejected: null,
    });
    expect(body.timetable.active).not.toHaveProperty('raw');
  });
});

describe('parseSwitch', () => {
  it('is on only for "on", and warns about anything unknown', () => {
    const warn = vi.fn();
    expect([undefined, '', ' ', 'off', 'on'].map((v) => parseSwitch('X', v, warn))).toEqual([false, false, false, false, true]);
    expect(warn).not.toHaveBeenCalled();
    expect(parseSwitch('X', 'true', warn)).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
