import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDb, migrate, type Db } from '@vr/db';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { isLoopback } from '../src/admin/access';
import { createApp, type AppOptions } from '../src/app';
import type { Auth } from '../src/auth/auth';
import { adminOrigins, parseAdminEmails } from '../src/auth/env';
import { signUpAndConfirm, testAuth } from './auth-helpers';

let db: Db;
let auth: Auth;
let distDir: string;
let operator: string;
let passenger: string;

const PATHS = ['/admin', '/admin/api/me'];
const emails = parseAdminEmails({ ADMIN_EMAILS: ' Boss@Example.com , ,other@example.com' });

beforeAll(async () => {
  db = await createDb('pglite:memory');
  await migrate(db);
  const t = testAuth(db);
  auth = t.auth;
  distDir = mkdtempSync(join(tmpdir(), 'vr-admin-'));
  writeFileSync(join(distDir, 'index.html'), '<!doctype html><title>Admin</title>');
  const app = createApp(db, { auth });
  operator = await signUpAndConfirm(app, t.mailer, 'boss@example.com', undefined, 'Boss');
  passenger = await signUpAndConfirm(app, t.mailer, 'passenger@example.com');
}, 30_000);
afterAll(() => rmSync(distDir, { recursive: true, force: true }));

/** An app an operator on this machine can use; `over` breaks one thing. */
const appWith = (over: AppOptions = {}) => createApp(db, { auth, clientIp: () => '127.0.0.1', trustProxyHops: 0, admin: { emails, distDir }, ...over });
const get = (path: string, headers: Record<string, string> = {}, over?: AppOptions) => appWith(over).request(path, { headers: { cookie: operator, ...headers } });
const codeOf = async (res: Response) => ((await res.json()) as { error: { code: string } }).error.code;
/** Nothing in the answer, headers included, differs from that of a path that does not exist. */
async function expectUnknownRoute(res: Response, origin?: string): Promise<void> {
  const nope = await appWith().request('/nope', { headers: origin === undefined ? {} : { origin } });
  expect(res.status).toBe(404);
  expect(await res.text()).toBe(await nope.text());
  expect([...res.headers]).toEqual([...nope.headers]);
}

describe('ADMIN_EMAILS', () => {
  it('is a list: trimmed, lower case, without blanks', () => {
    expect(emails).toEqual(['boss@example.com', 'other@example.com']);
    expect(parseAdminEmails({})).toEqual([]);
    expect(parseAdminEmails({ ADMIN_EMAILS: ' , ' })).toEqual([]);
  });

  it('adds the page and the Vite dev server to the trusted origins, only when set', () => {
    expect(adminOrigins({})).toEqual([]);
    expect(adminOrigins({ ADMIN_EMAILS: ' , ', PORT: '4000' })).toEqual([]);
    const sorted = (env: Record<string, string>) => adminOrigins({ ADMIN_EMAILS: 'boss@example.com', ...env }).sort();
    expect(sorted({})).toEqual(['http://127.0.0.1:3000', 'http://127.0.0.1:5174', 'http://localhost:3000', 'http://localhost:5174']);
    expect(sorted({ PORT: '4000' })).toEqual(['http://127.0.0.1:4000', 'http://127.0.0.1:5174', 'http://localhost:4000', 'http://localhost:5174']);
    // A browser leaves the default port out of Origin.
    expect(sorted({ PORT: '80' })).toEqual(['http://127.0.0.1', 'http://127.0.0.1:5174', 'http://localhost', 'http://localhost:5174']);
  });
});

it('isLoopback knows 127.0.0.0/8, ::1 and mapped 127.x, and nothing that only looks like them', () => {
  for (const ip of ['127.0.0.1', '127.8.9.10', '::1', '::ffff:127.0.0.1', '::FFFF:127.0.0.1']) expect(isLoopback(ip), ip).toBe(true);
  for (const ip of [undefined, '', '0.0.0.0', '192.168.1.5', '::ffff:10.0.0.1', '127.evil.example', '127.0.0.1.evil.example', '1127.0.0.1', '::', 'fe80::1', 'localhost']) {
    expect(isLoopback(ip), String(ip)).toBe(false);
  }
});

