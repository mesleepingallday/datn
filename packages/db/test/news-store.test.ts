import type { IncidentKind, IncidentStage } from '@vr/core';
import { eq, inArray } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createDb,
  incidents,
  incidentUpdates,
  insertIncident,
  insertRunEvents,
  KIND_NAMES,
  migrate,
  newsItems,
  newsRunEvents,
  pendingNews,
  publishNews,
  recentNews,
  retractIncident,
  runEvents,
  updateNewsItem,
  upsertNewsItem,
  upsertSource,
  visibleIncidents,
  visibleIncidentUpdates,
  visibleRunEvents,
  type Db,
  type NewsDraft,
} from '../src/index';

const MIN = 60_000;
const t0 = new Date('2026-12-22T03:00:00Z');
/** `min` minutes after the first report. */
const at = (min: number) => new Date(t0.getTime() + min * MIN);

const draft = (over: Partial<NewsDraft> = {}): NewsDraft => ({
  kind: 'landslide',
  stage: 'handling',
  km: 765.2,
  kmEnd: null,
  placeVi: 'khu vực ga Lăng Cô',
  placeEn: 'near Lăng Cô station',
  reopenedOn: '2026-12-22', // counts only for a line that is open again
  ...over,
});

let db: Db;

const item = (id: string, over: Partial<Parameters<typeof upsertNewsItem>[1]> = {}) =>
  upsertNewsItem(db, {
    id,
    sourceId: 'tuoitre',
    url: `https://tuoitre.vn/${id}`,
    title: `Bài ${id}`,
    publishedAt: t0,
    dateOnly: false,
    contentHash: `hash ${id}`,
    firstSeenAt: t0,
    ...over,
  });

type Input = Parameters<typeof publishNews>[1];
/** Publishes item `id` `min` minutes after the first report, with its draft stored before as the sync does; the article is 5 minutes older. */
const publish = async (id: string, min: number, over: Partial<NewsDraft> = {}, input: Partial<Input> = {}) => {
  await updateNewsItem(db, id, { extraction: { draft: draft(over) } });
  return publishNews(db, { newsItemId: id, draft: draft(over), runs: [], publishedAt: at(min - 5), now: at(min), ...input });
};

const rows = async () => ({
  incidents: await db.select().from(incidents),
  updates: await db.select().from(incidentUpdates).orderBy(incidentUpdates.at),
  events: await db.select().from(runEvents).orderBy(runEvents.at),
});

beforeEach(async () => {
  db = await createDb('pglite:memory');
  await migrate(db);
  await upsertSource(db, { id: 'tuoitre', name: 'Tuổi Trẻ', kind: 'rss', url: 'https://tuoitre.vn/rss' });
  await upsertSource(db, { id: 'vnexpress', name: 'VnExpress', kind: 'rss', url: 'https://vnexpress.net/rss' });
  for (const id of ['a', 'b', 'c', 'd']) await item(id, id === 'b' ? { sourceId: 'vnexpress' } : {});
}, 30_000);

