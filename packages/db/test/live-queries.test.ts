import type { Train } from '@vr/core';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createDb,
  deleteScenarioRows,
  getDemoClock,
  incidents,
  incidentUpdates,
  insertIncident,
  insertIncidentUpdates,
  insertRunEvents,
  listLinePoints,
  migrate,
  newsItems,
  runEvents,
  seedDataset,
  setDemoClock,
  storedScenarioId,
  upsertSource,
  visibleIncidents,
  visibleIncidentUpdates,
  visibleRunEvents,
  type Db,
  type IncidentInput,
} from '../src/index';

const t = (iso: string) => new Date(`2026-12-10T${iso}:00Z`);

const incident = (id: string, over: Partial<IncidentInput> = {}): IncidentInput => ({
  id,
  kind: 'fallen_tree',
  km: 765.2,
  titleVi: 'Cây đổ',
  titleEn: 'Fallen tree',
  placeVi: 'đèo Hải Vân',
  placeEn: 'Hai Van pass',
  announcedAt: t('10:00'),
  ...over,
});

const update = (id: string, incidentId: string, at: string, stage: 'announced' | 'handling' | 'reopened' = 'handling') => ({
  id,
  incidentId,
  at: t(at),
  stage,
  messageVi: `vi ${id}`,
  messageEn: `en ${id}`,
});

const station = (code: string) => ({ code, nameVi: code, nameEn: code, province: 'P', lat: 16, lng: 107, facilities: [] });
const train = (code: string): Train => ({
  code,
  nameVi: code,
  nameEn: code,
  lineId: 'BN',
  operatingDays: 127,
  stops: [
    { stationCode: 'AAA', seq: 1, dayOffset: 0, arrMin: null, depMin: 600, km: 0 },
    { stationCode: 'BBB', seq: 2, dayOffset: 0, arrMin: 700, depMin: null, km: 100 },
  ],
});

let db: Db;
beforeEach(async () => {
  db = await createDb('pglite:memory');
  await migrate(db);
}, 30_000);

describe('visibleRunEvents', () => {
  const ev = (id: string, at: string, over: Partial<Parameters<typeof insertRunEvents>[1][number]> = {}) => ({
    id,
    trainCode: 'SE3',
    serviceDate: '2026-12-10',
    at: t(at),
    kind: 'delay' as const,
    delayMin: 10,
    ...over,
  });

  it('never returns future rows and orders by at then id', async () => {
    await insertRunEvents(db, [ev('b', '10:00'), ev('a', '10:00'), ev('c', '09:00'), ev('future', '12:00')]);
    const rows = await visibleRunEvents(db, t('11:00'));
    expect(rows.map((r) => r.id)).toEqual(['c', 'a', 'b']);
    expect((await visibleRunEvents(db, t('12:00'))).map((r) => r.id)).toContain('future');
  });

  it('filters by train, service date and since (exclusive)', async () => {
    await insertRunEvents(db, [
      ev('a', '09:00'),
      ev('b', '10:00'),
      ev('c', '10:00', { trainCode: 'SE4' }),
      ev('d', '10:30', { serviceDate: '2026-12-11' }),
    ]);
    const now = t('11:00');
    expect((await visibleRunEvents(db, now, { trainCode: 'SE3' })).map((r) => r.id)).toEqual(['a', 'b', 'd']);
    expect((await visibleRunEvents(db, now, { trainCode: 'SE3', serviceDate: '2026-12-10' })).map((r) => r.id)).toEqual(['a', 'b']);
    expect((await visibleRunEvents(db, now, { since: t('09:00') })).map((r) => r.id)).toEqual(['b', 'c', 'd']);
  });

  it('maps each kind to the RunEvent union', async () => {
    await insertIncident(db, incident('inc'));
    await insertRunEvents(db, [
      ev('1', '09:00', { kind: 'delay', delayMin: 25 }),
      ev('2', '09:10', { kind: 'stop', delayMin: null, incidentId: 'inc', expectedResumeAt: t('11:00') }),
      ev('3', '09:20', { kind: 'stop', delayMin: null }),
      ev('4', '09:30', { kind: 'resume', delayMin: null }),
    ]);
    const events = (await visibleRunEvents(db, t('12:00'))).map((r) => r.event);
    expect(events).toEqual([
      { kind: 'delay', at: t('09:00'), delayMin: 25 },
      { kind: 'stop', at: t('09:10'), incidentId: 'inc', expectedResumeAt: t('11:00') },
      { kind: 'stop', at: t('09:20'), incidentId: null, expectedResumeAt: null },
      { kind: 'resume', at: t('09:30') },
    ]);
  });
});

