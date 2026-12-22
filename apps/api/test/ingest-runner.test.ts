import { createDb, listSourceStates, migrate, recordAttempt, upsertSource, type Db } from '@vr/db';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createIngestRunner, nextDelayMs, type IngestRunner, type Job, type JobResult } from '../src/ingest/runner';
import type { Source } from '../src/ingest/sources';

const MIN = 60_000;
const HOUR = 60 * MIN;
const now = new Date('2026-12-22T03:00:00Z');

describe('nextDelayMs', () => {
  const after = (failures: number, lastAttemptAt: Date | null = now) => ({ failures, lastAttemptAt });

  it('runs a source at once when it was never tried', () => {
    expect(nextDelayMs(after(0, null), 10 * MIN, now)).toBe(0);
  });

  it('waits one period after a run, less the time that already passed', () => {
    expect(nextDelayMs(after(0), 10 * MIN, now)).toBe(10 * MIN);
    expect(nextDelayMs(after(0, new Date(+now - 4 * MIN)), 10 * MIN, now)).toBe(6 * MIN);
    expect(nextDelayMs(after(0, new Date(+now - 5 * HOUR)), 10 * MIN, now)).toBe(0);
  });

  it('doubles the wait per failure, up to the larger of 1 hour and the period', () => {
    expect(nextDelayMs(after(1), 10 * MIN, now)).toBe(20 * MIN);
    expect(nextDelayMs(after(10), 10 * MIN, now)).toBe(60 * MIN);
    expect(nextDelayMs(after(5000), 10 * MIN, now)).toBe(60 * MIN);
    expect(nextDelayMs(after(10), 6 * HOUR, now)).toBe(6 * HOUR);
  });

  it('does not wait longer because the last attempt is in the future', () => {
    expect(nextDelayMs(after(0, new Date(+now + 1000 * HOUR)), 10 * MIN, now)).toBe(10 * MIN);
  });
});

const source = (id: string, everyMs = 10 * MIN): Source => ({
  id,
  name: id,
  kind: 'rss',
  url: `https://${id}.test/`,
  hosts: [`${id}.test`],
  everyMs,
});