describe('publishNews', () => {
  it('creates an incident with fixed texts, dated when the system learned it', async () => {
    const r = await publish('a', 0);
    expect(r).toEqual({ action: 'created', incidentId: expect.stringMatching(/^news-/) });
    const { incidents: [incident], updates } = await rows();
    expect(incident).toMatchObject({
      id: r.incidentId,
      origin: 'news',
      scenarioId: null,
      kmM: 765200,
      kmEndM: null,
      titleVi: 'Sạt lở, khu vực ga Lăng Cô',
      titleEn: 'Landslide, near Lăng Cô station',
      announcedAt: t0,
      expiresAt: at(24 * 60),
      retractedAt: null,
    });
    expect(updates).toEqual([
      {
        id: expect.stringMatching(/^news-a-[0-9a-f]{8}$/),
        incidentId: r.incidentId,
        at: t0,
        stage: 'handling',
        messageVi: 'Theo Tuổi Trẻ: Bài a',
        messageEn: 'According to Tuổi Trẻ (in Vietnamese): Bài a',
        expectedClearAt: null,
        newsItemId: 'a',
      },
    ]);
    const [news] = await db.select().from(newsItems).where(eq(newsItems.id, 'a'));
    expect(news).toMatchObject({ status: 'published', incidentId: r.incidentId, publishedAt: at(-5), processedAt: t0 });
  });

  it('merges two outlets within 5 km into one incident', async () => {
    const first = await publish('a', 0);
    expect(await publish('b', 30, { km: 767, placeVi: 'Km 767+000' })).toEqual({ action: 'updated', incidentId: first.incidentId });
    const r = await rows();
    expect(r.incidents).toHaveLength(1);
    expect(r.incidents[0]).toMatchObject({ kmM: 765200, titleVi: 'Sạt lở, khu vực ga Lăng Cô', expiresAt: at(30 + 24 * 60) });
    expect(r.updates.map((u) => u.messageVi)).toEqual(['Theo Tuổi Trẻ: Bài a', 'Theo VnExpress: Bài b']);
  });

  it('measures the gap between sections: 5 km merges, a metre more does not', async () => {
    const first = await publish('a', 0, { km: 700, kmEnd: 710 });
    expect(await publish('b', 10, { km: 715, kmEnd: 720 })).toMatchObject({ action: 'updated', incidentId: first.incidentId });
    expect(await publish('c', 20, { km: 715.001 })).toMatchObject({ action: 'created' });
    expect(await publish('d', 30, { km: 705 })).toMatchObject({ action: 'updated', incidentId: first.incidentId });
  });

  it('merges into the nearest of several, then the newest', async () => {
    const south = await publish('a', 0, { km: 706 });
    const north = await publish('b', 10, { km: 700 });
    expect(await publish('c', 20, { km: 704 })).toMatchObject({ incidentId: south.incidentId });
    expect(await publish('d', 30, { km: 703 })).toMatchObject({ incidentId: north.incidentId });
  });

  it('merges news of a closed line into one still closed rather than a nearer one that is back to normal', async () => {
    const a = await publish('a', 0, { km: 750 });
    await publish('b', 60, { km: 750, stage: 'normal' });
    const b = await publish('c', 60 + 361, { km: 752 });
    expect(b.action).toBe('created');
    expect(await publish('d', 60 + 370, { km: 750.5 })).toEqual({ action: 'updated', incidentId: b.incidentId });
    const [first] = await db.select().from(incidents).where(eq(incidents.id, a.incidentId!));
    expect(first!.expiresAt).toEqual(at(60 + 24 * 60));
  });

  it('only moves the stage forward', async () => {
    await publish('a', 0, { stage: 'handling' });
    await publish('b', 60, { stage: 'reopened' });
    expect(await publish('c', 70)).toEqual({ action: 'ignored', incidentId: expect.any(String), why: 'earlier_stage' });
    expect((await rows()).updates).toHaveLength(2);
  });

  it('starts a new incident when the line has been open for more than 6 hours', async () => {
    const first = await publish('a', 0, { stage: 'handling' });
    await publish('b', 60, { stage: 'reopened' });
    expect(await publish('c', 60 + 360)).toMatchObject({ action: 'ignored' });
    const second = await publish('c', 60 + 420, { km: 766 });
    expect(second.action).toBe('created');
    expect(second.incidentId).not.toBe(first.incidentId);
    // The first is nearer, but over: this belongs to the second, and is not a third.
    expect(await publish('d', 60 + 430)).toEqual({ action: 'updated', incidentId: second.incidentId });
  });

  it('does not start again from an edited article what has been reported open since, however long ago', async () => {
    const first = await publish('a', 0, { stage: 'handling' });
    await publish('b', 60, { stage: 'reopened' });
    expect(await publish('a', 60 + 420)).toEqual({ action: 'ignored', incidentId: first.incidentId, why: 'earlier_stage' });
  });

  it('takes an edited article that now tells of another place for a new incident', async () => {
    const first = await publish('a', 0, { stage: 'handling' });
    await publish('b', 60, { stage: 'reopened' });
    const second = await publish('a', 90, { stage: 'handling', km: 820 });
    expect(second.action).toBe('created');
    expect(second.incidentId).not.toBe(first.incidentId);
  });

  it('ignores an article older than the newest one attached', async () => {
    const first = await publish('a', 60);
    expect(await publish('b', 70, { stage: 'reopened' }, { publishedAt: at(54) })).toEqual({
      action: 'ignored',
      incidentId: first.incidentId,
      why: 'older',
    });
    expect(await publish('b', 70, {}, { publishedAt: at(55) })).toMatchObject({ action: 'updated' });
  });

  it('does not let an article bring back an incident that is over, until 6 hours have passed', async () => {
    const first = await publish('a', 0);
    await publish('b', 60, { stage: 'reopened' });
    await publish('b', 120, { stage: 'normal' });
    const ignored = { action: 'ignored', incidentId: first.incidentId };
    expect(await publish('c', 130)).toEqual({ ...ignored, why: 'earlier_stage' });
    expect(await publish('c', 120 + 360, { stage: 'reopened' })).toEqual({ ...ignored, why: 'earlier_stage' });
    expect(await publish('c', 120 + 361, {}, { publishedAt: at(100) })).toEqual({ ...ignored, why: 'older' });
    expect(await publish('d', 120 + 361)).toMatchObject({ action: 'created' });
  });

  it('does not compare the times of articles that have only a date', async () => {
    await item('b', { dateOnly: true, contentHash: 'vr' });
    await item('c', { dateOnly: true, contentHash: 'vr' });
    await db.update(newsItems).set({ dateOnly: true }).where(inArray(newsItems.id, ['b', 'c']));
    await publish('a', 0);
    await publish('b', 60, {}, { publishedAt: at(60) });
    // Written before the day-only article was seen, and newer than the first.
    expect(await publish('d', 70, { stage: 'reopened' }, { publishedAt: at(50) })).toMatchObject({ action: 'updated' });
    expect(await publish('c', 80, { stage: 'normal' }, { publishedAt: at(-600) })).toMatchObject({ action: 'updated' });
  });

  it('adds nothing for the same article and content', async () => {
    await publish('a', 0, {}, { runs: [{ trainCode: 'SE1', serviceDate: '2026-12-21', delayMin: 45 }] });
    const before = await rows();
    expect(await publish('a', 10, {}, { runs: [{ trainCode: 'SE1', serviceDate: '2026-12-21', delayMin: 45 }] })).toMatchObject({
      action: 'ignored',
      why: 'repeat',
    });
    expect(await rows()).toEqual(before);
  });

  it('adds an update when the article got a new title', async () => {
    await publish('a', 0);
    await item('a', { title: 'Bài a (cập nhật)', contentHash: 'new' });
    expect(await publish('a', 10)).toMatchObject({ action: 'updated' });
    expect((await rows()).updates.map((u) => u.messageVi)).toEqual(['Theo Tuổi Trẻ: Bài a', 'Theo Tuổi Trẻ: Bài a (cập nhật)']);
  });

  it.each(['reopened', 'normal'] as const)('does not create an incident that is already %s', async (stage) => {
    expect(await publish('a', 0, { stage })).toEqual({ action: 'ignored', incidentId: null, why: 'already_over' });
    expect((await rows()).incidents).toEqual([]);
  });

  it('leaves expired and scenario incidents alone', async () => {
    await insertIncident(db, { ...draft(), id: 's', titleVi: '', titleEn: '', announcedAt: t0, scenarioId: 'x' });
    const first = await publish('a', 0);
    expect(first.action).toBe('created');
    expect(await publish('b', 24 * 60)).toMatchObject({ action: 'created' });
  });

  it('writes a delay once, and again when it changes', async () => {
    const run = (delayMin: number) => ({ runs: [{ trainCode: 'SE1', serviceDate: '2026-12-21', delayMin }] });
    const { incidentId } = await publish('a', 0, {}, run(45));
    await publish('b', 10, {}, run(45));
    await publish('c', 20, {}, run(60));
    const { events } = await rows();
    expect(events).toMatchObject([
      { trainCode: 'SE1', serviceDate: '2026-12-21', kind: 'delay', delayMin: 45, at: t0, incidentId, newsItemId: 'a', scenarioId: null },
      { delayMin: 60, at: at(20), incidentId, newsItemId: 'c' },
    ]);
    expect(await newsRunEvents(db, 'SE1', at(10))).toEqual([{ serviceDate: '2026-12-21', event: { kind: 'delay', at: t0, delayMin: 45 } }]);
  });

  it('adds the delay that an edited article gained, without a second update', async () => {
    await publish('a', 0);
    const runs = [{ trainCode: 'SE1', serviceDate: '2026-12-21', delayMin: 45 }];
    expect(await publish('a', 10, {}, { runs })).toMatchObject({ action: 'updated' });
    const r = await rows();
    expect([r.updates.length, r.events.length]).toEqual([1, 1]);
  });

  it('writes nothing when one part fails', async () => {
    const runs = [{ trainCode: 'SE1', serviceDate: '2026-12-21', delayMin: Number.NaN }];
    await expect(publish('a', 0, {}, { runs })).rejects.toThrow();
    const r = await rows();
    expect([r.incidents, r.updates, r.events]).toEqual([[], [], []]);
    expect(await pendingNews(db, 'tuoitre')).toHaveLength(3);
  });

  it('names the kinds as the app does', async () => {
    const kinds = async (lang: string) => {
      const url = new URL(`../../../apps/mobile/src/lib/i18n/${lang}/incident.ts`, import.meta.url).href;
      return ((await import(/* @vite-ignore */ url)) as { incident: { kind: Record<string, string> } }).incident.kind;
    };
    const [vi, en] = [await kinds('vi'), await kinds('en')];
    expect(KIND_NAMES).toEqual(Object.fromEntries(Object.keys(vi).map((k) => [k, { vi: vi[k], en: en[k] }])));
  });
});

