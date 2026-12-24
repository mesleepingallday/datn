// End-to-end over the real curated dataset (data/curated), seeded into an in-memory PGlite.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createDb, migrate, seedDataset, validateDataset } from '@vr/db';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';

const dir = fileURLToPath(new URL('../../../data/curated/', import.meta.url));
const read = (name: string): unknown => JSON.parse(readFileSync(`${dir}${name}`, 'utf8'));

let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  const result = validateDataset(read('stations.json'), read('trains.json'));
  if (!result.ok) throw new Error(`curated dataset is invalid:\n${result.errors.join('\n')}`);
  const db = await createDb('pglite:memory');
  await migrate(db);
  await seedDataset(db, result.data);
  app = createApp(db);
}, 30_000);

const get = async (path: string) => {
  const res = await app.request(path);
  return { status: res.status, body: (await res.json()) as any };
};
const search = (from: string, to: string, date = '2026-12-01') =>
  get(`/search?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&date=${date}`);
const hm = (h: number, m: number) => h * 60 + m;
const stopAt = (train: any, code: string) => train.stops.find((s: any) => s.stationCode === code);

describe('curated dataset', () => {
  it('SE1: Hà Nội dep 21:45 day 0, Huế dep 10:30 day 1, Sài Gòn arr 06:30 day 2', async () => {
    const { status, body } = await get('/trains/SE1');
    expect(status).toBe(200);
    expect(body.stops[0]).toMatchObject({ stationCode: 'HNO', dayOffset: 0, arrMin: null, depMin: hm(21, 45) });
    expect(stopAt(body, 'HUE')).toMatchObject({ dayOffset: 1, depMin: hm(10, 30) });
    expect(body.stops.at(-1)).toMatchObject({ stationCode: 'SGO', dayOffset: 2, arrMin: hm(6, 30), depMin: null });
  });

  it('SE4 spot-check: Sài Gòn dep 19:20, Đà Nẵng dep 12:28 day 1, Hà Nội 04:36 day 2', async () => {
    const { body } = await get('/trains/SE4');
    expect(body.stops[0]).toMatchObject({ stationCode: 'SGO', dayOffset: 0, depMin: hm(19, 20) });
    expect(stopAt(body, 'DNA')).toMatchObject({ dayOffset: 1, depMin: hm(12, 28) });
    expect(body.stops.at(-1)).toMatchObject({ stationCode: 'HNO', dayOffset: 2, arrMin: hm(4, 36) });
  });

  it('SE7 spot-check: Hà Nội dep 06:00, Đông Hà dep 18:25 day 0, Sài Gòn 17:00 day 1', async () => {
    const { body } = await get('/trains/SE7');
    expect(body.stops[0]).toMatchObject({ stationCode: 'HNO', dayOffset: 0, depMin: hm(6, 0) });
    expect(stopAt(body, 'DHA')).toMatchObject({ dayOffset: 0, depMin: hm(18, 25) });
    expect(body.stops.at(-1)).toMatchObject({ stationCode: 'SGO', dayOffset: 1, arrMin: hm(17, 0) });
  });

  it('Hà Nội → Sài Gòn returns the five southbound SE trains in departure order', async () => {
    const { status, body } = await search('Hà Nội', 'Sài Gòn');
    expect(status).toBe(200);
    expect(body.map((j: any) => j.trainCode)).toEqual(['SE7', 'SE5', 'SE9', 'SE3', 'SE1']);
    expect(body[0]).toMatchObject({ departLocal: '2026-12-01 06:00', arriveLocal: '2026-12-02 17:00' });
  });

  it('English and code-like inputs give the same result', async () => {
    const vi = (await search('Hà Nội', 'Sài Gòn')).body;
    for (const [from, to] of [
      ['Hanoi', 'Saigon'],
      ['HN', 'SG'],
      ['hno', 'sgo'],
      ['Ha Noi', 'Ho Chi Minh'],
      ['Hà Nội', 'TP HCM'],
    ] as const) {
      expect((await search(from, to)).body, `${from} → ${to}`).toEqual(vi);
    }
  });

  it('Trà Kiệu → Đà Nẵng is served only by SE10', async () => {
    const { body } = await search('TKI', 'DNA');
    expect(body.map((j: any) => j.trainCode)).toEqual(['SE10']);
  });

  it('SE6 Đà Nẵng → Huế boards after midnight on the requested date', async () => {
    const { body } = await search('Danang', 'Hue');
    const se6 = body.find((j: any) => j.trainCode === 'SE6');
    expect(se6).toMatchObject({
      serviceDate: '2026-11-30',
      boardingDate: '2026-12-01',
      departAt: '2026-11-30T19:01:00.000Z',
      departLocal: '2026-12-01 02:01',
      arriveLocal: '2026-12-01 04:49',
    });
  });

  it('resolves common real-world names', async () => {
    const one = async (q: string) => (await search(q, 'HNO')).status;
    for (const q of ['DN', 'Danang', 'Đà Nẵng', 'Mương Mán', 'Bình Thuận', 'Thành phố Hồ Chí Minh', 'TPHCM']) {
      expect(await one(q), q).toBe(200);
    }
    expect((await get('/stations?q=Hanoi')).body.map((s: any) => s.code)).toEqual(['HNO']);
    expect((await get(`/stations?q=${encodeURIComponent('Phan Thiết')}`)).body.map((s: any) => s.code)).toEqual(['PTH']);
  });

  it('"Đồng" is ambiguous (Đông Anh, Đồng Đăng, Đông Hà, Đồng Hới, Đồng Lê)', async () => {
    const { status, body } = await search('Đồng', 'Sài Gòn');
    expect(status).toBe(400);
    expect(body.error.code).toBe('AMBIGUOUS_STATION');
    expect(body.error.candidates.map((c: any) => c.code)).toEqual(['DAN', 'DDA', 'DHA', 'DHO', 'DLE']);
  });
});
