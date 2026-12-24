import { isPlaceholderEmail, maskEmail, PHONE_EMAIL_DOMAIN } from '@vr/core';
import { and, asc, count, desc, eq, gt, inArray, like, lt, max, notLike, or, sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import type { Db, Tx } from './client';
import { account, adminAudit, session, user } from './schema';

/** The administrator who acts, and when. */
export type AuditBy = { actorId: string; actorEmail: string; at: Date };
export type AuditTarget = { type: string; id: string; label: string };
export type AuditRow = typeof adminAudit.$inferSelect;

export type AccountRow = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  phoneNumber: string | null;
  phoneNumberVerified: boolean;
  createdAt: Date;
  banned: boolean;
  banReason: string | null;
  /** Distinct, sorted. */
  providers: string[];
  /** Those not expired. */
  sessions: number;
  /** When the newest of those sessions was last updated. */
  lastActiveAt: Date | null;
};

/** Takes the transaction of the change it records, so that neither happens without the other. */
export async function recordAudit(
  tx: Tx,
  by: AuditBy,
  entry: { action: string; target?: AuditTarget; detail?: Record<string, string | number> },
): Promise<void> {
  await tx.insert(adminAudit).values({
    ...by,
    action: entry.action,
    targetType: entry.target?.type,
    targetId: entry.target?.id,
    targetLabel: entry.target?.label,
    detail: entry.detail,
  });
}

/** Newest first. `before` is the id of an entry already seen. */
export async function listAudit(db: Db, q: { before?: number; limit: number }): Promise<AuditRow[]> {
  return db
    .select()
    .from(adminAudit)
    .where(q.before === undefined ? undefined : lt(adminAudit.id, q.before))
    .orderBy(desc(adminAudit.id))
    .limit(q.limit);
}

/** The blocks of combining marks, which NFD splits accents into. */
const MARKS = '[\\u0300-\\u036f\\u1ab0-\\u1aff\\u1dc0-\\u1dff\\u20d0-\\u20ff\\ufe20-\\ufe2f]';

/**
 * Lowercase, without accents, đ as d. The text searched and the text typed both go
 * through it, so that they cannot differ in which marks they lose.
 */
const folded = (x: SQLWrapper | string) => sql`translate(lower(regexp_replace(normalize(${x}, NFD), ${MARKS}, '', 'g')), 'đ', 'd')`;

/** A LIKE pattern for text that holds `s` as it is. */
const holding = (s: string) => `%${s.replace(/[\\%_]/g, '\\$&')}%`;

/**
 * The LIKE pattern of the phone numbers (+84…) that a typed part of one can mean, or null if it is no such part.
 * A leading 0 or 84 is the start of a number; other digits may be anywhere in it.
 */
function phonePattern(typed: string): string | null {
  const [, digits] = /^\+?(\d+)$/.exec(typed.replace(/[\s.()[\]-]/g, '')) ?? [];
  if (!digits) return null;
  if (digits.startsWith('0')) return `+84${digits.slice(1)}%`;
  return digits.startsWith('84') ? `+${digits}%` : `%${digits}%`;
}

function matching(search: string): SQL | undefined {
  const needle = search.trim();
  if (!needle) return undefined;
  const pattern = holding(needle);
  const phone = phonePattern(needle);
  return or(
    like(folded(user.name), folded(pattern)),
    and(notLike(user.email, `%@${PHONE_EMAIL_DOMAIN}`), like(folded(user.email), folded(pattern))),
    phone ? like(user.phoneNumber, phone) : undefined,
  );
}

