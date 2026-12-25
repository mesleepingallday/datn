import type { Db } from '@vr/db';
import type { LlmClient } from '../assistant/llm';
import type { DemoClock } from '../clock';
import type { LiveBus } from '../live/bus';
import { loadMainLine } from '../live/main-line';
import type { LiveService } from '../live/service';
import type { FetchText } from './http';
import { syncNews, type NewsMode } from './news';
import type { Job, JobResult } from './runner';
import { TIMETABLE_SOURCE, type Source } from './sources';
import { syncTimetable } from './timetable';

/** The wait before a changed timetable is fetched again to confirm it, and between looks at the demo clock. */
const SOON_MS = 600_000;

type Warn = (message: string) => void;

/** One of `choices` from env. Unset is off, and so is anything unknown, with a warning. */
function parseChoice<T extends string>(name: string, raw: string | undefined, choices: readonly T[], warn: Warn): T | 'off' {
  const value = raw?.trim() ?? '';
  const choice = choices.find((c) => c === value);
  if (choice) return choice;
  if (value !== '' && value !== 'off') {
    const known = ['off', ...choices].map((c) => `"${c}"`).join(' or ');
    warn(`!!! WARNING: ${name}="${value}" is not ${known}; treated as off.`);
  }
  return 'off';
}

/** An `off|on` switch from env. */
export const parseSwitch = (name: string, raw: string | undefined, warn: Warn = console.warn): boolean =>
  parseChoice(name, raw, ['on'], warn) === 'on';

/** `INGEST_NEWS`: `shadow` does everything except publishing. */
export const parseNewsMode = (raw: string | undefined, warn: Warn = console.warn): NewsMode | 'off' =>
  parseChoice('INGEST_NEWS', raw, ['shadow', 'on'], warn);

/** The Gemini model that reads the news: `GEMINI_MODEL_NEWS`, else the one of the assistant. */
export const newsModel = (env: NodeJS.ProcessEnv): string | undefined => env.GEMINI_MODEL_NEWS?.trim() || env.GEMINI_MODEL;

/** Keeps the official timetable in sync. `now` is real time, never the demo clock. */
export function timetableJob(deps: {
  db: Db;
  fetchText: FetchText;
  now: () => Date;
  clock: DemoClock;
  live: LiveService;
}): Job {
  const { db, fetchText, now, clock, live } = deps;
  // A scenario is built on the timetable it started with.
  const skip = () => clock.demo;
  const skipped: JobResult = { skipped: true, againInMs: SOON_MS, detail: 'skipped' };
  return {
    source: TIMETABLE_SOURCE,
    async run() {
      if (skip()) return skipped;
      const { outcome, reason } = await syncTimetable({ db, fetchText, now, skip });
      if (outcome === 'skipped') return skipped; // a scenario started during the fetch
      if (outcome === 'rejected') throw new Error(`rejected: ${reason}`);
      if (outcome === 'applied') live.reloadStatics();
      return { detail: outcome, ...(outcome === 'candidate' ? { againInMs: SOON_MS } : {}) };
    },
  };
}

/** Publishes incidents on the North–South line from one news source. `now` is real time, never the demo clock. */
export function newsJob(deps: {
  source: Source;
  db: Db;
  fetchText: FetchText;
  llm: LlmClient;
  mode: NewsMode;
  now: () => Date;
  clock: DemoClock;
  live: LiveService;
  bus: LiveBus;
}): Job {
  const { source, db, fetchText, llm, mode, now, clock, live, bus } = deps;
  return {
    source,
    async run(stopping) {
      const network = await loadMainLine(db);
      const onPublished = async (at: Date) => {
        if (clock.demo) return; // a scenario is on: its viewers get only its own notices
        for (const notice of await live.notices(new Date(at.getTime() - 1), at)) bus.publish({ type: 'notice', notice });
      };
      const { counts } = await syncNews({ db, source, fetchText, llm, mode, now, ...network, onPublished, stopping });
      const detail = Object.entries(counts).map(([status, n]) => `${n} ${status}`).join(', ');
      return { detail: detail || 'nothing new' };
    },
  };
}
