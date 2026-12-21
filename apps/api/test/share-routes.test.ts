import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { DATE, insertScript, liveDb, vn } from './live-fixtures';

const now = () => vn('2026-12-11 09:40');
let app: ReturnType<typeof createApp>;
beforeAll(async () => {
  const db = await liveDb();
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