async function withActivity(db: Db, users: (typeof user.$inferSelect)[], now: Date): Promise<AccountRow[]> {
  const ids = users.map((u) => u.id);
  const providers = await db
    .selectDistinct({ userId: account.userId, providerId: account.providerId })
    .from(account)
    .where(inArray(account.userId, ids))
    .orderBy(asc(account.providerId));
  const sessions = await db
    .select({ userId: session.userId, n: count(), lastActiveAt: max(session.updatedAt) })
    .from(session)
    .where(and(inArray(session.userId, ids), gt(session.expiresAt, now)))
    .groupBy(session.userId);
  return users.map((u) => {
    const live = sessions.find((s) => s.userId === u.id);
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      emailVerified: u.emailVerified,
      phoneNumber: u.phoneNumber,
      phoneNumberVerified: u.phoneNumberVerified,
      createdAt: u.createdAt,
      banned: u.banned ?? false,
      banReason: u.banReason,
      providers: providers.filter((p) => p.userId === u.id).map((p) => p.providerId),
      sessions: live?.n ?? 0,
      lastActiveAt: live?.lastActiveAt ?? null,
    };
  });
}

/** Newest first, then by id. `total` counts every match, not only the page. */
export async function listAccounts(
  db: Db,
  q: { search?: string; limit: number; offset: number; now: Date },
): Promise<{ rows: AccountRow[]; total: number }> {
  const where = q.search === undefined ? undefined : matching(q.search);
  const users = await db.select().from(user).where(where).orderBy(desc(user.createdAt), asc(user.id)).limit(q.limit).offset(q.offset);
  const [all] = await db.select({ n: count() }).from(user).where(where);
  return { rows: await withActivity(db, users, q.now), total: all?.n ?? 0 };
}

export async function getAccount(db: Db, id: string, now: Date): Promise<AccountRow | null> {
  const users = await db.select().from(user).where(eq(user.id, id));
  const [row] = await withActivity(db, users, now);
  return row ?? null;
}

type Named = { id: string; email: string; phoneNumber: string | null };
const named = { id: user.id, email: user.email, phoneNumber: user.phoneNumber };

function targetOf(u: Named): AuditTarget {
  const label = isPlaceholderEmail(u.email) ? `•••${u.phoneNumber?.slice(-3) ?? ''}` : maskEmail(u.email);
  return { type: 'account', id: u.id, label };
}

/** Deletes every session of the account. Returns how many had not expired at `at`. */
async function endSessions(tx: Tx, userId: string, at: Date): Promise<number> {
  const ended = await tx.delete(session).where(eq(session.userId, userId)).returning({ expiresAt: session.expiresAt });
  return ended.filter((s) => s.expiresAt > at).length;
}

/** Returns how many valid sessions ended, or null for an unknown account. */
export async function revokeAccountSessions(db: Db, id: string, by: AuditBy): Promise<number | null> {
  return db.transaction(async (tx) => {
    const [u] = await tx.select(named).from(user).where(eq(user.id, id));
    if (!u) return null;
    const sessions = await endSessions(tx, id, by.at);
    await recordAudit(tx, by, { action: 'account.revoke_sessions', target: targetOf(u), detail: { sessions } });
    return sessions;
  });
}

/** Bans without an end and signs the account out. False if it is unknown or already banned. */
export async function banAccount(db: Db, id: string, reason: string, by: AuditBy): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [u] = await tx
      .update(user)
      .set({ banned: true, banReason: reason, banExpires: null })
      .where(and(eq(user.id, id), sql`${user.banned} is not true`))
      .returning(named);
    if (!u) return false;
    await endSessions(tx, id, by.at);
    await recordAudit(tx, by, { action: 'account.ban', target: targetOf(u), detail: { reason } });
    return true;
  });
}

/** False if the account is unknown or not banned. */
export async function unbanAccount(db: Db, id: string, by: AuditBy): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [u] = await tx
      .update(user)
      .set({ banned: false, banReason: null, banExpires: null })
      .where(and(eq(user.id, id), eq(user.banned, true)))
      .returning(named);
    if (!u) return false;
    await recordAudit(tx, by, { action: 'account.unban', target: targetOf(u) });
    return true;
  });
}

/** Its sign-in methods and sessions go with it by cascade. False for an unknown account. */
export async function deleteAccount(db: Db, id: string, by: AuditBy): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [u] = await tx.delete(user).where(eq(user.id, id)).returning(named);
    if (!u) return false;
    await recordAudit(tx, by, { action: 'account.delete', target: targetOf(u) });
    return true;
  });
}
