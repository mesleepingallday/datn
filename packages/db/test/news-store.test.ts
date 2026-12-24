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
  reopenedOn: null,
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
/** Publishes item `id` `min` minutes after the first report; the article is 5 minutes older. */
const publish = (id: string, min: number, over: Partial<NewsDraft> = {}, input: Partial<Input> = {}) =>
  publishNews(db, { newsItemId: id, draft: draft(over), runs: [], publishedAt: at(min - 5), now: at(min), ...input });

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

  it('prefers an open incident to a nearer one that is back to normal', async () => {
    const a = await publish('a', 0, { km: 750 });
    await publish('b', 60, { km: 750, stage: 'normal' });
    const b = await publish('c', 60 + 361, { km: 752 });
    expect(b.action).toBe('created');
    expect(await publish('d', 60 + 370, { km: 750.5, stage: 'normal' })).toEqual({ action: 'updated', incidentId: b.incidentId });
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

  it('opens a section only by news that covers it, give or take 5 km at each end', async () => {
    const { incidentId } = await publish('a', 0, flood);
    expect(await publish('b', 60, { ...flood, kmEnd: null, km: 650, stage: 'reopened' })).toEqual(otherEvent);
    expect(await publish('b', 60, { ...flood, km: 627.001, stage: 'reopened' })).toEqual(otherEvent);
    expect(await publish('b', 60, { ...flood, kmEnd: 682.999, stage: 'reopened' })).toEqual(otherEvent);
    expect(await publish('b', 60, { ...flood, km: 627, kmEnd: 683, stage: 'reopened' })).toEqual({ action: 'updated', incidentId });
  });

  it('opens an incident at one km or around one station by any news in reach', async () => {
    const point = await publish('a', 0, { km: 700 });
    expect(await publish('b', 60, { km: 705, stage: 'reopened' })).toEqual({ action: 'updated', incidentId: point.incidentId });

    const around = { km: 609.3, kmEnd: 633.8 };
    await updateNewsItem(db, 'c', { extraction: { draft: { ...around, oneStation: true } } });
    const station = await publish('c', 0, around);
    expect(await publish('d', 60, { km: 612, stage: 'reopened' })).toEqual({ action: 'updated', incidentId: station.incidentId });
  });

  it('takes a section for one around a station only when an article attached to it says so', async () => {
    const around = { km: 609.3, kmEnd: 633.8 };
    await updateNewsItem(db, 'a', { extraction: { draft: { ...around, kmEnd: 640, oneStation: true } } });
    await updateNewsItem(db, 'd', { extraction: { draft: { ...around, oneStation: true } } });
    await publish('a', 0, around);
    expect(await publish('b', 60, { km: 612, stage: 'reopened' })).toEqual(otherEvent);
  });

  it('refuses a reopening from before the day the incident was announced', async () => {
    const { incidentId } = await publish('a', 0);
    expect(await publish('b', 60, { stage: 'reopened', reopenedOn: '2026-12-21' })).toEqual(otherEvent);
    // No day in the text: it was at the latest on that of the article.
    await db.update(newsItems).set({ dateOnly: true }).where(eq(newsItems.id, 'a'));
    expect(await publish('b', 60, { stage: 'reopened' }, { publishedAt: at(-11 * 60) })).toEqual(otherEvent);
    expect(await publish('b', 60, { stage: 'reopened', reopenedOn: '2026-12-22' })).toEqual({ action: 'updated', incidentId });
  });

  it('opens nothing on the same day by an article that has only a date', async () => {
    const { incidentId } = await publish('a', 0);
    await db.update(newsItems).set({ dateOnly: true }).where(inArray(newsItems.id, ['b', 'c']));
    expect(await publish('b', 60, { stage: 'reopened' })).toEqual(otherEvent);
    expect(await publish('b', 60, { stage: 'reopened', reopenedOn: '2026-12-22' })).toEqual(otherEvent);
    const nextDay = 15 * 60; // 01:00 in Vietnam
    expect(await publish('c', nextDay, { stage: 'reopened', reopenedOn: '2026-12-22' })).toEqual(otherEvent);
    expect(await publish('c', nextDay, { stage: 'reopened' })).toEqual({ action: 'updated', incidentId });
  });

  it('opens none of two that it may be about', async () => {
    await publish('a', 0, { km: 706 });
    const north = await publish('b', 10, { km: 700 });
    expect(await publish('c', 20, { km: 703, stage: 'reopened' })).toEqual(otherEvent);
    expect(Object.values(await stages())).toEqual(['handling', 'handling']);
    expect(await publish('c', 20, { km: 700, stage: 'reopened' })).toEqual({ action: 'updated', incidentId: north.incidentId });
  });

  it('takes a late report of a reopening for that one, not for the closed line near it, for 6 hours', async () => {
    const north = await publish('a', 0, { km: 700 });
    const south = await publish('b', 10, { km: 706 });
    await publish('c', 60, { km: 700, stage: 'reopened' });
    expect(await publish('d', 60 + 360, { km: 703, stage: 'reopened' })).toEqual({ action: 'updated', incidentId: north.incidentId });
    expect(await stages()).toEqual({ [north.incidentId!]: 'reopened', [south.incidentId!]: 'handling' });
    await item('e');
    expect(await publish('e', 60 + 361, { km: 703, stage: 'reopened' })).toEqual({ action: 'updated', incidentId: south.incidentId });
  });

  it('opens a flooded section after a landslide inside it', async () => {
    const section = await publish('a', 0, flood);
    const slide = await publish('b', 10, { km: 700 });
    await db.update(incidents).set({ kmM: 650_000 }).where(eq(incidents.id, slide.incidentId!));
    await publish('c', 60, { km: 650, stage: 'reopened' });
    expect(await publish('d', 90, { ...flood, stage: 'reopened' })).toEqual({ action: 'updated', incidentId: section.incidentId });
  });

  it('opens a landslide inside a flooded section alone', async () => {
    const section = await publish('a', 0, flood);
    // Too far from the section to be merged into it, and later inside it.
    const slide = await publish('b', 10, { km: 700 });
    await db.update(incidents).set({ kmM: 650_000 }).where(eq(incidents.id, slide.incidentId!));
    expect(await publish('c', 60, { km: 650, stage: 'reopened' })).toEqual({ action: 'updated', incidentId: slide.incidentId });
    expect(await stages()).toEqual({ [section.incidentId!]: 'handling', [slide.incidentId!]: 'reopened' });
    // The next report of that reopening belongs to it too.
    expect(await publish('d', 70, { km: 650, stage: 'reopened' })).toEqual({ action: 'updated', incidentId: slide.incidentId });
    expect(await stages()).toEqual({ [section.incidentId!]: 'handling', [slide.incidentId!]: 'reopened' });
  });

  it('writes nothing for the reopening of another incident', async () => {
    await publish('a', 0);
    const before = await rows();
    await publish('b', 60, { kind: 'technical', stage: 'reopened' });
    expect(await rows()).toEqual(before);
  });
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

