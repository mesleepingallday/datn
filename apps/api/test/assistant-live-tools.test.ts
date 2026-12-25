import {
  createDb,
  incidents,
  insertIncident,
  insertIncidentUpdates,
  insertRunEvents,
  migrate,
  newsItems,
  seedDataset,
  type Db,
} from '@vr/db';
import { beforeAll, describe, expect, it } from 'vitest';
import { runTool } from '../src/assistant/tools';
import { DATE, insertNews, insertScript, liveDb, SE3, stations, vn } from './live-fixtures';

// SE3 of the 10th is stopped by the fallen tree; its 10:05 reopening and 10:10 resume are still ahead.
const now = vn('2026-12-11 09:40');
const ctx = { today: '2026-12-11', now, demo: false, publishesNews: true };

let db: Db;
beforeAll(async () => {
  db = await liveDb();
  await insertScript(db);
  // Announced after `now`: must not show anywhere.
  await insertIncident(db, {
    id: 'inc-late',
    kind: 'landslide',
    km: 1200,
    titleVi: 'Sạt lở',
    titleEn: 'Landslide',
    placeVi: 'Phú Yên',
    placeEn: 'Phu Yen',
    announcedAt: vn('2026-12-11 11:00'),
  });
  await insertIncidentUpdates(db, [
    { id: 'late-1', incidentId: 'inc-late', at: vn('2026-12-11 11:00'), stage: 'announced', messageVi: 'vi', messageEn: 'en' },
  ]);
}, 30_000);

const fallenTree = {
  id: 'inc-1',
  origin: 'scenario',
  kind: 'fallen_tree',
  title: 'Cây đổ',
  place: 'đèo Hải Vân',
  kmLabel: 'Km 765+200',
  section: { prev: 'Huế', next: 'Đà Nẵng' },
  stage: 'handling',
  active: true,
  stale: false,
  expectedClearAt: '11/12 10:50',
  affected: [{ train: 'SE3', serviceDate: DATE }],
};

describe('train_status', () => {
  it('summarises a stopped run from the feed visible at now', async () => {
    const r = (await runTool(db, 'train_status', { code: 'se 3', date: DATE }, ctx)) as Record<string, unknown>;
    expect(r).toMatchObject({
      train: 'SE3',
      serviceDate: DATE,
      from: 'Hà Nội',
      to: 'Sài Gòn',
      status: 'stopped',
      basis: 'reported',
      phase: 'stopped',
      section: { prev: 'Huế', next: 'Đà Nẵng' },
      stoppedSince: '11/12 09:00',
      expectedResumeAt: '11/12 10:50',
      incidents: [fallenTree],
      lastReportAt: '11/12 09:00',
      note: expect.stringMatching(/timetable.*ước tính.*dự kiến/is),
    });
    expect(r.kmLabel).toMatch(/^Km \d+\+\d{3}$/);
    expect(r).not.toHaveProperty('atStation');
    const next = r.nextStops as Array<Record<string, unknown>>;
    expect(next.map((s) => s.station)).toEqual(['Đà Nẵng', 'Nha Trang', 'Sài Gòn']);
    expect(next[0]).toMatchObject({ scheduled: '11/12 10:00', expected: expect.stringMatching(/^\d\d\/\d\d \d\d:\d\d$/) });
    expect(JSON.stringify(r)).not.toContain('inc-late');
  });

  it('defaults to the run on the line now', async () => {
    expect(await runTool(db, 'train_status', { code: 'SE3' }, ctx)).toMatchObject({ serviceDate: DATE, status: 'stopped' });
  });

  it('gives the arrival and the departure apart where the timetable has both', async () => {
    const own = await createDb('pglite:memory');
    await migrate(own);
    // Stands at Đà Nẵng from 09:20 to 10:00.
    const stops = SE3.stops.map((s) => (s.stationCode === 'DNA' ? { ...s, arrMin: 560 } : s));
    await seedDataset(own, { stations, trains: [{ ...SE3, code: 'SE24', stops }] });
    const nextStops = async (at: string) => {
      const r = (await runTool(own, 'train_status', { code: 'SE24', date: DATE }, { ...ctx, now: vn(`2026-12-11 ${at}`) })) as any;
      return r.nextStops;
    };

    const [dna, ntr] = await nextStops('08:30');
    expect(dna).toEqual({
      station: 'Đà Nẵng',
      arrival: { scheduled: '11/12 09:20', expected: '11/12 09:20' },
      departure: { scheduled: '11/12 10:00', expected: '11/12 10:00' },
      delayMin: 0,
    });
    // One published time: as it was.
    expect(ntr).toEqual({ station: 'Nha Trang', scheduled: '11/12 20:00', expected: '11/12 20:00', delayMin: 0 });

    await insertRunEvents(own, [
      { id: 's1', trainCode: 'SE24', serviceDate: DATE, at: vn('2026-12-11 09:50'), kind: 'stop', scenarioId: 'x' },
    ]);
    expect((await nextStops('10:15'))[0]).toEqual({
      station: 'Đà Nẵng',
      trainIsHere: true,
      arrival: { scheduled: '11/12 09:20', arrived: '11/12 09:20' },
      departure: { scheduled: '11/12 10:00', expected: null, notBefore: '11/12 10:25' },
      delayMin: 25,
    });
  }, 30_000);

  it('returns service errors as data', async () => {
    expect(await runTool(db, 'train_status', { code: 'XX9' }, ctx)).toEqual({
      error: { code: 'TRAIN_NOT_FOUND', message: 'Train not found' },
    });
    expect(await runTool(db, 'train_status', { code: 'SE7', date: '2026-12-11' }, ctx)).toMatchObject({
      error: { code: 'RUN_NOT_FOUND' },
    });
  });
});