describe('incidents', () => {
  it('excludes incidents announced after now and updates after now', async () => {
    await insertIncident(db, incident('now', { announcedAt: t('10:00') }));
    await insertIncident(db, incident('later', { announcedAt: t('13:00') }));
    await insertIncidentUpdates(db, [
      update('u1', 'now', '10:00', 'announced'),
      update('u2', 'now', '11:00'),
      update('u3', 'now', '12:00', 'reopened'),
      update('u4', 'later', '13:00', 'announced'),
    ]);
    const list = await visibleIncidents(db, t('11:30'));
    expect(list.map((i) => i.id)).toEqual(['now']);
    expect(list[0]?.updates.map((u) => u.stage)).toEqual(['announced', 'handling']);
    expect(await visibleIncidents(db, t('11:30'), { id: 'later' })).toEqual([]);
    expect((await visibleIncidents(db, t('14:00'), { id: 'later' }))[0]?.updates).toHaveLength(1);
  });

  it('round-trips km through metres', async () => {
    await insertIncident(db, incident('a', { km: 765.2, kmEnd: 770.0004 }));
    await insertIncident(db, incident('b', { km: 12 }));
    const [a, b] = await visibleIncidents(db, t('23:00'));
    expect(a).toMatchObject({ id: 'a', km: 765.2, kmEnd: 770 });
    expect(b).toMatchObject({ id: 'b', km: 12, kmEnd: null });
  });

  it('visibleIncidentUpdates: window (since, now], only announced incidents', async () => {
    await insertIncident(db, incident('i', { announcedAt: t('10:00') }));
    await insertIncident(db, incident('later', { announcedAt: t('12:00') }));
    await insertIncidentUpdates(db, [
      update('u1', 'i', '10:00', 'announced'),
      update('u2', 'i', '11:00'),
      update('u3', 'i', '13:00', 'reopened'),
      update('u4', 'later', '11:00'),
    ]);
    const now = t('11:30');
    expect((await visibleIncidentUpdates(db, now)).map((u) => u.id)).toEqual(['u1', 'u2']);
    const since = await visibleIncidentUpdates(db, now, { since: t('10:00') });
    expect(since).toEqual([
      {
        id: 'u2',
        incidentId: 'i',
        update: { at: t('11:00'), stage: 'handling', messageVi: 'vi u2', messageEn: 'en u2', expectedClearAt: null, source: null },
      },
    ]);
  });
});

