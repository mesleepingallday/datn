import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Db } from '@vr/db';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_DIST } from '../src/admin/page';
import { createApp } from '../src/app';

const INDEX = '<!doctype html><title>Admin</title>';
let root: string;
let distDir: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'vr-admin-page-'));
  distDir = join(root, 'dist');
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  vi.restoreAllMocks();
});

function build(): void {
  mkdirSync(join(distDir, 'assets'), { recursive: true });
  writeFileSync(join(distDir, 'index.html'), INDEX);
  writeFileSync(join(distDir, 'favicon.svg'), '<svg/>');
  writeFileSync(join(distDir, 'assets', 'index-abc123.js'), 'console.log(1)');
}
// The page reads no data, so the database is never touched.
const page = () => createApp({} as Db, { clientIp: () => '127.0.0.1', trustProxyHops: 0, admin: { emails: ['boss@example.com'], distDir } });

describe('the built page', () => {
  it.each(['/admin', '/admin/', '/admin/accounts', '/admin/accounts/abc', '/admin/index.html'])('serves index.html at %s, never cached', async (path) => {
    build();
    const res = await page().request(path);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/^text\/html/);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.text()).toBe(INDEX);
  });

  it('serves hashed assets for a year, and other files without that', async () => {
    build();
    const js = await page().request('/admin/assets/index-abc123.js');
    expect(js.status).toBe(200);
    expect(js.headers.get('content-type')).toMatch(/javascript/);
    expect(js.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(await js.text()).toBe('console.log(1)');
    const icon = await page().request('/admin/favicon.svg');
    expect(icon.status).toBe(200);
    expect(icon.headers.get('content-type')).toMatch(/^image\/svg\+xml/);
    expect(icon.headers.get('cache-control') ?? '').not.toContain('immutable');
  });

  it('answers 404 for a file that is not there, and does not let it be cached', async () => {
    build();
    for (const path of ['/admin/assets/index-old.js', '/admin/assets/nope', '/admin/assets', '/admin/assets/', '/admin/nope.png']) {
      const res = await page().request(path);
      expect(res.status, path).toBe(404);
      expect(await res.json()).toEqual({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
      expect(res.headers.get('cache-control'), path).toBeNull();
    }
  });

  it('serves nothing outside distDir', async () => {
    build();
    writeFileSync(join(root, 'secret.txt'), 'secret');
    for (const path of ['/admin/../secret.txt', '/admin/%2e%2e/secret.txt', '/admin/..%2fsecret.txt', '/admin/..%5csecret.txt', '/admin/assets/..%5c..%5csecret.txt', '/admin/assets/%252e%252e/%252e%252e/secret.txt']) {
      const res = await page().request(`http://localhost${path}`);
      expect(res.status, path).toBe(404);
      expect(await res.text(), path).not.toContain('secret');
    }
  });

  it('sends the security headers with the page, its files and the API', async () => {
    build();
    for (const path of ['/admin', '/admin/assets/index-abc123.js', '/admin/api/me']) {
      const res = await page().request(path);
      expect(res.headers.get('content-security-policy'), path).toBe(
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      );
      expect(res.headers.get('x-content-type-options'), path).toBe('nosniff');
    }
    expect((await page().request('/stations/nope/x')).headers.get('content-security-policy')).toBeNull();
  });

  it('answers only GET and HEAD', async () => {
    build();
    expect((await page().request('/admin', { method: 'HEAD' })).status).toBe(200);
    expect((await page().request('/admin', { method: 'POST' })).status).toBe(404);
  });
});

describe('without a build', () => {
  it('says how to make one, and serves it as soon as it is there', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const app = page();
    const res = await app.request('/admin');
    expect(res.status).toBe(503);
    expect(res.headers.get('content-type')).toMatch(/^text\/html/);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.text()).toContain('pnpm admin:build');
    expect((await app.request('/admin/assets/index-abc123.js')).status).toBe(404);
    expect(error).not.toHaveBeenCalled(); // an unbuilt checkout starts without an error in the log

    build();
    const built = await app.request('/admin');
    expect(built.status).toBe(200);
    expect(await built.text()).toBe(INDEX);
    expect((await app.request('/admin/assets/index-abc123.js')).status).toBe(200);
  });
});

it('ADMIN_DIST is apps/admin/dist', () => {
  expect(ADMIN_DIST.replaceAll('\\', '/')).toMatch(/\/apps\/admin\/dist$/);
});
