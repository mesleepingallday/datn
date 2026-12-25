import { createDb, migrate, user, type Db } from '@vr/db';
import type { Hono } from 'hono';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { hashPassword, verifyPassword } from '../src/auth/password';
import { cookieOf, jsonPost, signUpAndConfirm, testAuth, waitForCode } from './auth-helpers';

let db: Db;
let app: Hono;
let mailer: ReturnType<typeof testAuth>['mailer'];

beforeAll(async () => {
  db = await createDb('pglite:memory');
  await migrate(db);
  const t = testAuth(db);
  mailer = t.mailer;
  app = createApp(db, { auth: t.auth });
}, 30_000);

const post = (path: string, body: unknown, headers?: Record<string, string>) => jsonPost(app, path, body, headers);
const get = (path: string, cookie: string) => app.request(path, { headers: { cookie, origin: 'http://localhost:8081' } });
const PW = 'correct horse battery';

describe('password hashing', () => {
  it('uses argon2id and verifies', async () => {
    const h = await hashPassword(PW);
    expect(h.startsWith('$argon2id$v=19$m=19456,t=2,p=1$')).toBe(true);
    expect(await verifyPassword({ hash: h, password: PW })).toBe(true);
    expect(await verifyPassword({ hash: h, password: 'nope' })).toBe(false);
    expect(await verifyPassword({ hash: 'garbage', password: PW })).toBe(false);
  });
});

