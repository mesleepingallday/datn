import { createSign, generateKeyPairSync } from 'node:crypto';
import { banAccount, createDb, migrate, user, type Db } from '@vr/db';
import type { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { cookieOf, jsonPost, signUpAndConfirm, testAuth, TEST_ENV } from './auth-helpers';

const WEB = 'web-client.apps.googleusercontent.com';
const ANDROID = 'android-client.apps.googleusercontent.com';
const IOS = 'ios-client.apps.googleusercontent.com';
const ENV = { ...TEST_ENV, GOOGLE_WEB_CLIENT_ID: WEB, GOOGLE_ANDROID_CLIENT_ID: ANDROID, GOOGLE_IOS_CLIENT_ID: IOS, GOOGLE_CLIENT_SECRET: 'not-a-real-secret' };

// A real RS256 key pair stands in for Google's: tokens are verified by Better Auth's own code
// (signature, issuer, audience, expiry); only the fetch of Google's public keys is mocked.
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const KID = 'test-key-1';
const jwks = { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: KID, alg: 'RS256', use: 'sig' }] };

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
function idToken(claims: { aud: string; email: string; sub?: string; email_verified?: boolean; name?: string; iss?: string; exp?: number }): string {
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'RS256', kid: KID, typ: 'JWT' });
  const body = b64({ iss: 'https://accounts.google.com', sub: `sub-${claims.email}`, email_verified: true, name: 'Google Person', iat: now, exp: now + 600, ...claims });
  const sig = createSign('RSA-SHA256').update(`${head}.${body}`).sign(privateKey).toString('base64url');
  return `${head}.${body}.${sig}`;
}

const realFetch = globalThis.fetch;
let db: Db;
let app: Hono;
let mailer: ReturnType<typeof testAuth>['mailer'];

beforeAll(async () => {
  vi.stubGlobal('fetch', (async (input: string | URL | Request, init?: RequestInit) => {
    if (String(input).startsWith('https://www.googleapis.com/oauth2/v3/certs')) return new Response(JSON.stringify(jwks), { headers: { 'content-type': 'application/json' } });
    return realFetch(input, init);
  }) as typeof fetch);
  db = await createDb('pglite:memory');
  await migrate(db);
  const t = testAuth(db, ENV);
  mailer = t.mailer;
  app = createApp(db, { auth: t.auth });
}, 30_000);
afterAll(() => vi.unstubAllGlobals());

const googleSignIn = (token: string) => jsonPost(app, '/api/auth/sign-in/social', { provider: 'google', idToken: { token } });
const me = async (cookie: string) =>
  (await (await app.request('/api/auth/get-session', { headers: { cookie, origin: 'http://localhost:8081' } })).json()) as { user: { id: string; email: string; emailVerified: boolean; name: string } } | null;

