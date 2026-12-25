/**
 * Scenario controls (`/ops/*`), for the demo operator only.
 *
 * Step-only (plan, "Revisions after the design review"): the demo clock is
 * frozen during a scenario and `next` moves it to the next stored row
 * instant. Everything is derived from the DB and the saved clock, so a
 * restart between steps continues where it stopped.
 */
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { MAIN_LINE_ID, vnToday, type LocalDate, type NoticeDto } from '@vr/core';
import {
  deleteScenarioRows,
  insertIncident,
  insertIncidentUpdates,
  insertRunEvents,
  listNetworkLines,
  listTrains,
  storedScenarioId,
  visibleIncidents,
  visibleIncidentUpdates,
  visibleRunEvents,
  type Db,
} from '@vr/db';
import type { Hono } from 'hono';
import { z } from 'zod';
import { saveClock, type DemoClock } from '../clock';
import { ApiError } from '../http';
import type { LiveBus } from './bus';
import { placeableTrains } from './placeable';
import { buildScenario, isScenarioId, SCENARIO_IDS, type ScenarioStep } from './scenarios';
import type { LiveService } from './service';

export type OpsDeps = {
  db: Db;
  live: LiveService;
  clock: DemoClock;
  bus: LiveBus;
  /** `OPS_KEY`; unset or empty disables `/ops/*` (404). */
  opsKey: string | null | undefined;
  /** Real time, for the scenario's service date (never the demo clock). */
  realNow?: () => Date;
};

type StepDto = { at: string; titleVi: string; titleEn: string };

/** Far enough ahead to see every stored row. */
const ALL = new Date('9999-12-31T00:00:00Z');

const startBody = z.object({ id: z.string() });

const digest = (s: string) => createHash('sha256').update(s).digest();

/** Constant-time key check (hashing first makes the lengths equal). */
function keyMatches(given: string | undefined, key: string): boolean {
  return timingSafeEqual(digest(given ?? ''), digest(key));
}

const stepDto = (s: ScenarioStep): StepDto => ({ at: s.at.toISOString(), titleVi: s.titleVi, titleEn: s.titleEn });