describe('publishNews, which incident a reopening opens', () => {
  const flood = { kind: 'flooding', km: 622, kmEnd: 688 } as const;
  /** The stage each incident ended in, by its id. */
  const stages = async () => Object.fromEntries((await rows()).updates.map((u) => [u.incidentId, u.stage]));
  const otherEvent = { action: 'ignored', incidentId: expect.any(String), why: 'other_event' };

  it.each([
    ['landslide', 'flooding', true],
    ['heavy_rain', 'fallen_tree', true],
    ['technical', 'other', true],
    ['other', 'technical', true],
    ['landslide', 'technical', false],
    ['flooding', 'other', false],
    ['other', 'fallen_tree', false],
  ] as const)('%s, by the reopening after %s: %s', async (kind, by, opens) => {
    const { incidentId } = await publish('a', 0, { kind });
    expect(await publish('b', 60, { kind: by, stage: 'reopened' })).toEqual(opens ? { action: 'updated', incidentId } : otherEvent);
    expect(await publish('c', 70, { kind: by, stage: 'normal' })).toEqual(opens ? { action: 'updated', incidentId } : otherEvent);
  });

  it('still merges news of another kind that says the line is closed', async () => {
    const { incidentId } = await publish('a', 0);
    expect(await publish('b', 60, { kind: 'technical' })).toEqual({ action: 'updated', incidentId });
  });

  const around = { km: 609.3, kmEnd: 633.8, oneStation: true } as const;

  it('opens a section only by news of a section that covers it, give or take 5 km at each end', async () => {
    const { incidentId } = await publish('a', 0, flood);
    for (const place of [{ km: 650, kmEnd: null }, { km: 627.001 }, { kmEnd: 682.999 }, { oneStation: true as const }]) {
      expect(await publish('b', 60, { ...flood, ...place, stage: 'reopened' })).toEqual(otherEvent);
    }
    expect(await publish('b', 60, { ...flood, km: 627, kmEnd: 683, stage: 'reopened' })).toEqual({ action: 'updated', incidentId });
  });

  it('opens an incident at one km or around one station by any news in reach', async () => {
    const point = await publish('a', 0, { km: 700 });
    expect(await publish('b', 60, { km: 705, stage: 'reopened' })).toEqual({ action: 'updated', incidentId: point.incidentId });
    const station = await publish('c', 0, around);
    expect(await publish('d', 60, { km: 612, stage: 'reopened' })).toEqual({ action: 'updated', incidentId: station.incidentId });
  });

  it.each([
    ['of another kind', { km: 700 }, { km: 703.5, kind: 'technical' }],
    ['of a section around the point', { km: 700 }, { km: 690, kmEnd: 710 }],
    ['out of its reach', { km: 700 }, { km: 704.5 }],
    ['of the same km, but between two stations', around, { ...around, oneStation: undefined }],
  ] as const)('does not open an incident with a report %s', async (_, first, second) => {
    // The first report is the one that the reopening is about.
    for (const [a, b] of [[first, second], [second, first]]) {
      for (const id of ['a', 'b', 'c']) await item(id, { contentHash: `${JSON.stringify(a)}` });
      await db.delete(incidents);
      await publish('a', 0, a as Partial<NewsDraft>);
      expect(await publish('b', 10, b as Partial<NewsDraft>)).toMatchObject({ action: 'updated' });
      const point = first === around ? { km: 612 } : { km: 699 };
      expect(await publish('c', 60, { ...point, stage: 'reopened' })).toMatchObject({ action: 'ignored' });
    }
  });

  it.each([null, {}, { draft: null }, { draft: { km: 765.2 } }])('does not open an incident with a report that cannot be read: %j', async (extraction) => {
    const { incidentId } = await publish('a', 0);
    await publish('b', 10);
    await updateNewsItem(db, 'b', { extraction });
    expect(await publish('c', 60, { stage: 'reopened' })).toEqual(otherEvent);
    await updateNewsItem(db, 'b', { extraction: { draft: draft() } });
    expect(await publish('c', 60, { stage: 'reopened' })).toEqual({ action: 'updated', incidentId });
  });

  it('does not open an incident that is itself of another kind, whatever its edited article says now', async () => {
    await publish('a', 0);
    await updateNewsItem(db, 'a', { extraction: { draft: draft({ kind: 'technical' }) } });
    expect(await publish('b', 60, { kind: 'technical', stage: 'reopened' })).toEqual(otherEvent);
  });

  it('is opened by its own article once that is edited', async () => {
    const { incidentId } = await publish('a', 0, around);
    expect(await publish('a', 60, { ...around, stage: 'reopened' })).toEqual({ action: 'updated', incidentId });
  });

  it('refuses a reopening from before the day of the announcement, or of an unknown day', async () => {
    const { incidentId } = await publish('a', 0);
    for (const reopenedOn of ['2026-12-21', null]) expect(await publish('b', 60, { stage: 'reopened', reopenedOn })).toEqual(otherEvent);
    expect(await publish('b', 60, { stage: 'reopened' })).toEqual({ action: 'updated', incidentId });
  });

  it('opens nothing on the same day by an article that has only a date', async () => {
    const { incidentId } = await publish('a', 0);
    await db.update(newsItems).set({ dateOnly: true }).where(eq(newsItems.id, 'b'));
    const nextDay = 15 * 60; // 01:00 in Vietnam
    expect(await publish('b', 60, { stage: 'reopened' })).toEqual(otherEvent);
    for (const reopenedOn of ['2026-12-22', null]) expect(await publish('b', nextDay, { stage: 'reopened', reopenedOn })).toEqual(otherEvent);
    expect(await publish('b', nextDay, { stage: 'reopened', reopenedOn: '2026-12-23' })).toEqual({ action: 'updated', incidentId });
  });

  it('opens one of two only by a km at most 1 km from it alone', async () => {
    await publish('a', 0, { km: 706 });
    const north = await publish('b', 10, { km: 700 });
    for (const place of [{ km: 703 }, { km: 701.001 }, { km: 700, kmEnd: 701 }]) expect(await publish('c', 20, { ...place, stage: 'reopened' })).toEqual(otherEvent);
    expect(Object.values(await stages())).toEqual(['handling', 'handling']);
    expect(await publish('c', 20, { km: 701, stage: 'reopened' })).toEqual({ action: 'updated', incidentId: north.incidentId });
  });

  it('takes news between an open line and a closed one for the open one, however long ago that was', async () => {
    const north = await publish('a', 0, { km: 700 });
    const south = await publish('b', 10, { km: 706 });
    await publish('c', 60, { km: 700, stage: 'reopened' });
    for (const [id, min] of [['d', 60 + 360], ['e', 60 + 361]] as const) {
      await item(id);
      expect(await publish(id, min, { km: 703, stage: 'reopened' })).toEqual({ action: 'updated', incidentId: north.incidentId });
    }
    expect(await stages()).toEqual({ [north.incidentId!]: 'reopened', [south.incidentId!]: 'handling' });
    await item('f');
    expect(await publish('f', 60 + 362, { km: 703, kind: 'technical', stage: 'reopened' })).toEqual(otherEvent);
    // At its own km the closed one is meant.
    expect(await publish('f', 60 + 363, { km: 706, stage: 'reopened' })).toEqual({ action: 'updated', incidentId: south.incidentId });
  });

  it('opens a landslide inside a flooded section alone, and not the section after it', async () => {
    const section = await publish('a', 0, flood);
    const slide = await publish('b', 10, { km: 700 }); // too far to be merged; then moved inside
    await db.update(incidents).set({ kmM: 650_000 }).where(eq(incidents.id, slide.incidentId!));
    await updateNewsItem(db, 'b', { extraction: { draft: draft({ km: 650 }) } });
    const updated = { action: 'updated', incidentId: slide.incidentId };
    expect(await publish('c', 60, { km: 650, stage: 'reopened' })).toEqual(updated);
    expect(await publish('d', 90, { ...flood, stage: 'reopened' })).toEqual(updated);
    expect(await stages()).toEqual({ [section.incidentId!]: 'handling', [slide.incidentId!]: 'reopened' });
  });

  it('counts an incident in reach by each report merged into it, not only by its own place', async () => {
    await publish('a', 0, { km: 650 });
    const south = await publish('b', 10, { km: 694 });
    expect(await publish('c', 20, flood)).toMatchObject({ action: 'updated' }); // merged into the first, 28 km from the news below
    expect(await publish('d', 60, { ...flood, km: 680, kmEnd: 695, oneStation: true, stage: 'reopened' })).toEqual(otherEvent);
    expect(await publish('d', 60, { km: 694, stage: 'reopened' })).toEqual({ action: 'updated', incidentId: south.incidentId });
  });

  it('opens nothing at a km that another incident was also reported at', async () => {
    await publish('a', 0, { km: 690.5 });
    await publish('b', 10, { km: 696.2 });
    const merged = await publish('c', 20, { km: 693 });
    await updateNewsItem(db, 'c', { extraction: { draft: draft({ km: 695.4 }) } });
    expect(merged).toMatchObject({ action: 'updated' });
    expect(await publish('d', 60, { km: 695.8, stage: 'reopened' })).toEqual(otherEvent);
  });

  it('does not open an incident reported at two places over 1 km apart', async () => {
    const { incidentId } = await publish('a', 0, { km: 700 });
    await publish('b', 10, { km: 701 });
    const over = { km: 700, stage: 'reopened' } as const;
    await publish('c', 20, { km: 701.001 });
    expect(await publish('d', 60, over)).toEqual(otherEvent);
    await updateNewsItem(db, 'c', { extraction: { draft: draft({ km: 700.5 }) } });
    expect(await publish('d', 60, over)).toEqual({ action: 'updated', incidentId });
  });

  it('writes nothing for the reopening of another incident', async () => {
    await publish('a', 0);
    const before = await rows();
    await publish('b', 60, { kind: 'technical', stage: 'reopened' });
    expect(await rows()).toEqual(before);
  });
});

