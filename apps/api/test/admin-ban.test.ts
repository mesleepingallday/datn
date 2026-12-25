import { banAccount, createDb, migrate, unbanAccount, user, type Db } from '@vr/db';
import { admin } from 'better-auth/plugins';
import type { Hono } from 'hono';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { DISABLED_ADMIN_PATHS } from '../src/auth/auth';
import { cookieOf, jsonPost, signUpAndConfirm, TEST_ENV, testAuth, waitForSms } from './auth-helpers';

// Better Auth skips its origin check when it is loaded in a test environment. Load it as a server does.
vi.hoisted(() => {
  process.env.NODE_ENV = 'production';
  delete process.env.TEST;
});

let db: Db;
let app: Hono;
let t: ReturnType<typeof testAuth>;

beforeAll(async () => {
  db = await createDb('pglite:memory');
  await migrate(db);
  t = testAuth(db);
  app = createApp(db, { auth: t.auth, clientIp: () => '127.0.0.1', trustProxyHops: 0, admin: { emails: ['boss@example.com'] } });
}, 30_000);

const PASSWORD = 'correct horse battery';
const by = () => ({ actorId: 'boss', actorEmail: 'boss@example.com', at: new Date() });
const signIn = (email: string) => jsonPost(app, '/api/auth/sign-in/email', { email, password: PASSWORD });
const session = async (cookie: string) => (await (await app.request('/api/auth/get-session', { headers: { cookie } })).json()) as { user: { id: string } } | null;
const codeOf = async (res: Response) => ((await res.json()) as { code?: string }).code;

describe("the admin plugin's own routes", () => {
  const endpoints = Object.values(admin().endpoints).map((e) => ({ path: e.path, method: e.options.method }));

  it('are all on the list of disabled paths', () => {
    expect([...DISABLED_ADMIN_PATHS].sort()).toEqual(endpoints.map((e) => e.path).sort());
    expect(DISABLED_ADMIN_PATHS).toHaveLength(15);
  });

  it('answer 404, signed in as an operator or not', async () => {
    const operator = await signUpAndConfirm(app, t.mailer, 'boss@example.com', PASSWORD, 'Boss');
    for (const { path, method } of endpoints) {
      for (const cookie of ['', operator]) {
        for (const spelling of [path, `${path}/`, path.replace('admin', '%61dmin')]) {
          const res = await app.request(`/api/auth${spelling}`, {
            method,
            headers: { cookie, origin: 'http://localhost:8081', ...(method === 'POST' ? { 'content-type': 'application/json' } : {}) },
            ...(method === 'POST' ? { body: '{}' } : {}),
          });
          expect(res.status, `${method} ${spelling}`).toBe(404);
        }
      }
    }
  });
});

describe('a banned account', () => {
  it('loses its session and cannot sign in until the ban is lifted', async () => {
    const cookie = await signUpAndConfirm(app, t.mailer, 'banned@example.com', PASSWORD);
    const id = (await session(cookie))!.user.id;

    expect(await banAccount(db, id, 'spam', by())).toBe(true);
    expect(await session(cookie)).toBeNull();
    const refused = await signIn('banned@example.com');
    expect(refused.status).toBe(403);
    expect(await codeOf(refused)).toBe('BANNED_USER');
    expect(cookieOf(refused)).toBe('');

    expect(await unbanAccount(db, id, by())).toBe(true);
    const again = await signIn('banned@example.com');
    expect(again.status).toBe(200);
    expect((await session(cookieOf(again)))!.user.id).toBe(id);
  });

  it('cannot sign in by phone code either', async () => {
    const phoneNumber = '+84901234567';
    const signInByCode = async (count: number) => {
      await jsonPost(app, '/api/auth/phone-number/send-otp', { phoneNumber });
      return jsonPost(app, '/api/auth/phone-number/verify', { phoneNumber, code: await waitForSms(t.sms!, phoneNumber, count) });
    };
    const first = await signInByCode(1);
    expect(first.status).toBe(200);
    const { id } = (await session(cookieOf(first)))!.user;

    await banAccount(db, id, 'spam', by());
    const refused = await signInByCode(2);
    expect(refused.status).toBe(403);
    expect(await codeOf(refused)).toBe('BANNED_USER');
    expect(cookieOf(refused)).toBe('');
  });

  it('does not learn the reason by asking for no session', async () => {
    const phoneNumber = '+84907654321';
    const verify = async (count: number) => {
      await jsonPost(app, '/api/auth/phone-number/send-otp', { phoneNumber });
      return jsonPost(app, '/api/auth/phone-number/verify', { phoneNumber, disableSession: true, code: await waitForSms(t.sms!, phoneNumber, count) });
    };
    const { id } = (await session(cookieOf(await verify(1))))!.user;
    await banAccount(db, id, 'a private reason', by());
    const refused = await verify(2);
    expect(refused.status).toBe(403);
    expect(await refused.text()).not.toContain('a private reason');
  });
});

it('a session made while the ban was written gives no access as long as the ban lasts', async () => {
  const HOUR = 3_600_000;
  const cookie = await signUpAndConfirm(app, t.mailer, 'late@example.com', PASSWORD);
  // The demo clock is far ahead: a ban ends by the real clock.
  const later = createApp(db, { auth: t.auth, now: () => new Date('2099-01-01'), clientIp: () => '127.0.0.1', trustProxyHops: 0, admin: { emails: ['late@example.com'] } });
  const answers = async () => {
    const all = [
      await later.request('/admin/api/me', { headers: { cookie } }),
      await later.request('/admin/api/accounts', { headers: { cookie } }),
      await jsonPost(later, '/chat', {}, { cookie }),
    ];
    return Promise.all(all.map(async (res) => [res.status, ((await res.json()) as { error?: { code: string } }).error?.code]));
  };
  const allowed = [[200, undefined], [200, undefined], [503, 'ASSISTANT_UNAVAILABLE']];
  const refused = Array.from({ length: 3 }, () => [401, 'UNAUTHENTICATED']);
  const ban = (banned: boolean | null, banExpires: Date | null) => db.update(user).set({ banned, banExpires }); // the sessions stay

  expect(await answers()).toEqual(allowed);
  await ban(true, null);
  expect(await answers()).toEqual(refused);
  await ban(true, new Date(Date.now() + HOUR));
  expect(await answers()).toEqual(refused);
  await ban(true, new Date(Date.now() - HOUR));
  expect(await answers()).toEqual(allowed);
  for (const none of [false, null]) {
    await ban(none, null);
    expect(await answers()).toEqual(allowed);
  }
});

it('sign-in from the admin page works when BETTER_AUTH_URL is a LAN address, only with ADMIN_EMAILS set', async () => {
  await signUpAndConfirm(app, t.mailer, 'lan@example.com', PASSWORD);
  const from = async (origin: string, ADMIN_EMAILS?: string) => {
    const lan = testAuth(db, { ...TEST_ENV, BETTER_AUTH_URL: 'http://192.168.1.5:3000', ADMIN_EMAILS });
    return jsonPost(createApp(db, { auth: lan.auth }), '/api/auth/sign-in/email', { email: 'lan@example.com', password: PASSWORD }, { origin });
  };
  expect((await from('http://localhost:3000', 'boss@example.com')).status).toBe(200);
  expect((await from('http://localhost:3000')).status).toBe(403);
  expect((await from('http://evil.example', 'boss@example.com')).status).toBe(403);
});