describe('incidents', () => {
  it('does not pass "none known" for "none" while no news is published, except in a demo', async () => {
    const early = { ...ctx, now: vn('2026-12-01 09:00'), today: '2026-12-01', publishesNews: false };
    const answer = (c: typeof ctx) => runTool(db, 'incidents', {}, c);
    expect(await answer(early)).toMatchObject({ incidents: [], note: expect.stringMatching(/not being tracked/), source: expect.stringMatching(/not being tracked/) });
    expect(JSON.stringify(await answer({ ...early, demo: true }))).not.toContain('not being tracked');
    expect(JSON.stringify(await answer({ ...early, publishesNews: true }))).not.toContain('not being tracked');
  });

  it('lists visible incidents only, with stage, clear time and affected runs', async () => {
    expect(await runTool(db, 'incidents', {}, ctx)).toEqual({ incidents: [fallenTree], source: expect.any(String) });
    expect(await runTool(db, 'incidents', { active: true }, ctx)).toMatchObject({ incidents: [fallenTree] });
  });

  it('says so when nothing is reported yet', async () => {
    expect(await runTool(db, 'incidents', {}, { ...ctx, now: vn('2026-12-11 08:30') })).toMatchObject({
      incidents: [],
      note: expect.stringMatching(/North–South line.*other lines are not tracked/),
    });
  });
});

describe('news incidents', () => {
  let own: Db;
  beforeAll(async () => {
    own = await liveDb();
    await insertScript(own);
    await insertNews(own);
  }, 30_000);

  it('name each article once, and the runs that have to pass', async () => {
    const r = (await runTool(own, 'incidents', { active: true }, ctx)) as { incidents: Record<string, unknown>[] };
    expect(r.incidents.map((i) => i.id)).toEqual(['news-1', 'inc-1']);
    expect(r.incidents[0]).toMatchObject({
      origin: 'news',
      stale: false,
      sources: [
        { outlet: 'Tuổi Trẻ', url: 'https://tuoitre.vn/a', publishedAt: '11/12 08:50' },
        { outlet: 'VnExpress', url: 'https://vnexpress.net/b', publishedAt: '11/12 09:25' },
      ],
      affected: expect.arrayContaining([{ train: 'SE3', serviceDate: DATE }]),
    });
    expect(r.incidents[1]).not.toHaveProperty('sources');
    const status = await runTool(own, 'train_status', { code: 'SE4' }, ctx);
    expect(status).toMatchObject({ basis: 'timetable', incidents: [{ id: 'news-1', sources: [{ outlet: 'Tuổi Trẻ' }, { outlet: 'VnExpress' }] }] });
  });

  it('give only the day of an article without a time', async () => {
    const dated = await liveDb();
    await insertNews(dated);
    await dated.update(newsItems).set({ dateOnly: true });
    const r = await runTool(dated, 'incidents', {}, ctx);
    expect(r).toMatchObject({ incidents: [{ sources: [{ publishedAt: '11/12' }, { publishedAt: '11/12' }] }] });
  });

  it('list the 10 newest, and say so', async () => {
    const many = await liveDb();
    const text = { titleVi: '', titleEn: '', placeVi: '', placeEn: '' };
    const row = (i: number) => ({ ...text, id: `n${i}`, kind: 'other' as const, kmM: 1000, announcedAt: new Date(now.getTime() - i * 60_000), origin: 'news' as const, expiresAt: vn('2026-12-12 09:00') });
    await many.insert(incidents).values(Array.from({ length: 10 }, (_, i) => row(i)));
    expect(await runTool(many, 'incidents', {}, ctx)).not.toHaveProperty('note');
    await many.insert(incidents).values([row(10), row(11)]);
    const r = (await runTool(many, 'incidents', {}, ctx)) as { incidents: { id: string }[]; note: string };
    expect(r.incidents.map((i) => i.id)).toEqual(Array.from({ length: 10 }, (_, i) => `n${i}`));
    expect(r.note).toMatch(/10 newest of 12/);
  });

  it('are named when they went quiet, for a question about now', async () => {
    const later = { ...ctx, now: vn('2026-12-12 10:00'), today: '2026-12-12' };
    const news = await liveDb();
    await insertNews(news);
    const r = await runTool(news, 'incidents', { active: true }, later);
    expect(r).toMatchObject({ incidents: [], withoutRecentReports: [{ id: 'news-1' }], note: expect.stringMatching(/may still be closed/) });
  });

  it('do not exist in a demo', async () => {
    const demo = { ...ctx, demo: true };
    expect(await runTool(own, 'incidents', {}, demo)).toMatchObject({ incidents: [{ id: 'inc-1' }], source: expect.stringMatching(/simulated/i) });
    expect(await runTool(own, 'train_status', { code: 'SE4' }, demo)).toMatchObject({ incidents: [] });
    expect(JSON.stringify(await runTool(own, 'incidents', {}, demo))).not.toContain('news');
  });
});