describe('createIngestRunner', () => {
  let db: Db;
  let runner: IngestRunner;
  let lastArmed: Date | null;

  const make = (...jobs: Job[]) => (runner = createIngestRunner({ db, jobs, now: () => new Date() }));
  const state = async (id: string) => (await listSourceStates(db)).find((s) => s.id === id);

  /** Lets real I/O go on, with the fake clock standing still, until `check` holds. */
  async function until(check: () => boolean): Promise<void> {
    for (let i = 0; i < 5000 && !check(); i++) await tick();
    expect(check()).toBe(true);
  }
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  /** Waits until source a is scheduled anew. PGlite has timers of its own, so counting timers would not do. */
  async function armed(): Promise<void> {
    await until(() => runner.info('a')!.nextRunAt !== lastArmed);
    lastArmed = runner.info('a')!.nextRunAt;
  }

  /** A job whose runs are ended by the test. */
  function manualJob(id: string, log: string[]) {
    const ends: { resolve: (r?: JobResult) => void; reject: (e: Error) => void }[] = [];
    const job: Job = {
      source: source(id),
      run: () => {
        log.push(`${id} start`);
        return new Promise<JobResult | void>((resolve, reject) => ends.push({ resolve, reject })).finally(() => {
          log.push(`${id} end`);
        });
      },
    };
    return { job, ends };
  }

  beforeEach(async () => {
    lastArmed = null;
    db = await createDb('pglite:memory');
    await migrate(db);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now });
  }, 30_000);

  afterEach(async () => {
    await runner.stop();
    vi.useRealTimers();
    vi.restoreAllMocks();
    await db.$client.close();
  });

  it('adds the source rows, runs a new source at once and then every period', async () => {
    const run = vi.fn(async () => {});
    make({ source: source('a'), run }).start();
    await armed();
    expect(await state('a')).toMatchObject({ name: 'a', lastAttemptAt: null });

    vi.advanceTimersByTime(0);
    await until(() => run.mock.calls.length === 1);
    await armed();
    expect(await state('a')).toMatchObject({ lastSuccessAt: now, failures: 0 });
    expect(runner.info('a')?.nextRunAt).toEqual(new Date(+now + 10 * MIN));

    vi.advanceTimersByTime(10 * MIN - 1);
    expect(run).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    await until(() => run.mock.calls.length === 2);
  });

  it('continues the wait of an earlier process', async () => {
    await upsertSource(db, source('a'));
    await recordAttempt(db, 'a', new Date(+now - 4 * MIN), null);
    make({ source: source('a'), run: async () => {} }).start();
    await armed();
    expect(runner.info('a')?.nextRunAt).toEqual(new Date(+now + 6 * MIN));
  });

  it('counts failures and schedules the source again, later', async () => {
    const run = vi.fn(async () => {
      throw new Error('site down');
    });
    make({ source: source('a'), run }).start();
    await armed();
    vi.advanceTimersByTime(0);
    await until(() => run.mock.calls.length === 1);
    await armed();
    expect(await state('a')).toMatchObject({ failures: 1, lastError: 'site down', lastSuccessAt: null });

    vi.advanceTimersByTime(20 * MIN);
    await until(() => run.mock.calls.length === 2);
    await armed();
    expect(await state('a')).toMatchObject({ failures: 2 });
    expect(runner.info('a')?.nextRunAt).toEqual(new Date(Date.now() + 40 * MIN));
  });

  it('never runs two jobs at the same time', async () => {
    const log: string[] = [];
    const a = manualJob('a', log);
    const b = manualJob('b', log);
    make(a.job, b.job);
    const both = [runner.runNow('a'), runner.runNow('b')];
    await until(() => a.ends.length === 1);
    expect(b.ends).toHaveLength(0);
    a.ends[0]!.resolve();
    await until(() => b.ends.length === 1);
    b.ends[0]!.resolve();
    await Promise.all(both);
    expect(log).toEqual(['a start', 'a end', 'b start', 'b end']);
  });

  it('joins the run of the same source that is already waiting or running', async () => {
    const log: string[] = [];
    const a = manualJob('a', log);
    make(a.job);
    const both = [runner.runNow('a'), runner.runNow('a')];
    await until(() => a.ends.length === 1);
    a.ends[0]!.resolve({ detail: 'fine' });
    await Promise.all(both);
    expect(log).toEqual(['a start', 'a end']);
    expect(runner.info('a')?.detail).toBe('fine');
  });

  it('uses againInMs for the next wait', async () => {
    const run = vi.fn(async () => ({ againInMs: 5 * MIN }));
    make({ source: source('a', 6 * HOUR), run });
    await runner.runNow('a');
    expect(runner.info('a')?.nextRunAt).toEqual(new Date(+now + 5 * MIN));
    vi.advanceTimersByTime(5 * MIN);
    await until(() => run.mock.calls.length === 2);
  });

  it('does not count a skipped run as an attempt, and does not spin', async () => {
    await upsertSource(db, source('a'));
    make({ source: source('a'), run: async () => ({ skipped: true, againInMs: 5 * MIN }) });
    await runner.runNow('a');
    expect(await state('a')).toMatchObject({ lastAttemptAt: null, lastSuccessAt: null });
    expect(runner.info('a')?.nextRunAt).toEqual(new Date(+now + 5 * MIN));
  });

  it('waits longer than setTimeout can', async () => {
    const run = vi.fn(async () => ({ againInMs: 60 * 24 * HOUR }));
    make({ source: source('a'), run });
    await runner.runNow('a');
    vi.advanceTimersByTime(59 * 24 * HOUR);
    await tick();
    expect(run).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(24 * HOUR);
    await until(() => run.mock.calls.length === 2);
  });

  it('runNow rejects when the job failed, after recording it', async () => {
    make({
      source: source('a'),
      run: async () => {
        throw new Error('site down');
      },
    });
    await expect(runner.runNow('a')).rejects.toThrow('site down');
    expect(await state('a')).toMatchObject({ failures: 1, lastError: 'site down' });
    expect(runner.info('a')?.nextRunAt).toEqual(new Date(+now + 20 * MIN));
    await expect(runner.runNow('nope')).rejects.toThrow('nope');
  });

  it('keeps the schedule when the attempt cannot be recorded', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    make({ source: source('a'), run: async () => {} });
    vi.spyOn(db, 'update').mockImplementation(() => {
      throw new Error('db is gone');
    });
    await runner.runNow('a');
    expect(log).toHaveBeenCalledTimes(1);
    expect(runner.info('a')?.nextRunAt).toEqual(new Date(+now + 10 * MIN));
  });

  it('stop waits for the running job, drops the queued one and runs nothing later', async () => {
    const log: string[] = [];
    const a = manualJob('a', log);
    const b = manualJob('b', log);
    make(a.job, b.job);
    const first = runner.runNow('a');
    const second = runner.runNow('b').catch((e: Error) => e.message);
    await until(() => a.ends.length === 1);

    let stopped = false;
    const stop = runner.stop().then(() => (stopped = true));
    await tick();
    expect(stopped).toBe(false);
    a.ends[0]!.resolve();
    await stop;
    await first;
    expect(await second).toMatch(/stopped/);
    expect(log).toEqual(['a start', 'a end']);
    expect(await state('a')).toMatchObject({ lastSuccessAt: now });
    vi.advanceTimersByTime(24 * HOUR);
    await tick();
    expect(log).toHaveLength(2);
  });

  it('tells the running job that it is stopping', async () => {
    let stopping: (() => boolean) | undefined;
    let end = () => {};
    make({
      source: source('a'),
      run: (isStopping) => {
        stopping = isStopping;
        return new Promise<void>((resolve) => (end = resolve));
      },
    });
    const running = runner.runNow('a');
    await until(() => stopping !== undefined);
    expect(stopping!()).toBe(false);
    const stop = runner.stop();
    expect(stopping!()).toBe(true);
    end();
    await Promise.all([running, stop]);
  });
});
