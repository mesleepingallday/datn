import type { Db } from '@vr/db';
import type { DemoClock } from '../clock';
import type { LiveService } from '../live/service';
import type { FetchText } from './http';
import type { Job, JobResult } from './runner';
import { TIMETABLE_SOURCE } from './sources';
import { syncTimetable } from './timetable';

/** The wait before a changed timetable is fetched again to confirm it, and between looks at the demo clock. */
const SOON_MS = 600_000;

/** An `off|on` switch from env. Unset is off, and so is anything unknown, with a warning. */
export function parseSwitch(name: string, raw: string | undefined, warn: (message: string) => void = console.warn): boolean {
  const value = raw?.trim() ?? '';
  if (value === 'on') return true;
  if (value !== '' && value !== 'off') warn(`!!! WARNING: ${name}="${value}" is not "off" or "on"; treated as off.`);
  return false;
}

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
