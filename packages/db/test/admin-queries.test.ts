import { eq } from 'drizzle-orm';
import { migrate as drizzleMigrate } from 'drizzle-orm/pglite/migrator';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  account,
  banAccount,
  createDb,
  deleteAccount,
  getAccount,
  listAccounts,
  listAudit,
  migrate,
  recordAudit,
  revokeAccountSessions,
  session,
  unbanAccount,
  user,
  type AuditBy,
  type Db,
} from '../src/index';
import { migrationsBefore } from './older-migrations';

const day = (d: number, hour = 0) => new Date(Date.UTC(2026, 11, d, hour));
const now = day(20);
const by: AuditBy = { actorId: 'admin-1', actorEmail: 'admin@example.com', at: now };
const NOBODY = 'no-such-id';

let db: Db;

const addUser = (id: string, over: Partial<typeof user.$inferInsert> = {}) =>
  db.insert(user).values({ id, name: id, email: `${id}@example.com`, createdAt: day(1), ...over });
const addPhoneUser = (id: string, phone: string, over: Partial<typeof user.$inferInsert> = {}) =>
  addUser(id, { email: `${phone.slice(1)}@phone.invalid`, phoneNumber: phone, phoneNumberVerified: true, ...over });
const addSession = (id: string, userId: string, over: Partial<typeof session.$inferInsert> = {}) =>
  db.insert(session).values({ id, userId, token: `token-${id}`, expiresAt: day(27), updatedAt: day(10), ...over });
const addProvider = (id: string, userId: string, providerId: string) =>
  db.insert(account).values({ id, userId, providerId, accountId: id });

const found = async (search: string) =>
  (await listAccounts(db, { search, limit: 50, offset: 0, now })).rows.map((r) => r.id).sort();
const sessionIds = async () => (await db.select().from(session)).map((s) => s.id).sort();
const audit = () => listAudit(db, { limit: 50 });

async function freshDb() {
  db = await createDb('pglite:memory');
  await migrate(db);
}

describe('migration 0007', () => {
  it('keeps the accounts of an existing database, none of them banned', async () => {
    db = await createDb('pglite:memory');
    await drizzleMigrate(db, { migrationsFolder: migrationsBefore(7) });
    await db.$client.exec(`insert into "user" (id, name, email) values ('old', 'Old', 'old@example.com')`);

    await migrate(db);

    expect(await db.select().from(user)).toMatchObject([
      { id: 'old', email: 'old@example.com', banned: false, role: null, banReason: null, banExpires: null },
    ]);
  }, 30_000);
});

describe('reading accounts', () => {
  beforeEach(freshDb, 30_000);

  it('lists the newest first, then by id, a page at a time with the total', async () => {
    await addUser('b', { createdAt: day(2) });
    await addUser('a', { createdAt: day(2) });
    await addUser('old', { createdAt: day(1) });
    await addUser('new', { createdAt: day(3) });
    const page = async (offset: number) => {
      const r = await listAccounts(db, { limit: 2, offset, now });
      return [r.rows.map((x) => x.id), r.total];
    };

    expect(await page(0)).toEqual([['new', 'a'], 4]);
    expect(await page(2)).toEqual([['b', 'old'], 4]);
    expect(await page(4)).toEqual([[], 4]);
  });

  it('gives each account its providers and its sessions that have not expired', async () => {
    await addUser('u', { name: 'An', emailVerified: true });
    await addUser('idle', { createdAt: day(2) });
    await addProvider('p1', 'u', 'google');
    await addProvider('p2', 'u', 'credential');
    await addProvider('p3', 'u', 'google');
    await addSession('s1', 'u', { updatedAt: day(12) });
    await addSession('s2', 'u', { updatedAt: day(15) });
    await addSession('expired', 'u', { updatedAt: day(19), expiresAt: now });
    await addSession('idle-expired', 'idle', { expiresAt: day(11) });

    const row = {
      id: 'u',
      name: 'An',
      email: 'u@example.com',
      emailVerified: true,
      phoneNumber: null,
      phoneNumberVerified: false,
      createdAt: day(1),
      banned: false,
      banReason: null,
      providers: ['credential', 'google'],
      sessions: 2,
      lastActiveAt: day(15),
    };
    expect(await getAccount(db, 'u', now)).toEqual(row);
    const { rows } = await listAccounts(db, { limit: 10, offset: 0, now });
    expect(rows[1]).toEqual(row);
    expect(rows[0]).toMatchObject({ id: 'idle', providers: [], sessions: 0, lastActiveAt: null });
    expect(await getAccount(db, NOBODY, now)).toBeNull();
  });
});