describe('news rows', () => {
  const expiresAt = t('22:00');
  beforeEach(async () => {
    await upsertSource(db, { id: 'tuoitre', name: 'Tuổi Trẻ', kind: 'rss', url: 'https://tuoitre.vn/rss' });
    const article = { sourceId: 'tuoitre', status: 'published' as const, firstSeenAt: t('10:00') };
    await db.insert(newsItems).values([
      { ...article, id: 'n1', url: 'https://tuoitre.vn/n1', title: 'Bài 1', publishedAt: t('09:50') },
      { ...article, id: 'n2', url: 'https://tuoitre.vn/n2', title: 'Bài 2', publishedAt: null, dateOnly: true },
    ]);
    await insertIncident(db, incident('sc', { scenarioId: 'hai-van' }));
    await insertIncidentUpdates(db, [update('sc-u', 'sc', '10:00', 'announced')]);
    const { kind, titleVi, titleEn, placeVi, placeEn, announcedAt } = incident('news');
    await db.insert(incidents).values({ id: 'news', kind, titleVi, titleEn, placeVi, placeEn, announcedAt, kmM: 765200, origin: 'news', expiresAt });
    await db.insert(incidentUpdates).values([
      { ...update('news-u1', 'news', '10:00'), newsItemId: 'n1' },
      { ...update('news-u2', 'news', '10:30'), newsItemId: 'n2' },
    ]);
    await insertRunEvents(db, [
      { id: 'sc-e', trainCode: 'SE3', serviceDate: '2026-12-10', at: t('10:00'), kind: 'resume', scenarioId: 'hai-van' },
      { id: 'news-e', trainCode: 'SE3', serviceDate: '2026-12-10', at: t('10:00'), kind: 'delay', delayMin: 30, incidentId: 'news' },
    ]);
  });

  it('carry their origin, expiry and article; scenario rows have none', async () => {
    const [news, sc] = await visibleIncidents(db, t('23:00'));
    expect(news).toMatchObject({ id: 'news', origin: 'news', expiresAt });
    const source = { name: 'Tuổi Trẻ', url: 'https://tuoitre.vn/n1', publishedAt: t('09:50'), dateOnly: false };
    expect(news?.updates.map((u) => u.source)).toEqual([source, { name: 'Tuổi Trẻ', url: 'https://tuoitre.vn/n2', publishedAt: null, dateOnly: true }]);
    expect(sc).toMatchObject({ id: 'sc', origin: 'scenario', expiresAt: null, updates: [{ source: null }] });
    const updates = await visibleIncidentUpdates(db, t('10:00'));
    expect(updates.map((u) => [u.id, u.update.source])).toEqual([
      ['news-u1', source],
      ['sc-u', null],
    ]);
  });

  it('scenarioOnly leaves them out of every read', async () => {
    const now = t('23:00');
    const only = { scenarioOnly: true };
    expect((await visibleRunEvents(db, now, only)).map((e) => e.id)).toEqual(['sc-e']);
    expect((await visibleIncidents(db, now, only)).map((i) => i.id)).toEqual(['sc']);
    expect(await visibleIncidents(db, now, { ...only, id: 'news' })).toEqual([]);
    expect((await visibleIncidentUpdates(db, now, only)).map((u) => u.id)).toEqual(['sc-u']);
    expect(await visibleRunEvents(db, now)).toHaveLength(2);
  });

  it('skipOldNews leaves out news expired more than 24 h ago and reports of runs long gone', async () => {
    await insertRunEvents(db, [
      { id: 'sc-old', trainCode: 'SE3', serviceDate: '2026-12-01', at: t('01:00'), kind: 'resume', scenarioId: 'hai-van' },
    ]);
    const report = { trainCode: 'SE3', at: t('01:00'), kind: 'delay' as const, delayMin: 5, newsItemId: 'n1' };
    await db.insert(runEvents).values([
      { ...report, id: 'gone', serviceDate: '2026-12-01' },
      { ...report, id: 'near', serviceDate: '2026-12-07' },
    ]);
    const old = new Date(expiresAt.getTime() + 24 * 3_600_000);
    const later = new Date(old.getTime() + 1);
    const skip = { skipOldNews: true };
    expect((await visibleIncidents(db, old, skip)).map((i) => i.id)).toEqual(['news', 'sc']);
    expect((await visibleIncidentUpdates(db, old, skip)).map((u) => u.id)).toEqual(['news-u1', 'sc-u', 'news-u2']);
    expect((await visibleIncidents(db, later, skip)).map((i) => i.id)).toEqual(['sc']);
    expect((await visibleIncidentUpdates(db, later, skip)).map((u) => u.id)).toEqual(['sc-u']);
    expect((await visibleRunEvents(db, later, skip)).map((e) => e.id)).toEqual(['near', 'sc-old', 'news-e', 'sc-e']);
    // Without it, and by id, an old incident is still there.
    expect((await visibleIncidents(db, later, { id: 'news' })).map((i) => i.updates.length)).toEqual([2]);
  });

  it('stay when a scenario is deleted', async () => {
    await deleteScenarioRows(db, 'hai-van');
    expect(await storedScenarioId(db)).toBeNull();
    expect((await visibleIncidents(db, t('23:00'))).map((i) => [i.id, i.updates.length])).toEqual([['news', 2]]);
    expect((await visibleRunEvents(db, t('23:00'))).map((e) => e.id)).toEqual(['news-e']);
  });
});

