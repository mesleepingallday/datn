import type { AdminAccountDto, AdminAccountPageDto, AuditPageDto } from '@vr/core';
import { account, adminAudit, createDb, listAudit, migrate, session, user, type Db } from '@vr/db';
import type { Hono } from 'hono';
import { inspect } from 'node:util';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { signUpAndConfirm, testAuth } from './auth-helpers';

const NOW = new Date('2026-12-24T03:00:00Z');
const day = (d: number) => new Date(Date.UTC(2026, 11, d));

let db: Db;
let app: Hono;
let boss: { id: string; cookie: string };
let passenger: { id: string; cookie: string };
/** An operator other than the one signed in. */
const OTHER = 'other-operator';

async function call(method: 'GET' | 'POST', path: string, body?: unknown, cookie = boss.cookie) {
  const res = await app.request(`/admin/api${path}`, {
    method,
    headers: { cookie, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  });
  return { status: res.status, body: (await res.json()) as any };
}
const get = (path: string) => call('GET', path);
const post = (id: string, action: string, body?: unknown) => call('POST', `/accounts/${id}/${action}`, body);
const refusal = (status: number, code: string) => ({ status, body: { error: { code } } });
const audit = () => listAudit(db, { limit: 100 });
const ids = async (query: string) => ((await get(`/accounts${query}`)).body as AdminAccountPageDto).accounts.map((a) => a.id);

const addUser = (id: string, over: Partial<typeof user.$inferInsert> = {}) =>
  db.insert(user).values({ id, name: id, email: `${id}@example.com`, emailVerified: true, createdAt: day(1), ...over });
const addSession = (id: string, userId: string, over: Partial<typeof session.$inferInsert> = {}) =>
  db.insert(session).values({ id, userId, token: `secret-token-${id}`, ipAddress: '203.0.113.9', userAgent: 'SecretAgent/1.0', expiresAt: day(30), updatedAt: day(20), ...over });
const addProvider = (userId: string, providerId: string) =>
  db.insert(account).values({ id: `${userId}-${providerId}`, userId, providerId, accountId: userId, password: 'secret-hash', accessToken: 'secret-access' });

/** `lan` by email and Google with two live sessions, `phone` by phone only. */
const lan: AdminAccountDto = {
  id: 'lan',
  name: 'Lan Nguyễn',
  email: 'lan.nguyen@example.com',
  emailVerified: true,
  phone: null,
  methods: ['password', 'google'],
  sessions: 2,
  lastActiveAt: day(22).toISOString(),
  createdAt: day(2).toISOString(),
  ban: null,
  isAdmin: false,
};
const phone: AdminAccountDto = {
  id: 'phone',
  name: '+84912345678',
  email: null,
  emailVerified: false,
  phone: '+84912345678',
  methods: ['phone'],
  sessions: 0,
  lastActiveAt: null,
  createdAt: day(3).toISOString(),
  ban: null,
  isAdmin: false,
};

beforeAll(async () => {
  db = await createDb('pglite:memory');
  await migrate(db);
  const { auth, mailer } = testAuth(db);
  app = createApp(db, { auth, clientIp: () => '127.0.0.1', trustProxyHops: 0, admin: { emails: ['boss@example.com', 'other@example.com'], realNow: () => NOW } });
  const signUp = async (email: string) => {
    const cookie = await signUpAndConfirm(app, mailer, email);
    const found = (await (await app.request('/api/auth/get-session', { headers: { cookie } })).json()) as { user: { id: string } };
    return { id: found.user.id, cookie };
  };
  boss = await signUp('boss@example.com');
  passenger = await signUp('passenger@example.com');
}, 30_000);

beforeEach(async () => {
  await db.$client.query('delete from "user" where id not in ($1, $2)', [boss.id, passenger.id]);
  await db.delete(adminAudit);
  await addUser(OTHER, { email: 'Other@Example.com', emailVerified: false });
  await addUser('lan', { name: 'Lan Nguyễn', email: 'lan.nguyen@example.com', createdAt: day(2) });
  await addProvider('lan', 'google');
  await addProvider('lan', 'credential');
  await addSession('s1', 'lan');
  await addSession('s2', 'lan', { updatedAt: day(22) });
  await addSession('expired', 'lan', { expiresAt: day(23), updatedAt: day(23) });
  await addUser('phone', { name: '+84912345678', email: '84912345678@phone.invalid', emailVerified: false, phoneNumber: '+84912345678', phoneNumberVerified: true, createdAt: day(3) });
});

const ROUTES: ['GET' | 'POST', string, unknown?][] = [
  ['GET', '/overview'],
  ['GET', '/accounts'],
  ['GET', '/accounts/lan'],
  ['POST', '/accounts/lan/revoke-sessions'],
  ['POST', '/accounts/lan/ban', { reason: 'spam' }],
  ['POST', '/accounts/lan/unban'],
  ['POST', '/accounts/lan/delete', { confirm: 'lan.nguyen@example.com' }],
  ['GET', '/audit'],
];

describe.each(ROUTES)('%s /admin/api%s', (method, path, body) => {
  it('is for operators only', async () => {
    expect(await call(method, path, body, '')).toMatchObject(refusal(401, 'UNAUTHENTICATED'));
    expect(await call(method, path, body, passenger.cookie)).toMatchObject(refusal(403, 'ADMIN_ONLY'));
    expect((await get('/accounts/lan')).body).toEqual(lan);
    expect(await audit()).toEqual([]);
  });
});

describe('GET /admin/api/accounts', () => {
  it('describes each account', async () => {
    const { status, body } = await get('/accounts');
    expect(status).toBe(200);
    expect(body).toMatchObject({ total: 5, page: 1, pageSize: 20 });
    expect(body.accounts.find((a: AdminAccountDto) => a.id === 'lan')).toEqual(lan);
    expect(body.accounts.find((a: AdminAccountDto) => a.id === 'phone')).toEqual(phone);
    const admins = body.accounts.filter((a: AdminAccountDto) => a.isAdmin).map((a: AdminAccountDto) => a.id);
    expect(admins.sort()).toEqual([boss.id, OTHER].sort());
  });

  it('searches', async () => {
    expect(await ids('?q=nguyen')).toEqual(['lan']);
    expect(await ids('?q=0912%20345%20678')).toEqual(['phone']);
    expect((await get('/accounts?q=nobody')).body).toEqual({ accounts: [], total: 0, page: 1, pageSize: 20 });
    expect(await ids('?q=')).toHaveLength(5);
  });

  it('gives 20 a page', async () => {
    await db.insert(user).values(Array.from({ length: 21 }, (_, i) => ({ id: `u${i}`, name: 'Page Test', email: `u${i}@example.com`, createdAt: new Date(+day(4) + i) })));
    const newestFirst = Array.from({ length: 21 }, (_, i) => `u${20 - i}`);
    expect(await ids('?q=page+test')).toEqual(newestFirst.slice(0, 20));
    expect(await ids('?q=page+test&page=2')).toEqual(newestFirst.slice(20));
    expect((await get('/accounts?q=page+test&page=3')).body).toEqual({ accounts: [], total: 21, page: 3, pageSize: 20 });
    expect((await get(`/accounts?page=${Number.MAX_SAFE_INTEGER}`)).status).toBe(200);
  });

  it.each(['page=0', 'page=-1', 'page=1.5', 'page=x', 'page=', `q=${'a'.repeat(101)}`, 'q=lan%00', 'q=lan%09nguyen', 'q=%7F', 'q=lan%C2%85nguyen'])('refuses ?%s', async (query) => {
    expect(await get(`/accounts?${query}`)).toMatchObject(refusal(400, 'INVALID_QUERY'));
  });

  it('takes a search of 100 characters', async () => {
    expect((await get(`/accounts?q=${'a'.repeat(100)}`)).status).toBe(200);
  });
});

it('an account without a proven phone number has no phone sign-in', async () => {
  await addUser('unproven', { phoneNumber: '+84987654321', phoneNumberVerified: false });
  expect((await get('/accounts/unproven')).body).toMatchObject({ phone: '+84987654321', methods: [] });
});

it('no answer holds a token, a password hash, an IP address or a user agent', async () => {
  const answers = [await get('/accounts'), await get('/accounts/lan'), await post('lan', 'ban', { reason: 'spam' }), await post('lan', 'unban'), await get('/audit'), await get('/overview')];
  for (const { status, body } of answers) {
    expect(status).toBe(200);
    expect(JSON.stringify(body)).not.toMatch(/secret|203\.0\.113|phone\.invalid|token|password"\s*:|userAgent|ipAddress/i);
  }
});

describe('an action', () => {
  const entry = (action: string, detail = {}) => ({
    at: NOW,
    actorId: boss.id,
    actorEmail: 'boss@example.com',
    action,
    targetType: 'account',
    targetId: 'lan',
    targetLabel: 'la•••@example.com',
    detail,
  });

  it('signs out everywhere', async () => {
    expect(await post('lan', 'revoke-sessions')).toEqual({ status: 200, body: { sessions: 2 } }); // not the expired one
    expect((await db.select().from(session)).filter((s) => s.userId === 'lan')).toEqual([]);
    expect((await get('/accounts/lan')).body).toEqual({ ...lan, sessions: 0, lastActiveAt: null });
    expect(await audit()).toMatchObject([entry('account.revoke_sessions', { sessions: 2 })]);
  });

  it('bans with a reason, once', async () => {
    const banned = { ...lan, sessions: 0, lastActiveAt: null, ban: { reason: 'spam' } };
    expect(await post('lan', 'ban', { reason: '  spam ' })).toEqual({ status: 200, body: banned });
    expect(await post('lan', 'ban', { reason: 'again' })).toMatchObject(refusal(409, 'ALREADY_BANNED'));
    expect((await get('/accounts/lan')).body).toEqual(banned);
    expect(await audit()).toMatchObject([entry('account.ban', { reason: 'spam' })]);
  });

  it('lifts a ban, once', async () => {
    expect(await post('lan', 'unban')).toMatchObject(refusal(409, 'NOT_BANNED'));
    expect(await audit()).toEqual([]);
    await post('lan', 'ban', { reason: 'spam' });
    expect(await post('lan', 'unban')).toEqual({ status: 200, body: { ...lan, sessions: 0, lastActiveAt: null } });
    expect(await audit()).toMatchObject([entry('account.unban'), entry('account.ban')]);
  });

  it.each([undefined, '{', {}, { reason: 5 }, { reason: '' }, { reason: ' \n ' }, { reason: 'a'.repeat(201) }, { reason: 'spam\u0000' }, { reason: 'spam\nagain' }, { reason: '\u001b[31mspam' }])('refuses the ban %j', async (body) => {
    expect(await post('lan', 'ban', body)).toMatchObject(refusal(400, 'INVALID_BODY'));
    expect((await get('/accounts/lan')).body).toEqual(lan);
    expect(await audit()).toEqual([]);
  });

  it('takes a reason of 200 characters', async () => {
    const reason = 'a'.repeat(200);
    expect(await post('lan', 'ban', { reason: ` ${reason} ` })).toMatchObject({ status: 200, body: { ban: { reason } } });
  });

  it('deletes after the email is typed, in any case', async () => {
    expect(await post('lan', 'delete', { confirm: 'LAN.Nguyen@example.com' })).toEqual({ status: 200, body: { ok: true } });
    expect(await get('/accounts/lan')).toMatchObject(refusal(404, 'ACCOUNT_NOT_FOUND'));
    expect(await audit()).toMatchObject([entry('account.delete')]);
  });

  it('deletes a phone-only account after its number is typed', async () => {
    for (const confirm of ['0912 345 679', '84912345678@phone.invalid', '']) {
      expect(await post('phone', 'delete', { confirm })).toMatchObject(refusal(400, 'CONFIRM_MISMATCH'));
    }
    expect((await get('/accounts/phone')).body).toEqual(phone);
    expect(await audit()).toEqual([]);
    expect(await post('phone', 'delete', { confirm: '0912 345 678' })).toEqual({ status: 200, body: { ok: true } });
    expect(await audit()).toMatchObject([{ action: 'account.delete', targetId: 'phone', targetLabel: '•••678' }]);
  });

  it('keeps an account whose email was not typed', async () => {
    await addUser('both', { phoneNumber: '+84987654321', phoneNumberVerified: true });
    for (const confirm of ['', 'lan', 'boss@example.com', 'x']) expect(await post('lan', 'delete', { confirm })).toMatchObject(refusal(400, 'CONFIRM_MISMATCH'));
    expect(await post('both', 'delete', { confirm: '0987 654 321' })).toMatchObject(refusal(400, 'CONFIRM_MISMATCH')); // it has an email
    for (const body of [undefined, {}, { confirm: 1 }]) expect(await post('lan', 'delete', body)).toMatchObject(refusal(400, 'INVALID_BODY'));
    expect((await get('/accounts/lan')).body).toEqual(lan);
    expect((await get('/accounts/both')).status).toBe(200);
    expect(await audit()).toEqual([]);
  });

  const ACTIONS: [string, unknown?][] = [['revoke-sessions'], ['ban', { reason: 'spam' }], ['unban'], ['delete', { confirm: 'x' }]];

  it.each(ACTIONS)('%s refuses an unknown account', async (action, body) => {
    expect(await post('nobody', action, body)).toMatchObject(refusal(404, 'ACCOUNT_NOT_FOUND'));
    expect(await audit()).toEqual([]);
  });

  it.each(ACTIONS.filter(([action]) => action !== 'unban'))("%s refuses an operator's account, their own or another", async (action, body) => {
    for (const [id, email] of [[boss.id, 'boss@example.com'], [OTHER, 'other@example.com']] as const) {
      const sent = action === 'delete' ? { confirm: email } : body;
      expect(await post(id, action, sent), email).toMatchObject(refusal(403, 'TARGET_IS_ADMIN'));
      expect((await get(`/accounts/${id}`)).body).toMatchObject({ isAdmin: true, ban: null });
    }
    expect(await audit()).toEqual([]);
  });
});

it('an operator can be unbanned, and nothing else', async () => {
  const banned = { isAdmin: true, ban: { reason: 'spam' } };
  await db.$client.query(`update "user" set banned = true, ban_reason = 'spam' where id = $1`, [OTHER]); // before they were listed
  expect((await get(`/accounts/${OTHER}`)).body).toMatchObject(banned);
  for (const action of ['revoke-sessions', 'ban', 'delete']) {
    expect(await post(OTHER, action, { reason: 'x', confirm: 'other@example.com' }), action).toMatchObject(refusal(403, 'TARGET_IS_ADMIN'));
  }
  expect((await get(`/accounts/${OTHER}`)).body).toMatchObject(banned);
  expect(await post(OTHER, 'unban')).toMatchObject({ status: 200, body: { id: OTHER, isAdmin: true, ban: null } });
  expect(await post(OTHER, 'unban')).toMatchObject(refusal(409, 'NOT_BANNED'));
  expect(await audit()).toMatchObject([{ action: 'account.unban', actorId: boss.id, targetId: OTHER }]);
});

it('GET /admin/api/accounts/:id does not know an unknown account', async () => {
  expect(await get('/accounts/nobody')).toMatchObject(refusal(404, 'ACCOUNT_NOT_FOUND'));
});

it('an error of the database is logged without the reason and the emails', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  await db.$client.exec('alter table admin_audit rename to hidden');
  try {
    expect(await post('lan', 'ban', { reason: 'secret reason' })).toMatchObject(refusal(500, 'INTERNAL'));
    const logged = inspect(log.mock.calls, { depth: 10 });
    expect(logged).toMatch(/Failed query: insert into "admin_audit"[^]*does not exist/);
    expect(logged).not.toMatch(/secret reason|example\.com/);
  } finally {
    log.mockRestore();
    await db.$client.exec('alter table hidden rename to admin_audit');
  }
  expect((await get('/accounts/lan')).body).toEqual(lan);
});

describe('GET /admin/api/audit', () => {
  const page = async (query = '') => (await get(`/audit${query}`)).body as AuditPageDto;
  const fill = (n: number) =>
    db.insert(adminAudit).values(Array.from({ length: n }, (_, i) => ({ at: NOW, actorId: boss.id, actorEmail: 'boss@example.com', action: 'account.ban', detail: { n: i + 1 } })));

  it('gives entries newest first, with their target if they have one', async () => {
    await fill(1);
    await post('lan', 'ban', { reason: 'spam' });
    const { entries, nextBefore } = await page();
    expect(nextBefore).toBeNull();
    const common = { id: expect.any(Number), at: NOW.toISOString(), actorEmail: 'boss@example.com', action: 'account.ban' };
    expect(entries).toEqual([
      { ...common, target: { type: 'account', id: 'lan', label: 'la•••@example.com' }, detail: { reason: 'spam' } },
      { ...common, target: null, detail: { n: 1 } },
    ]);
  });

  it('pages to the end', async () => {
    expect(await page()).toEqual({ entries: [], nextBefore: null });
    await fill(4);
    const seen: unknown[] = [];
    const sizes: number[] = [];
    let before: number | null = null;
    do {
      const p: AuditPageDto = await page(`?limit=2${before === null ? '' : `&before=${before}`}`);
      seen.push(...p.entries.map((e) => e.detail.n));
      sizes.push(p.entries.length);
      before = p.nextBefore;
    } while (before !== null && sizes.length < 5);
    expect(seen).toEqual([4, 3, 2, 1]);
    expect(sizes).toEqual([2, 2]); // a full last page is known to be the last
  });

  it('gives 50 by default and 100 at most', async () => {
    await fill(101);
    expect((await page()).entries).toHaveLength(50);
    expect((await page('?limit=100')).entries).toHaveLength(100);
    for (const query of ['limit=0', 'limit=101', 'limit=x', 'before=0', 'before=1.5', 'before=']) {
      expect(await get(`/audit?${query}`), query).toMatchObject(refusal(400, 'INVALID_QUERY'));
    }
  });
});
