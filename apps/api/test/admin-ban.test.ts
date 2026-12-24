import { banAccount, createDb, migrate, unbanAccount, type Db } from '@vr/db';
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