describe('deleteScenarioRows', () => {
  it('removes only that scenario, cascading updates and incident-linked events', async () => {
    await insertIncident(db, incident('s1', { scenarioId: 'hai-van' }));
    await insertIncident(db, incident('keep'));
    await insertIncidentUpdates(db, [update('u1', 's1', '10:00', 'announced'), update('u2', 'keep', '10:00', 'announced')]);
    await insertRunEvents(db, [
      { id: 'e1', trainCode: 'SE3', serviceDate: '2026-12-10', at: t('10:00'), kind: 'stop', incidentId: 's1', scenarioId: 'hai-van' },
      { id: 'e2', trainCode: 'SE3', serviceDate: '2026-12-10', at: t('10:00'), kind: 'delay', delayMin: 5 },
    ]);
    await deleteScenarioRows(db, 'hai-van');
    expect((await visibleIncidents(db, t('23:00'))).map((i) => i.id)).toEqual(['keep']);
    expect((await db.select().from(incidentUpdates)).map((u) => u.id)).toEqual(['u2']);
    expect((await db.select().from(runEvents)).map((e) => e.id)).toEqual(['e2']);
  });
});

describe('storedScenarioId', () => {
  it('is null without scenario rows and names the stored scenario, future rows included', async () => {
    await insertRunEvents(db, [{ id: 'plain', trainCode: 'SE3', serviceDate: '2026-12-10', at: t('10:00'), kind: 'resume' }]);
    expect(await storedScenarioId(db)).toBeNull();
    await insertIncident(db, incident('s1', { scenarioId: 'hai-van-1', announcedAt: t('23:00') }));
    expect(await storedScenarioId(db)).toBe('hai-van-1');
    await insertRunEvents(db, [
      { id: 'e', trainCode: 'SE3', serviceDate: '2026-12-10', at: t('23:00'), kind: 'resume', scenarioId: 'hai-van-2' },
    ]);
    expect(await storedScenarioId(db)).toBe('hai-van-2');
    await deleteScenarioRows(db, 'hai-van-2');
    await deleteScenarioRows(db, 'hai-van-1');
    expect(await storedScenarioId(db)).toBeNull();
  });
});

describe('demo clock', () => {
  it('sets, upserts, gets and clears', async () => {
    expect(await getDemoClock(db)).toBeNull();
    const a = { anchorReal: t('01:00'), anchorDemo: t('08:00'), speed: 1 };
    await setDemoClock(db, a);
    expect(await getDemoClock(db)).toEqual(a);
    const b = { anchorReal: t('02:00'), anchorDemo: t('09:00'), speed: 30.5 };
    await setDemoClock(db, b);
    expect(await getDemoClock(db)).toEqual(b);
    await setDemoClock(db, null);
    expect(await getDemoClock(db)).toBeNull();
  });
});

describe('line points', () => {
  const data = { stations: [station('AAA'), station('BBB')], trains: [train('SE1')] };
  const track = [
    { lat: 21, lng: 105.8, km: 0 },
    { lat: 20.5, lng: 105.9, km: 60.123456789 },
  ];

  it('seedDataset replaces the track when given and leaves it when absent', async () => {
    expect(await listLinePoints(db)).toEqual([]);
    await seedDataset(db, { ...data, track });
    expect(await listLinePoints(db)).toEqual(track);
    await seedDataset(db, data);
    expect(await listLinePoints(db)).toEqual(track);
    const shorter = [{ lat: 1, lng: 2, km: 3 }];
    await seedDataset(db, { ...data, track: shorter });
    expect(await listLinePoints(db)).toEqual(shorter);
  });

  it('re-seeding the timetable keeps run_events', async () => {
    await insertRunEvents(db, [
      { id: 'e', trainCode: 'SE1', serviceDate: '2026-12-10', at: t('10:00'), kind: 'delay', delayMin: 5 },
      { id: 'gone', trainCode: 'SE99', serviceDate: '2026-12-10', at: t('10:00'), kind: 'resume' },
    ]);
    await seedDataset(db, data);
    await seedDataset(db, { stations: [station('AAA'), station('BBB')], trains: [train('SE2')] });
    expect((await visibleRunEvents(db, t('23:00'))).map((r) => r.id)).toEqual(['e', 'gone']);
  });
});
