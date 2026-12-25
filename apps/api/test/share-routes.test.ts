import { buildTripLink, formatVnLocal, type RunDetailDto, type Train } from '@vr/core';
import { createDb, migrate, seedDataset, type Db } from '@vr/db';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { DemoClock } from '../src/clock';
import { DATE, insertScript, liveDb, SE3, stations, vn } from './live-fixtures';

const now = () => vn('2026-12-11 09:40');
let app: ReturnType<typeof createApp>;
let db: Db;
beforeAll(async () => {
  db = await liveDb();
  await insertScript(db);
  app = createApp(db, { now, publicBase: 'https://share.example' });
}, 30_000);

const get = async (path: string) => {
  const res = await app.request(path);
  return { status: res.status, type: res.headers.get('content-type'), html: await res.text() };
};

describe('GET /t/:code', () => {
  it('renders the run with its status, OG tags and an app link', async () => {
    const { status, type, html } = await get(`/t/SE3?date=${DATE}&from=HUE&to=SGO`);
    expect(status).toBe(200);
    expect(type).toContain('text/html');
    expect(html).toContain('<h1>Tàu SE3</h1>');
    expect(html).toContain('<div class="status late">Đang dừng');
    expect(html).not.toContain('mô phỏng');
    expect(html).toContain('property="og:title"');
    expect(html).toContain(`content="https://share.example/t/SE3?date=${DATE}&amp;from=HUE&amp;to=SGO"`);
    expect(html).toContain(`href="vr://train/SE3?service=${DATE}&amp;from=HUE&amp;to=SGO"`);
    expect(html).toContain('Dữ liệu lúc 09:40');
  });

  describe('its times', () => {
    const hhmm = (iso: string) => formatVnLocal(new Date(iso)).slice(11);
    const at = async (time: string, query = '') => {
      const then = createApp(db, { now: () => vn(time) });
      const run = (await (await then.request(`/trains/SE3/live?date=${DATE}`)).json()) as RunDetailDto;
      return { run, page: async (q = query) => (await then.request(`/t/SE3?date=${DATE}${q}`)).text() };
    };

    it('are the arrival at the destination, not the departure from there, also for a train with Đ in its code', async () => {
      const own = await createDb('pglite:memory');
      await migrate(own);
      const HD1: Train = {
        ...SE3,
        code: 'HĐ1',
        stops: [
          { stationCode: 'HUE', seq: 1, dayOffset: 0, arrMin: null, depMin: 8 * 60, km: 688 },
          { stationCode: 'DNA', seq: 2, dayOffset: 0, arrMin: 10 * 60 + 40, depMin: 11 * 60, km: 791 },
          { stationCode: 'NTR', seq: 3, dayOffset: 0, arrMin: 20 * 60, depMin: null, km: 1315 },
        ],
      };
      await seedDataset(own, { stations, trains: [HD1] });
      const then = createApp(own, { now: () => vn(`${DATE} 09:00`) });
      const res = await then.request(`${buildTripLink('', { code: 'HĐ1', service: DATE, to: 'DNA' })}`);
      expect(res.status).toBe(200);
      const html = await res.text();
      expect(html).toContain('<tr><td>Đến Đà Nẵng</td><td>10:40</td></tr>');
      expect(html).toContain('Ga kế tiếp: <b>Đà Nẵng</b>, đến 10:40');
      expect(html).toContain('Theo lịch');
      expect(html).not.toContain('Đúng giờ');
    });

    it('say so when only the earliest is known, and where the train stands', async () => {
      const seen = { earliest: 0, standing: 0 };
      for (let m = 0; m < 24 * 60; m += 7) {
        const { run, page } = await at(`2026-12-11 ${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
        const last = run.stops.at(-1)!;
        if (!last.expectedArriveAt && last.arriveNotBefore && seen.earliest++ === 0) expect(await page()).toContain(`sớm nhất ${hhmm(last.arriveNotBefore)}`);
        if (run.atStationCode && seen.standing++ === 0) {
          const html = await page();
          expect(html).toContain('Đang ở ga <b>');
          expect(html).not.toContain('Ga kế tiếp');
        }
      }
      expect(seen.earliest).toBeGreaterThan(0);
      expect(seen.standing).toBeGreaterThan(0);
    });
  });

  it('says that a demo is a simulation', async () => {
    const clock = new DemoClock();
    clock.set(now(), 0);
    const res = await createApp(db, { now: () => clock.now(), clock }).request(`/t/SE3?date=${DATE}`);
    expect(await res.text()).toContain('mô phỏng');
  });

  it('404s on an unknown train, a bad date or a date with no run', async () => {
    expect((await get(`/t/ZZ9?date=${DATE}`)).status).toBe(404);
    expect((await get('/t/SE3?date=2026-02-30')).status).toBe(404);
    expect((await get('/t/SE3')).status).toBe(404);
    expect((await get('/t/SE3?date=2020-01-01')).status).toBe(404);
  });

  it('never echoes raw input', async () => {
    const { html } = await get(`/t/SE3?date=${DATE}&from=%22%3E%3Cscript%3E&to=<img onerror=x>`);
    expect(html).not.toContain('<script>');
    expect(html).not.toContain("<img");
  });
});