export function registerOpsRoutes(app: Hono, deps: OpsDeps): void {
  const { db, live, clock, bus } = deps;
  const opsKey = deps.opsKey ?? '';
  const realNow = deps.realNow ?? (() => new Date());

  app.use('/ops/*', async (c, next) => {
    if (!opsKey) throw new ApiError(404, 'NOT_FOUND', 'Route not found');
    if (!keyMatches(c.req.header('x-ops-key'), opsKey)) throw new ApiError(401, 'UNAUTHORIZED', 'Wrong or missing x-ops-key');
    await next();
  });

  async function scenarioInput(serviceDate: LocalDate, nonce: string) {
    const [trains, lines] = await Promise.all([listTrains(db), listNetworkLines(db)]);
    const main = lines.find((l) => l.id === MAIN_LINE_ID);
    if (!main) throw new Error(`No rail line ${MAIN_LINE_ID} in the database`);
    return { trains: placeableTrains(trains, lines).filter((t) => t.lineId === MAIN_LINE_ID), line: main.stations, serviceDate, nonce };
  }

  /** Every distinct stored row instant, ascending. */
  async function storedInstants(): Promise<number[]> {
    const [incidents, updates, events] = await Promise.all([
      visibleIncidents(db, ALL),
      visibleIncidentUpdates(db, ALL),
      visibleRunEvents(db, ALL),
    ]);
    const all = new Set<number>([
      ...incidents.map((i) => i.announcedAt.getTime()),
      ...updates.map((u) => u.update.at.getTime()),
      ...events.map((e) => e.event.at.getTime()),
    ]);
    return [...all].sort((a, b) => a - b);
  }

  /**
   * The stored scenario's steps with titles: the builder is deterministic,
   * so it is rebuilt from the epoch's nonce and the stored service date.
   * Instants without a title (rows of no scenario) get a generic one.
   */
  async function storedSteps(epoch: string): Promise<{ at: Date; titleVi: string; titleEn: string }[]> {
    const instants = await storedInstants();
    const titles = new Map<number, ScenarioStep>();
    const scenarioId = SCENARIO_IDS.find((s) => epoch.startsWith(`${s}-`));
    if (scenarioId) {
      const nonce = epoch.slice(scenarioId.length + 1);
      const events = await visibleRunEvents(db, ALL);
      const serviceDate = events.find((e) => e.id.startsWith(epoch) && e.trainCode === 'SE1')?.serviceDate ?? events[0]?.serviceDate;
      if (serviceDate) {
        try {
          const sc = buildScenario(scenarioId, await scenarioInput(serviceDate, nonce));
          for (const s of sc.steps) titles.set(s.at.getTime(), s);
        } catch {
          // Titles are a convenience: fall through to the generic ones.
        }
      }
    }
    return instants.map((t) => titles.get(t) ?? { at: new Date(t), titleVi: 'Bước kịch bản', titleEn: 'Scenario step' });
  }

  async function resetRows(): Promise<void> {
    // Every stored scenario, so a start after a crash leaves no older run behind.
    for (let id = await storedScenarioId(db); id; id = await storedScenarioId(db)) await deleteScenarioRows(db, id);
  }

  async function publishClock(): Promise<void> {
    bus.publish({ type: 'clock', clock: await live.clock() });
  }

  app.post('/ops/scenario/start', async (c) => {
    const parsed = startBody.safeParse(await c.req.json().catch(() => undefined));
    if (!parsed.success) throw new ApiError(400, 'INVALID_BODY', 'Body must be { id }');
    const { id } = parsed.data;
    if (!isScenarioId(id)) throw new ApiError(400, 'UNKNOWN_SCENARIO', `Unknown scenario ${id}; known: ${SCENARIO_IDS.join(', ')}`);

    const nonce = randomUUID().replace(/-/g, '').slice(0, 8);
    const sc = buildScenario(id, await scenarioInput(vnToday(realNow()), nonce));
    // Only now: a start that fails leaves the running scenario.
    await resetRows();
    for (const incident of sc.incidents) await insertIncident(db, incident);
    await insertIncidentUpdates(db, sc.updates);
    await insertRunEvents(db, sc.events);

    clock.set(sc.clockStart, 0);
    await saveClock(db, clock);
    await publishClock();
    return c.json({ epoch: sc.epoch, clockStart: sc.clockStart.toISOString(), steps: sc.steps.map(stepDto) });
  });

  app.post('/ops/scenario/next', async (c) => {
    const epoch = await storedScenarioId(db);
    if (!epoch) throw new ApiError(409, 'NO_SCENARIO', 'No scenario is running; start one first');
    const prev = clock.now();
    const steps = await storedSteps(epoch);
    const step = steps.find((s) => s.at.getTime() > prev.getTime());
    if (!step) throw new ApiError(409, 'SCENARIO_DONE', 'The scenario has no step left; reset or start again');

    clock.set(step.at, 0);
    await saveClock(db, clock);
    const notices: NoticeDto[] = await live.notices(prev, step.at);
    for (const notice of notices) bus.publish({ type: 'notice', notice });
    await publishClock();
    return c.json({ now: step.at.toISOString(), step: stepDto(step), notices });
  });

  app.post('/ops/scenario/reset', async (c) => {
    await resetRows();
    clock.clear();
    await saveClock(db, clock);
    await publishClock();
    return c.json({ ok: true, now: clock.now().toISOString() });
  });

  app.get('/ops/scenario/status', async (c) => {
    const epoch = await storedScenarioId(db);
    const now = clock.now();
    const steps = epoch ? await storedSteps(epoch) : [];
    return c.json({
      epoch: epoch ?? '',
      now: now.toISOString(),
      demo: clock.demo,
      speed: clock.speed,
      past: steps.filter((s) => s.at.getTime() <= now.getTime()).map(stepDto),
      remaining: steps.filter((s) => s.at.getTime() > now.getTime()).map(stepDto),
    });
  });
}