describe('searching accounts', () => {
  beforeAll(async () => {
    await freshDb();
    await addUser('an', { name: 'Nguyễn Văn An', email: 'traveller@example.com' });
    await addUser('nfd', { name: 'Trần Thị Huệ'.normalize('NFD') });
    await addUser('dung', { name: 'Đặng Dũng' });
    await addUser('umlaut', { name: 'Jürgen Müller' });
    await addPhoneUser('phone', '+84912345678', { name: 'Khach' });
    // It holds 0912 and 8491, but does not start with them: 0309 128 491.
    await addPhoneUser('middle', '+84309128491', { name: 'Khach' });
    await addUser('year', { name: 'Minh 1998' });
    await addUser('dotted', { email: 'lan.19-98@example.com' });
    await addUser('percent', { name: '100% Cotton' });
    await addUser('under', { name: 'snake_case' });
    await addUser('slash', { name: 'back\\slash' });
  }, 30_000);

  it('ignores case and Vietnamese accents, however the text is composed', async () => {
    expect(await found('nguyen')).toEqual(['an']);
    expect(await found('Nguyễn'.normalize('NFD'))).toEqual(['an']);
    expect(await found('  VĂN AN ')).toEqual(['an']);
    expect(await found('dung')).toEqual(['dung']);
    expect(await found('đặng')).toEqual(['dung']);
    expect(await found('thi hue')).toEqual(['nfd']);
  });

  it('ignores the marks of other languages too', async () => {
    expect(await found('Müller')).toEqual(['umlaut']);
    expect(await found('muller')).toEqual(['umlaut']);
    expect(await found('MÜLLER'.normalize('NFD'))).toEqual(['umlaut']);
  });

  it('matches a part of the email or of the phone number', async () => {
    expect(await found('Traveller@Exam')).toEqual(['an']);
    expect(await found('345678')).toEqual(['phone']);
  });

  it.each(['0912345', '0912345678', '0912 345 678', '0912.345-6', '(0912) 345 678', '84912', '+84 912 345', '(+84) 912', '+84912345678', '912 345', '345 678', '345-678', '[345].678'])(
    'finds a phone number by the part %j',
    async (typed) => expect(await found(typed)).toEqual(['phone']),
  );

  it('finds digits from anywhere in a number, also when they could be its start', async () => {
    for (const typed of ['0912', '8491', '84 91']) expect(await found(typed), typed).toEqual(['middle', 'phone']);
    expect(await found('09 128')).toEqual(['middle']);
    expect(await found('0309')).toEqual(['middle']);
    expect(await found('309 128')).toEqual(['middle']);
    expect(await found('128491')).toEqual(['middle']);
    expect(await found('0913')).toEqual([]);
    expect(await found('+1912')).toEqual([]);
  });

  it('still finds digits in names and emails, as they are typed', async () => {
    expect(await found('1998')).toEqual(['year']);
    expect(await found('.19-98')).toEqual(['dotted']);
    expect(await found('19 98')).toEqual([]);
  });

  it('finds no phone number by separators alone', async () => {
    expect(await found('+')).toEqual([]);
    expect(await found('()')).toEqual([]);
    expect(await found('-')).toEqual(['dotted']);
  });

  it('takes %, _ and \\ literally', async () => {
    expect(await found('%')).toEqual(['percent']);
    expect(await found('_')).toEqual(['under']);
    expect(await found('\\')).toEqual(['slash']);
  });

  it('never matches the placeholder email of a phone account', async () => {
    expect(await found('phone.invalid')).toEqual([]);
  });

  it('counts only what matches, and takes a blank search as none', async () => {
    expect((await listAccounts(db, { search: 'nguyen', limit: 1, offset: 0, now })).total).toBe(1);
    expect((await listAccounts(db, { search: '  ', limit: 1, offset: 0, now })).total).toBe(11);
  });
});

