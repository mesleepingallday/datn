import { listSourceStates, recordAttempt, upsertSource, type Db, type SourceState } from '@vr/db';
import type { Source } from './sources';

/** What a run that did not fail has to say. */
export type JobResult = {
  /** Wait this long before the next run, instead of the source's period. */
  againInMs?: number;
  /** The source was not contacted: this is no attempt, neither good nor bad. */
  skipped?: true;
  /** One word on the outcome, for the operator. */
  detail?: string;
};

/** One source's work. `run` throws when it failed. A long one should end early once `stopping()` is true. */
export type Job = { source: Source; run(stopping: () => boolean): Promise<JobResult | void> };

export type IngestRunner = {
  start(): void;
  /** Tells the running job to stop and waits for it; those still queued are dropped. */
  stop(): Promise<void>;
  /** Runs the source, or joins its run in progress. Rejects if the run failed. */
  runNow(sourceId: string): Promise<void>;
  /** The schedule and last outcome of a source with a job; null for any other. */
  info(sourceId: string): { nextRunAt: Date | null; detail: string | null } | null;
};

const HOUR = 3_600_000;
/** setTimeout fires at once for anything longer. */
const MAX_TIMEOUT = 2 ** 31 - 1;

/** How long to wait before the next run. The wait doubles with each failure in a row. */
export function nextDelayMs(
  state: Pick<SourceState, 'lastAttemptAt' | 'failures'>,
  everyMs: number,
  now: Date,
): number {
  if (!state.lastAttemptAt) return 0;
  const wait = Math.min(everyMs * 2 ** state.failures, Math.max(HOUR, everyMs));
  // An attempt in the future (the machine's clock was moved back) counts as just made.
  const elapsed = Math.max(0, now.getTime() - state.lastAttemptAt.getTime());
  return Math.max(0, wait - elapsed);
}

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

type Entry = {
  job: Job;
  timer: NodeJS.Timeout | undefined;
  nextRunAt: Date | null;
  detail: string | null;
  /** The run that is queued or in progress. */
  current: Promise<void> | null;
};

/**
 * Runs each job on its source's period, one at a time. Joining runs of one
 * source matters: two in a row would let a timetable confirm itself at once.
 */
export function createIngestRunner(deps: { db: Db; jobs: Job[]; now: () => Date }): IngestRunner {
  const { db, now } = deps;
  const entries = new Map<string, Entry>(
    deps.jobs.map((job) => [job.source.id, { job, timer: undefined, nextRunAt: null, detail: null, current: null }]),
  );
  let stopped = false;
  let tail: Promise<void> = Promise.resolve();

  function enqueue(task: () => Promise<void>): Promise<void> {
    const done = tail.then(() => {
      if (stopped) throw new Error('Ingestion is stopped');
      return task();
    });
    tail = done.catch(() => {});
    return done;
  }

  function arm(entry: Entry, ms: number): void {
    clearTimeout(entry.timer);
    entry.nextRunAt = new Date(now().getTime() + ms);
    const sleep = (left: number) => {
      if (stopped) return;
      entry.timer = setTimeout(
        // A failed run is in the source's state already.
        () => (left > MAX_TIMEOUT ? sleep(left - MAX_TIMEOUT) : void request(entry).catch(() => {})),
        Math.min(left, MAX_TIMEOUT),
      );
    };
    sleep(ms);
  }

  /** The wait that follows from the stored state, after `update` changed it. */
  async function delayAfter({ source }: Job, update: () => Promise<void>): Promise<number> {
    try {
      await update();
      const state = (await listSourceStates(db)).find((s) => s.id === source.id);
      if (state) return nextDelayMs(state, source.everyMs, now());
    } catch (err) {
      console.error(`Ingestion: could not store the state of ${source.id}`, err);
    }
    // Not from an outdated state: that could mean "run now", again and again.
    return source.everyMs;
  }

  async function execute(entry: Entry): Promise<void> {
    const { job } = entry;
    const { id, everyMs } = job.source;
    let result: JobResult = {};
    let failure: { error: unknown } | null = null;
    try {
      result = (await job.run(() => stopped)) ?? {};
    } catch (error) {
      failure = { error };
    }
    entry.detail = result.detail ?? null;
    if (result.skipped) return arm(entry, result.againInMs ?? everyMs);

    const wait = await delayAfter(job, async () => {
      await upsertSource(db, job.source);
      await recordAttempt(db, id, now(), failure && messageOf(failure.error));
    });
    arm(entry, result.againInMs ?? wait);
    if (failure) throw failure.error;
  }

  function request(entry: Entry): Promise<void> {
    entry.current ??= enqueue(() => execute(entry)).finally(() => {
      entry.current = null;
    });
    return entry.current;
  }

  return {
    start() {
      for (const entry of entries.values()) {
        enqueue(async () => {
          const { job } = entry;
          arm(entry, await delayAfter(job, () => upsertSource(db, job.source)));
        }).catch(() => {});
      }
    },

    async stop() {
      stopped = true;
      for (const entry of entries.values()) clearTimeout(entry.timer);
      await tail;
    },

    async runNow(sourceId) {
      const entry = entries.get(sourceId);
      if (!entry) throw new Error(`No ingestion job for source ${sourceId}`);
      await request(entry);
    },

    info(sourceId) {
      const entry = entries.get(sourceId);
      return entry ? { nextRunAt: entry.nextRunAt, detail: entry.detail } : null;
    },
  };
}