describe('Google sign-in with an ID token', () => {
  it.each([
    ['web', WEB],
    ['Android', ANDROID],
    ['iOS', IOS],
  ])('creates an account from a %s-audience token', async (_n, aud) => {
    const email = `new-${aud.split('-')[0]}@gmail.com`;
    const res = await googleSignIn(idToken({ aud, email }));
    expect(res.status).toBe(200);
    const cookie = cookieOf(res);
    expect(cookie).toContain('vr.session_token');
    const s = (await me(cookie))!;
    expect(s.user.email).toBe(email);
    expect(s.user.emailVerified).toBe(true);
  });

  it('signing in again is the same account', async () => {
    const a = await me(cookieOf(await googleSignIn(idToken({ aud: WEB, email: 'twice@gmail.com' }))));
    const b = await me(cookieOf(await googleSignIn(idToken({ aud: ANDROID, email: 'twice@gmail.com' }))));
    expect(a!.user.id).toBe(b!.user.id);
  });

  it('refuses a token for another audience, a bad signature, an expired token and a wrong issuer', async () => {
    const good = idToken({ aud: WEB, email: 'x@gmail.com' });
    const forged = `${good.split('.').slice(0, 2).join('.')}.${Buffer.from('nope').toString('base64url')}`;
    const cases = [
      idToken({ aud: 'someone-elses-client', email: 'x@gmail.com' }),
      forged,
      idToken({ aud: WEB, email: 'x@gmail.com', exp: Math.floor(Date.now() / 1000) - 3600 }),
      idToken({ aud: WEB, email: 'x@gmail.com', iss: 'https://evil.example.com' }),
    ];
    for (const token of cases) {
      const res = await googleSignIn(token);
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(cookieOf(res)).toBe('');
    }
  });

  it('joins an existing email account with the same verified address', async () => {
    const email = 'linked@gmail.com';
    const cookie = await signUpAndConfirm(app, mailer, email);
    const before = (await me(cookie))!;
    const res = await googleSignIn(idToken({ aud: ANDROID, email }));
    expect(res.status).toBe(200);
    expect((await me(cookieOf(res)))!.user.id).toBe(before.user.id);
  });

  it('removes an unconfirmed email sign-up for an address Google has just proven', async () => {
    const email = 'victim@gmail.com';
    const mallory = 'mallory-knows-this-1';
    expect((await jsonPost(app, '/api/auth/sign-up/email', { name: 'Mallory', email, password: mallory })).status).toBe(200);
    const g = await googleSignIn(idToken({ aud: WEB, email }));
    expect(g.status).toBe(200);
    const s = (await me(cookieOf(g)))!;
    expect(s.user.emailVerified).toBe(true);
    expect(s.user.name).toBe('Google Person');
    const login = await jsonPost(app, '/api/auth/sign-in/email', { email, password: mallory });
    expect(login.status).toBeGreaterThanOrEqual(400);
    expect(cookieOf(login)).toBe('');
  });

  it('keeps a banned account banned, also when its address was never confirmed', async () => {
    const email = 'banned-unconfirmed@gmail.com';
    await jsonPost(app, '/api/auth/sign-up/email', { name: 'Spam', email, password: 'spam-password-123' });
    const rows = async () => (await db.select({ id: user.id, email: user.email, banned: user.banned }).from(user)).filter((u) => u.email === email);
    const [row] = await rows();
    await banAccount(db, row!.id, 'spam', { actorId: 'boss', actorEmail: 'boss@example.com', at: new Date() });
    const g = await googleSignIn(idToken({ aud: WEB, email }));
    expect(g.status).toBeGreaterThanOrEqual(400);
    expect(cookieOf(g)).toBe('');
    expect(await rows()).toEqual([{ ...row!, banned: true }]);
  });

  it('leaves the unconfirmed sign-up alone when Google does not vouch for the address', async () => {
    const email = 'unproven@gmail.com';
    await jsonPost(app, '/api/auth/sign-up/email', { name: 'First', email, password: 'first-password-123' });
    const g = await googleSignIn(idToken({ aud: WEB, email, email_verified: false }));
    expect(cookieOf(g)).toBe('');
    const login = await jsonPost(app, '/api/auth/sign-in/email', { email, password: 'first-password-123' });
    expect(login.status).toBe(403);
  });
});

describe('Google is optional', () => {
  it('without GOOGLE_WEB_CLIENT_ID the provider does not exist', async () => {
    const t = testAuth(db, TEST_ENV);
    const bare = createApp(db, { auth: t.auth });
    const res = await jsonPost(bare, '/api/auth/sign-in/social', { provider: 'google', idToken: { token: idToken({ aud: WEB, email: 'x@gmail.com' }) } });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    expect(cookieOf(res)).toBe('');
  });

  it('the web redirect flow returns a Google URL with the web client', async () => {
    const res = await jsonPost(app, '/api/auth/sign-in/social', { provider: 'google', callbackURL: 'http://localhost:8081' });
    expect(res.status).toBe(200);
    const { url } = (await res.json()) as { url: string };
    expect(url).toContain('accounts.google.com');
    expect(new URL(url).searchParams.get('client_id')).toBe(WEB);
  });
});
