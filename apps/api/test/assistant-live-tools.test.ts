import { createDb, insertIncident, insertIncidentUpdates, insertRunEvents, migrate, seedDataset, type Db } from '@vr/db';
import { beforeAll, describe, expect, it } from 'vitest';
import { runTool } from '../src/assistant/tools';
import { DATE, insertScript, liveDb, SE3, stations, vn } from './live-fixtures';

// SE3 of the 10th is stopped by the fallen tree; its 10:05 reopening and 10:10 resume are still ahead.
const now = vn('2026-12-11 09:40');
const ctx = { today: '2026-12-11', now };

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
  kind: 'fallen_tree',
  title: 'Cây đổ',
  place: 'đèo Hải Vân',
  kmLabel: 'Km 765+200',
  section: { prev: 'Huế', next: 'Đà Nẵng' },
  stage: 'handling',
  active: true,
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
      phase: 'stopped',
      section: { prev: 'Huế', next: 'Đà Nẵng' },
      stoppedSince: '11/12 09:00',
      expectedResumeAt: '11/12 10:50',
      incidents: [fallenTree],
      lastReportAt: '11/12 09:00',
      note: expect.stringMatching(/simulated.*ước tính.*dự kiến/is),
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