describe('publishNews, a reopening among random incidents', () => {
  /** Numbers from 0 to 1, the same in every run (mulberry32). */
  function seeded(seed: number): () => number {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
    };
  }
  type Place = { kind: IncidentKind; km: number; kmEnd: number | null; oneStation?: true };
  type Case = { stage: IncidentStage; day: string; row: Place; others: (Place | null)[] };

  /** The rule of ADR-0007 said again: which closed incident the news may open. */
  function mayOpen(all: Case[], news: Place, day: string | null, dateOnly: boolean): number[] {
    const water = ['heavy_rain', 'flooding', 'landslide', 'fallen_tree'];
    const m = (km: number) => Math.round(km * 1000);
    const from = (p: Place) => m(p.km);
    const to = (p: Place) => m(p.kmEnd ?? p.km);
    const apart = (p: Place) => (from(p) > to(news) ? from(p) - to(news) : to(p) < from(news) ? from(news) - to(p) : 0);
    const places = (c: Case) => [c.row, ...c.others].filter((p) => p !== null);
    const reached = all.filter((c) => places(c).some((p) => apart(p) <= 5000));
    const beside = reached.filter((c) => places(c).some((p) => p.kmEnd === null && apart(p) <= 1000));
    return all.flatMap((c, i) => {
      if (c.stage === 'reopened' || c.stage === 'normal' || !reached.includes(c)) return [];
      if (reached.length > 1 && !(news.kmEnd === null && beside.length === 1 && beside[0] === c)) return [];
      if (day === null || day < c.day || (dateOnly && day === c.day)) return [];
      const agree = [c.row, ...c.others].every((p) => {
        if (p === null || water.includes(p.kind) !== water.includes(news.kind)) return false;
        if (p.kmEnd === null || p.oneStation) return apart(p) <= 5000;
        return news.kmEnd !== null && !news.oneStation && from(news) <= from(p) + 5000 && to(news) >= to(p) - 5000;
      });
      const spots = places(c).filter((p) => p.kmEnd === null).map(from);
      const isOnePlace = spots.every((a) => spots.every((b) => Math.abs(a - b) <= 1000));
      return agree && isOnePlace ? [i] : [];
    });
  }

  it('opens a closed incident when the rule allows it, and never else', async () => {
    const random = seeded(20261224);
    const pick = <T,>(...of: T[]): T => of[Math.floor(random() * of.length)]!;
    const place = (): Place => {
      const km = 700 + Math.round(random() * random() * 160) / 10;
      const kind = pick<IncidentKind>('flooding', 'landslide', 'landslide', 'landslide', 'technical');
      const kmEnd = random() < 0.6 ? null : Math.round((km + 1 + random() * 14) * 10) / 10;
      return { kind, km, kmEnd, ...(kmEnd !== null && random() < 0.5 ? { oneStation: true as const } : {}) };
    };
    const day = () => pick('2026-12-21', '2026-12-22', '2026-12-22');
    const stored = (p: Place | null) => ({ extraction: p && { draft: p } });
    const seen = { opened: 0, kept: 0 };

    for (let run = 0; run < 600; run++) {
      await db.delete(incidentUpdates);
      await db.delete(newsItems);
      await db.delete(incidents);
      const cases: Case[] = Array.from({ length: pick(1, 1, 1, 2, 2, 3) }, () => ({
        stage: pick<IncidentStage>('announced', 'handling', 'handling', 'reopened', 'normal'),
        day: day(), row: place(), others: Array.from({ length: pick(0, 0, 0, 1, 2) }, () => (random() < 0.1 ? null : place())),
      }));
      const article = { sourceId: 'tuoitre', title: 't', status: 'published' as const, firstSeenAt: t0 };
      await db.insert(incidents).values(cases.map(({ row, day }, i) => ({
        id: `i${i}`, kind: row.kind, kmM: Math.round(row.km * 1000), kmEndM: row.kmEnd === null ? null : Math.round(row.kmEnd * 1000),
        titleVi: '', titleEn: '', placeVi: '', placeEn: '', announcedAt: new Date(`${day}T04:00:00Z`), origin: 'news' as const, expiresAt: at(24 * 60),
      })));
      const reports = cases.flatMap((c, i) => [c.row, ...c.others].map((p, j) => ({ id: `n${i}-${j}`, url: `n${i}-${j}`, incidentId: `i${i}`, ...article, ...stored(p) })));
      await db.insert(newsItems).values(reports);
      await db.insert(incidentUpdates).values(reports.map((n, k) => ({
        id: n.id, incidentId: n.incidentId, at: new Date(+t0 - 1000 * (100 - k)), stage: n.id.endsWith('-0') ? 'handling' as const : 'announced' as const, messageVi: '', messageEn: '', newsItemId: n.id,
      })));
      await db.insert(incidentUpdates).values(cases.map((c, i) => ({ id: `s${i}`, incidentId: `i${i}`, at: t0, stage: c.stage, messageVi: '', messageEn: '', newsItemId: `n${i}-0` })));

      const news = place();
      const reopenedOn = random() < 0.1 ? null : pick('2026-12-21', '2026-12-22', '2026-12-22', '2026-12-23');
      const dateOnly = random() < 0.2;
      const stage = pick<IncidentStage>('reopened', 'normal');
      await db.insert(newsItems).values({ id: 'x', url: 'x', ...article, dateOnly, ...stored(news) });
      await publishNews(db, { newsItemId: 'x', draft: draft({ ...news, stage, reopenedOn }), runs: [], publishedAt: t0, now: at(1) });

      const written = (await rows()).updates.filter((u) => u.newsItemId === 'x').map((u) => Number(u.incidentId.slice(1)));
      const opened = written.filter((i) => cases[i]!.stage === 'announced' || cases[i]!.stage === 'handling');
      expect(opened, JSON.stringify({ run, cases, news, reopenedOn, dateOnly })).toEqual(mayOpen(cases, news, reopenedOn, dateOnly));
      seen[opened.length > 0 ? 'opened' : 'kept']++;
    }
    expect(seen.opened).toBeGreaterThan(40);
    expect(seen.kept).toBeGreaterThan(40);
  }, 30_000);
});