describe('email and password accounts', () => {
  it('signs up, confirms by code, logs in, logs out', async () => {
    const email = 'an@example.com';
    const up = await post('/api/auth/sign-up/email', { name: 'An', email, password: PW });
    expect(up.status).toBe(200);
    expect(cookieOf(up)).toBe(''); // no session before the email is confirmed
    const code = await waitForCode(mailer, email);
    expect(code).toMatch(/^\d{6}$/);

    // Not confirmed yet: log-in is refused
    const early = await post('/api/auth/sign-in/email', { email, password: PW });
    expect(early.status).toBe(403);

    expect((await post('/api/auth/email-otp/verify-email', { email, otp: '000000' })).status).toBe(400);
    const ok = await post('/api/auth/email-otp/verify-email', { email, otp: await waitForCode(mailer, email, 2) });
    expect(ok.status).toBe(200);
    const cookie = cookieOf(ok);
    expect(cookie).toContain('vr.session_token');
    expect(((await (await get('/api/auth/get-session', cookie)).json()) as { user: { email: string } }).user.email).toBe(email);

    const login = await post('/api/auth/sign-in/email', { email, password: PW });
    expect(login.status).toBe(200);
    const cookie2 = cookieOf(login);

    expect((await post('/api/auth/sign-out', {}, { cookie: cookie2 })).status).toBe(200);
    expect(await (await get('/api/auth/get-session', cookie2)).json()).toBeNull();
  });

  it('rejects a wrong password with the same error as an unknown email', async () => {
    await signUpAndConfirm(app, mailer, 'wrong@example.com');
    const bad = await post('/api/auth/sign-in/email', { email: 'wrong@example.com', password: 'wrong password!' });
    const unknown = await post('/api/auth/sign-in/email', { email: 'nobody@example.com', password: 'wrong password!' });
    expect(bad.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(await bad.json()).toEqual(await unknown.json());
  });

  it('resets a forgotten password by code and revokes old sessions', async () => {
    const email = 'reset@example.com';
    const oldCookie = await signUpAndConfirm(app, mailer, email);
    expect((await post('/api/auth/email-otp/request-password-reset', { email }, { 'x-lang': 'en' })).status).toBe(200);
    const code = await waitForCode(mailer, email, 2);
    expect(mailer.sent.at(-1)!.subject).toBe('Your password reset code');

    const NEW = 'a brand new password';
    expect((await post('/api/auth/email-otp/reset-password', { email, otp: '111111', password: NEW })).status).toBe(400);
    expect((await post('/api/auth/email-otp/reset-password', { email, otp: code, password: NEW })).status).toBe(200);
    expect((await post('/api/auth/email-otp/reset-password', { email, otp: code, password: NEW })).status).toBe(400); // single use

    expect((await post('/api/auth/sign-in/email', { email, password: PW })).status).toBe(401);
    expect((await post('/api/auth/sign-in/email', { email, password: NEW })).status).toBe(200);
    expect(await (await get('/api/auth/get-session', oldCookie)).json()).toBeNull();
  });

  it('sends Vietnamese by default', async () => {
    await post('/api/auth/sign-up/email', { name: 'Vi', email: 'vi@example.com', password: PW });
    await waitForCode(mailer, 'vi@example.com');
    expect(mailer.sent.at(-1)!.subject).toBe('Mã xác minh email của bạn');
  });

  it('answers sign-up and forgot password the same whether or not the account exists', async () => {
    await signUpAndConfirm(app, mailer, 'taken@example.com');
    const strip = async (r: Response) => ({ status: r.status, body: await r.json(), setCookie: cookieOf(r) });

    const fresh = await strip(await post('/api/auth/sign-up/email', { name: 'X', email: 'fresh@example.com', password: PW }));
    await waitForCode(mailer, 'fresh@example.com');
    const before = mailer.sent.length;
    const taken = await strip(await post('/api/auth/sign-up/email', { name: 'X', email: 'taken@example.com', password: PW }));
    expect(taken.status).toBe(fresh.status);
    expect(taken.setCookie).toBe(fresh.setCookie);
    expect({ ...(taken.body as object), user: undefined }).toEqual({ ...(fresh.body as object), user: undefined });
    // Values too: a role or a flag only a real account has would give it away.
    const own = { id: 'own', email: 'own', createdAt: 'own', updatedAt: 'own' };
    const userOf = (r: typeof fresh) => ({ ...(r.body as { user: object }).user, ...own });
    expect(userOf(taken)).toEqual(userOf(fresh));
    expect(Object.keys((taken.body as { user: object }).user).sort()).toEqual(Object.keys((fresh.body as { user: object }).user).sort());
    await waitForMail(() => mailer.sent.length > before);
    expect(mailer.sent.at(-1)!.to).toBe('taken@example.com'); // the owner gets the notice instead
    expect(mailer.sent.length).toBe(before + 1);

    const a = await strip(await post('/api/auth/email-otp/request-password-reset', { email: 'taken@example.com' }));
    const b = await strip(await post('/api/auth/email-otp/request-password-reset', { email: 'ghost@example.com' }));
    expect(a).toEqual(b);
    expect(mailer.sent.some((m) => m.to === 'ghost@example.com')).toBe(false);
  });

  it.each([
    ['a phone number', { phoneNumber: '+84901112223' }],
    ['a NUL in the name', { name: 'a\u0000b' }],
    ['half a character in the name', { name: 'a\ud800b' }],
    ['a NUL in the image', { image: 'a\u0000b' }],
    ['half a character in the link', { callbackURL: '/\ud800' }],
  ])('refuses %s at sign-up, whether or not the email has an account', async (_what, extra) => {
    const taken = 'has-account@example.com';
    if (!(await db.select({ email: user.email }).from(user)).some((u) => u.email === taken)) await signUpAndConfirm(app, mailer, taken);
    const answers = await Promise.all(
      [taken, 'has-none@example.com'].map(async (email) => {
        const res = await post('/api/auth/sign-up/email', { name: 'X', email, password: PW, ...extra });
        return { status: res.status, body: await res.json() };
      }),
    );
    expect(answers[0]!.status).toBe(400);
    expect(answers[0]).toEqual(answers[1]);
  });

  it('takes a name with marks and emoji', async () => {
    const res = await post('/api/auth/sign-up/email', { name: 'Nguyễn 🚆', email: 'emoji@example.com', password: PW });
    expect(((await res.json()) as { user: { name: string } }).user.name).toBe('Nguyễn 🚆');
  });

  it('deletes the account, its sessions and its data', async () => {
    const email = 'bye@example.com';
    const cookie = await signUpAndConfirm(app, mailer, email);
    const other = cookieOf(await post('/api/auth/sign-in/email', { email, password: PW }));
    const { user: { id } } = (await (await get('/api/auth/get-session', cookie)).json()) as { user: { id: string } };
    const del = await post('/api/auth/delete-user', { password: PW }, { cookie });
    expect(del.status).toBe(200);
    expect(await (await get('/api/auth/get-session', cookie)).json()).toBeNull();
    expect(await (await get('/api/auth/get-session', other)).json()).toBeNull();
    for (const [table, col] of [['user', 'id'], ['account', 'user_id'], ['session', 'user_id']]) {
      const q = await db.$client.query(`select count(*)::int as n from "${table}" where ${col} = $1`, [id]);
      expect((q.rows[0] as { n: number }).n).toBe(0);
    }
    expect((await post('/api/auth/sign-in/email', { email, password: PW })).status).toBe(401);
  });
});

describe('POST /chat requires a session', () => {
  it('answers 401 UNAUTHENTICATED without one, and keeps public reads public', async () => {
    const res = await post('/chat', { messages: [{ role: 'user', text: 'hi' }], lang: 'vi' });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: { code: 'UNAUTHENTICATED', message: expect.any(String) } });
    expect((await app.request('/health')).status).toBe(200);
    expect((await app.request('/stations')).status).toBe(200);
  });

  it('answers 503 on /api/auth when accounts are not configured', async () => {
    const bare = createApp(db);
    expect((await bare.request('/api/auth/get-session')).status).toBe(503);
  });
});

async function waitForMail(cond: () => boolean): Promise<void> {
  for (let i = 0; i < 100 && !cond(); i++) await new Promise((r) => setTimeout(r, 10));
}
