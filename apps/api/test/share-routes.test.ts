import { formatVnLocal, type RunDetailDto } from '@vr/core';
import type { Db } from '@vr/db';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { DATE, insertScript, liveDb, vn } from './live-fixtures';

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
    expect(html).toMatch(/Đúng giờ|Trễ \d+ phút|Đang dừng|Chưa khởi hành|Đã đến/);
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

    it('are the arrival at the destination, not the departure from there', async () => {
      const { run, page } = await at(`${DATE} 20:00`); // before the incident
      const s = run.stops.find((x) => !x.passed && x.expectedArriveAt && x.expectedAt && hhmm(x.expectedArriveAt) !== hhmm(x.expectedAt))!;
      expect(await page(`&to=${s.stationCode}`)).toMatch(new RegExp(`<tr><td>Đến [^<]*</td><td>${hhmm(s.expectedArriveAt!)}`));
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