describe('retractIncident', () => {
  const runs = [{ trainCode: 'SE1', serviceDate: '2026-12-21', delayMin: 45 }];

  it('hides the incident and removes its delays, and keeps the article', async () => {
    const { incidentId } = await publish('a', 0, {}, { runs });
    expect(await retractIncident(db, incidentId!, at(5))).toBe(true);
    expect(await visibleIncidents(db, at(10))).toEqual([]);
    expect(await visibleIncidents(db, at(10), { id: incidentId! })).toEqual([]);
    expect(await visibleIncidentUpdates(db, at(10))).toEqual([]);
    expect((await rows()).events).toEqual([]);
    const [news] = await db.select().from(newsItems).where(eq(newsItems.id, 'a'));
    expect(news).toMatchObject({ status: 'published', incidentId });
  });

  it('hides run events that name a retracted incident', async () => {
    const { incidentId } = await publish('a', 0);
    await insertRunEvents(db, [
      { id: 'x', trainCode: 'SE1', serviceDate: '2026-12-21', at: t0, kind: 'delay', delayMin: 9, incidentId: null },
    ]);
    await retractIncident(db, incidentId!, at(5));
    await insertRunEvents(db, [{ id: 'y', trainCode: 'SE1', serviceDate: '2026-12-21', at: t0, kind: 'delay', delayMin: 9, incidentId }]);
    expect((await visibleRunEvents(db, at(10))).map((e) => e.id)).toEqual(['x']);
  });

  it('refuses an unknown, a retracted and a scenario incident', async () => {
    await insertIncident(db, { ...draft(), id: 's', titleVi: '', titleEn: '', announcedAt: t0, scenarioId: 'x' });
    const { incidentId } = await publish('a', 0);
    await retractIncident(db, incidentId!, at(5));
    for (const id of ['nope', incidentId!, 's']) expect(await retractIncident(db, id, at(6))).toBe(false);
    expect((await visibleIncidents(db, at(10))).map((i) => i.id)).toEqual(['s']);
  });

  it('is not undone by an edit of the article, nor by another one within 24 hours', async () => {
    const { incidentId } = await publish('a', 0);
    await retractIncident(db, incidentId!, at(5));
    await item('a', { title: 'Tiêu đề mới', contentHash: 'new' });
    const [news] = await db.select().from(newsItems).where(eq(newsItems.id, 'a'));
    expect(news).toMatchObject({ title: 'Bài a', status: 'published' });

    const ignored = { action: 'ignored', incidentId, why: 'retracted' };
    expect(await publish('a', 10, { km: 900 })).toEqual(ignored);
    expect(await publish('b', 10, { km: 770 })).toEqual(ignored);
    expect(await publish('b', 10, { km: 771 })).toMatchObject({ action: 'created' });
    expect(await publish('c', 5 + 24 * 60)).toMatchObject({ action: 'created' });
  });
});