describe.each(PATHS)('%s', (path) => {
  it('opens for an operator on this machine', async () => {
    expect((await get(path)).status).toBe(200);
  });

  it('is an unknown route without ADMIN_EMAILS', async () => {
    await expectUnknownRoute(await get(path, {}, { admin: undefined }));
    await expectUnknownRoute(await get(path, {}, { admin: { emails: [], distDir } }));
  });

  it.each(['192.168.1.5', undefined, '::ffff:10.0.0.1'])('is an unknown route from %s', async (ip) => {
    await expectUnknownRoute(await get(path, {}, { clientIp: () => ip }));
  });

  it.each(['127.0.0.1', '::1', '::ffff:127.0.0.1'])('opens from %s', async (ip) => {
    expect((await get(path, {}, { clientIp: () => ip })).status).toBe(200);
  });

  // The address comes from a (faked) socket here, as in production: a local proxy or tunnel connects from loopback.
  const viaSocket = (hops: number, headers: Record<string, string> = {}, remoteAddress = '127.0.0.1') =>
    appWith({ clientIp: undefined, trustProxyHops: hops }).request(path, { headers: { cookie: operator, ...headers } }, { incoming: { socket: { remoteAddress } } });

  it.each(['X-Forwarded-For', 'Forwarded', 'CF-Connecting-IP', 'X-Real-IP', 'X-Forwarded-Host', 'X-Forwarded-Proto', 'x-forwarded-anything', 'Via'])('is an unknown route through a proxy (%s), declared or not', async (header) => {
    for (const hops of [0, 1, 2]) {
      for (const value of ['127.0.0.1', '192.168.1.5', '127.0.0.1, 127.0.0.1', '']) await expectUnknownRoute(await viaSocket(hops, { [header]: value }));
    }
  });

  it('opens straight from this machine, and only from it, with TRUST_PROXY_HOPS set too', async () => {
    for (const hops of [0, 1]) {
      expect((await viaSocket(hops)).status).toBe(200);
      await expectUnknownRoute(await viaSocket(hops, {}, '192.168.1.5'));
    }
  });

  it.each(['evil.example:3000', 'localhost.evil.example', 'localhost@evil.example', '192.168.1.5:3000', '0.0.0.0:3000'])('is an unknown route for Host %s', async (host) => {
    await expectUnknownRoute(await get(path, { host }));
    await expectUnknownRoute(await get(path, { host, origin: `http://${host}` }));
  });

  it.each(['LOCALHOST:3000', 'localhost', '127.0.0.1:3000'])('opens for Host %s and the same Origin', async (host) => {
    expect((await get(path, { host })).status).toBe(200);
    expect((await get(path, { host, origin: `http://${host.toLowerCase()}` })).status).toBe(200);
  });

  it.each(['http://localhost:8081', 'null', 'https://localhost:3000', 'http://127.0.0.1:3000', 'http://localhost:3000.evil.example', ''])('refuses Origin "%s"', async (origin) => {
    const res = await get(path, { host: 'localhost:3000', origin });
    expect(res.status).toBe(403);
    expect(await codeOf(res)).toBe('ADMIN_ORIGIN');
  });

  it('checks in the documented order', async () => {
    const bad = { host: 'evil.example', origin: 'http://localhost:8081', cookie: '' };
    await expectUnknownRoute(await get(path, bad), bad.origin);
    await expectUnknownRoute(await get(path, { origin: bad.origin }, { clientIp: () => '192.168.1.5' }), bad.origin);
    expect(await codeOf(await get(path, { origin: bad.origin, cookie: '' }))).toBe('ADMIN_ORIGIN'); // before the session
  });

  it('holds for every method', async () => {
    const remote = appWith({ clientIp: () => '192.168.1.5' });
    for (const method of ['HEAD', 'POST', 'PUT', 'PATCH', 'DELETE']) {
      const res = await remote.request(path, { method, headers: { cookie: operator } });
      expect(res.status, method).toBe(404);
      const cross = await appWith().request(path, { method, headers: { cookie: operator, origin: 'http://localhost:8081' } });
      expect(cross.status, method).toBe(403);
    }
    // Preflights are answered by cors() for every path alike.
    const preflight = async (p: string) => remote.request(p, { method: 'OPTIONS' });
    expect((await preflight(path)).status).toBe((await preflight('/nope')).status);
  });
});