describe('acting on accounts', () => {
  beforeEach(async () => {
    await freshDb();
    await addUser('nguyen');
    await addUser('other');
    await addSession('s1', 'nguyen');
    await addSession('s2', 'nguyen', { expiresAt: day(11) });
    await addSession('s3', 'other');
    await addProvider('p1', 'nguyen', 'credential');
    await addProvider('p2', 'other', 'google');
  }, 30_000);

  const entry = (action: string, detail: Record<string, string | number> = {}) => ({
    at: now,
    actorId: 'admin-1',
    actorEmail: 'admin@example.com',
    action,
    targetType: 'account',
    targetId: 'nguyen',
    targetLabel: 'ng•••@example.com',
    detail,
  });

  it('bans with a reason and ends the sessions of that account only, once', async () => {
    expect(await banAccount(db, 'nguyen', 'spam', by)).toBe(true);

    expect(await getAccount(db, 'nguyen', now)).toMatchObject({ banned: true, banReason: 'spam', sessions: 0 });
    expect(await getAccount(db, 'other', now)).toMatchObject({ banned: false, sessions: 1 });
    expect(await sessionIds()).toEqual(['s3']);
    expect(await audit()).toMatchObject([entry('account.ban', { reason: 'spam' })]);

    expect(await banAccount(db, 'nguyen', 'again', by)).toBe(false);
    expect(await getAccount(db, 'nguyen', now)).toMatchObject({ banReason: 'spam' });
    expect(await audit()).toHaveLength(1);
  });

  it('unbans a banned account only, clearing the ban', async () => {
    expect(await unbanAccount(db, 'nguyen', by)).toBe(false);
    expect(await audit()).toEqual([]);

    await db.update(user).set({ banned: true, banReason: 'spam', banExpires: day(25) });
    expect(await unbanAccount(db, 'nguyen', by)).toBe(true);

    const [row] = (await db.select().from(user)).filter((u) => u.id === 'nguyen');
    expect(row).toMatchObject({ banned: false, banReason: null, banExpires: null });
    expect(await getAccount(db, 'other', now)).toMatchObject({ banned: true });
    expect(await audit()).toMatchObject([entry('account.unban')]);
  });

  it('revokes every session of an account and says how many were valid, also none', async () => {
    await addSession('s4', 'nguyen', { expiresAt: new Date(+now + 1) });
    await addSession('s5', 'nguyen', { expiresAt: now });
    expect((await getAccount(db, 'nguyen', now))?.sessions).toBe(2); // s2 and s5 have expired
    expect(await revokeAccountSessions(db, 'nguyen', by)).toBe(2);
    expect(await sessionIds()).toEqual(['s3']);
    expect(await revokeAccountSessions(db, 'nguyen', by)).toBe(0);

    expect(await audit()).toMatchObject([
      entry('account.revoke_sessions', { sessions: 0 }),
      entry('account.revoke_sessions', { sessions: 2 }),
    ]);
  });

  it('deletes an account with its providers and sessions, and keeps the log of it', async () => {
    expect(await deleteAccount(db, 'nguyen', by)).toBe(true);

    expect((await db.select().from(user)).map((u) => u.id)).toEqual(['other']);
    expect((await db.select().from(account)).map((a) => a.userId)).toEqual(['other']);
    expect(await sessionIds()).toEqual(['s3']);
    expect(await audit()).toMatchObject([entry('account.delete')]);
  });

  it('logs a phone account by the last digits of its number', async () => {
    await addPhoneUser('phone', '+84912345678');
    await banAccount(db, 'phone', 'spam', by);
    expect((await audit())[0]!.targetLabel).toBe('•••678');
  });

  it('does nothing and logs nothing for an unknown account', async () => {
    expect(await revokeAccountSessions(db, NOBODY, by)).toBeNull();
    expect(await banAccount(db, NOBODY, 'spam', by)).toBe(false);
    expect(await unbanAccount(db, NOBODY, by)).toBe(false);
    expect(await deleteAccount(db, NOBODY, by)).toBe(false);
    expect(await audit()).toEqual([]);
    expect(await sessionIds()).toEqual(['s1', 's2', 's3']);
  });

  it.each([
    ['ban', () => banAccount(db, 'nguyen', 'spam', by)],
    ['unban', () => unbanAccount(db, 'other', by)],
    ['revoke of sessions', () => revokeAccountSessions(db, 'nguyen', by)],
    ['delete', () => deleteAccount(db, 'nguyen', by)],
  ])('undoes a %s when the log cannot be written', async (_, act) => {
    await db.update(user).set({ banned: true, banReason: 'spam' }).where(eq(user.id, 'other'));
    const state = async () => [
      await db.select().from(user).orderBy(user.id),
      await db.select().from(account).orderBy(account.id),
      await db.select().from(session).orderBy(session.id),
    ];
    const before = await state();
    await db.$client.exec('drop table admin_audit');

    await expect(act()).rejects.toThrow();

    expect(await state()).toEqual(before);
  });

  it('pages the log newest first, before an entry', async () => {
    for (const action of ['one', 'two', 'three']) await db.transaction((tx) => recordAudit(tx, by, { action }));

    const first = await listAudit(db, { limit: 2 });
    expect(first.map((e) => e.action)).toEqual(['three', 'two']);
    expect(first[0]).toMatchObject({ targetType: null, targetId: null, targetLabel: null, detail: {} });
    expect((await listAudit(db, { before: first[1]!.id, limit: 2 })).map((e) => e.action)).toEqual(['one']);
  });
});