describe('news items', () => {
  it('goes back to pending only when the content changed', async () => {
    await updateNewsItem(db, 'a', { status: 'rejected', reason: 'stale', attempts: 3, processedAt: t0, extraction: { x: 1 } });
    await item('a');
    expect((await pendingNews(db, 'tuoitre')).map((n) => n.id)).not.toContain('a');
    await item('a', { contentHash: 'new', title: 'Mới', firstSeenAt: at(9), publishedAt: at(8) });
    expect((await pendingNews(db, 'tuoitre')).find((n) => n.id === 'a')).toMatchObject({
      title: 'Mới', attempts: 0, reason: null, processedAt: null, extraction: null, publishedAt: at(8), firstSeenAt: t0,
    });
    // Without a time from the source, the age of an article counts from its latest edit.
    await item('a', { contentHash: 'newer', firstSeenAt: at(20), publishedAt: null });
    await item('a', { contentHash: 'newer', firstSeenAt: at(30), publishedAt: null });
    expect((await pendingNews(db, 'tuoitre')).find((n) => n.id === 'a')).toMatchObject({ publishedAt: null, firstSeenAt: at(20) });
  });

  it('lists the latest, and always those behind an incident still shown', async () => {
    const { incidentId } = await publish('a', 0);
    for (const [i, id] of ['b', 'c', 'd'].entries()) {
      await updateNewsItem(db, id, { status: 'rejected', reason: 'stale', processedAt: at(10 + i) });
    }
    const list = await recentNews(db, 2, at(20));
    expect(list.map((n) => [n.source, n.status, n.reason, n.incidentId, n.title])).toEqual([
      ['Tuổi Trẻ', 'rejected', 'stale', null, 'Bài d'],
      ['Tuổi Trẻ', 'rejected', 'stale', null, 'Bài c'],
      ['Tuổi Trẻ', 'published', null, incidentId, 'Bài a'],
    ]);
    await retractIncident(db, incidentId!, at(21));
    expect(await recentNews(db, 2, at(22))).toHaveLength(2);
  });
});