describe('/admin/api', () => {
  it('needs a session', async () => {
    for (const path of ['/admin/api/me', '/admin/api/nope', '/admin/api', '/admin/%61pi/me']) {
      const res = await get(path, { cookie: '' });
      expect(res.status, path).toBe(401);
      expect(await codeOf(res)).toBe('UNAUTHENTICATED');
    }
    expect((await appWith().request('/admin/api/me', { method: 'HEAD' })).status).toBe(401);
  });

  it('refuses an ordinary account', async () => {
    const res = await get('/admin/api/me', { cookie: passenger });
    expect(res.status).toBe(403);
    expect(await codeOf(res)).toBe('ADMIN_ONLY');
  });

  it('refuses a listed address that is not verified', async () => {
    const as = (emailVerified: boolean): Auth => ({
      handler: async () => new Response(null),
      api: { getSession: async () => ({ user: { id: 'u1', name: 'Boss', email: 'boss@example.com', emailVerified } }) },
    });
    const res = await get('/admin/api/me', {}, { auth: as(false) });
    expect(res.status).toBe(403);
    expect(await codeOf(res)).toBe('ADMIN_ONLY');
    expect((await get('/admin/api/me', {}, { auth: as(true) })).status).toBe(200);
  });

  it('returns the operator, whatever the letter case of the listed address', async () => {
    const me = { name: 'Boss', email: 'boss@example.com' };
    expect(await (await get('/admin/api/me')).json()).toEqual(me);
    expect(await (await get('/admin/api/me', {}, { admin: { emails: ['BOSS@example.com'], distDir } })).json()).toEqual(me);
  });

  it('answers 503 when accounts are off', async () => {
    const res = await get('/admin/api/me', {}, { auth: null });
    expect(res.status).toBe(503);
    expect(await codeOf(res)).toBe('AUTH_NOT_CONFIGURED');
  });

  it('lets no answer be cached, errors included', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken: Auth = { handler: async () => new Response(null), api: { getSession: async () => { throw new Error('broken'); } } };
    const answers: [number, Response][] = [
      [200, await get('/admin/api/me')],
      [400, await get('/admin/api/accounts?page=0')],
      [401, await get('/admin/api/me', { cookie: '' })],
      [403, await get('/admin/api/me', { cookie: passenger })],
      [404, await get('/admin/api/nope')],
      [404, await appWith().request('/admin/api/accounts/nobody/unban', { method: 'POST', headers: { cookie: operator } })],
      [500, await get('/admin/api/me', {}, { auth: broken })],
      [503, await get('/admin/api/me', {}, { auth: null })],
    ];
    vi.restoreAllMocks();
    for (const [status, res] of answers) {
      expect(res.status).toBe(status);
      expect(res.headers.get('cache-control'), String(status)).toBe('no-store');
    }
    expect((await get('/admin/api/me', { origin: 'http://localhost:8081' })).headers.get('cache-control')).toBeNull(); // the gate's own refusal
  });

  it('answers a JSON 404 for an unknown path, never the page', async () => {
    for (const path of ['/admin/api/nope', '/admin/api', '/admin/api/', '/admin/api/me/', '/admin/api/x.js']) {
      const res = await get(path);
      expect(res.status, path).toBe(404);
      expect(await res.json()).toEqual({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
    }
  });
});

it('no spelling of the path gets data past the gate', async () => {
  const remote = appWith({ clientIp: () => '192.168.1.5' });
  const spellings = ['//admin', '//admin/api/me', '/ADMIN', '/ADMIN/api/me', '/admin/', '/admin//api/me', '/admin%2Fapi%2Fme', '/admin/api%2Fme', '/%61dmin/api/me', '/%2561dmin/api/me', '/admin/./api/me', '/x/../admin/api/me', '/admin;/api/me', '/admin/api/me/', '/admin/api/me?x=/nope', '/admin\\api\\me'];
  for (const path of spellings) {
    const url = `http://localhost${path}`;
    expect((await remote.request(url, { headers: { cookie: operator } })).status, `remote ${path}`).toBe(404);
    const anonymous = await (await appWith().request(url)).text();
    expect(anonymous, `anonymous ${path}`).not.toContain('boss@example.com');
  }
});
