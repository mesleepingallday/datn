import { and, eq, gt, lt, ne, sql } from 'drizzle-orm';
import type { Db } from './client';
import { authCodeLog, user } from './schema';

/** `purpose` of the rows that record a wrong code (not a send). */
export const VERIFY_FAIL = 'verify-fail';

export type SendCaps = { shortSince: Date; shortMax: number; daySince: Date; dayMax: number };

/**
 * Records a code send unless a cap is reached; returns whether it was recorded.
 * Count and insert run in one transaction under a per-destination advisory lock, so concurrent requests
 * cannot all see "under the cap" and overshoot it. Wrong-code rows do not count as sends.
 */
export async function tryLogAuthCode(
  db: Db,
  entry: { destinationHash: string; channel: string; purpose: string; sentAt: Date },
  caps: SendCaps,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${entry.destinationHash}))`);
    const count = async (since: Date) => {
      const [row] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(authCodeLog)
        .where(and(eq(authCodeLog.destinationHash, entry.destinationHash), ne(authCodeLog.purpose, VERIFY_FAIL), gt(authCodeLog.sentAt, since)));
      return row?.n ?? 0;
    };
    if ((await count(caps.shortSince)) >= caps.shortMax || (await count(caps.daySince)) >= caps.dayMax) return false;
    await tx.insert(authCodeLog).values(entry);
    return true;
  });
}

/** Number of wrong codes recorded for `destinationHash` since `since`. */
export async function countAuthFailuresSince(db: Db, destinationHash: string, since: Date): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(authCodeLog)
    .where(and(eq(authCodeLog.destinationHash, destinationHash), eq(authCodeLog.purpose, VERIFY_FAIL), gt(authCodeLog.sentAt, since)));
  return row?.n ?? 0;
}

export async function logAuthFailure(db: Db, entry: { destinationHash: string; channel: string; at: Date }): Promise<void> {
  await db.insert(authCodeLog).values({ destinationHash: entry.destinationHash, channel: entry.channel, purpose: VERIFY_FAIL, sentAt: entry.at });
}

/** Drops rows older than `before`: they no longer count toward any cap. */
export async function purgeAuthCodesBefore(db: Db, before: Date): Promise<void> {
  await db.delete(authCodeLog).where(lt(authCodeLog.sentAt, before));
}

/**
 * Removes an email sign-up that was never confirmed (its credential account and sessions go with it by cascade).
 * Called when Google has just proven the same address, so a squatter cannot hold it. A banned one stays: only an
 * operator ends a ban. Returns whether a row was removed.
 */
export async function deleteUnverifiedUserByEmail(db: Db, email: string): Promise<boolean> {
  const rows = await db
    .delete(user)
    .where(and(eq(user.email, email.trim().toLowerCase()), eq(user.emailVerified, false), sql`${user.banned} is not true`))
    .returning({ id: user.id });
  return rows.length > 0;
}
