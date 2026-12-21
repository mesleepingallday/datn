import { and, eq, gt, lt, sql } from 'drizzle-orm';
import type { Db } from './client';
import { authCodeLog } from './schema';

/** Number of codes sent to `destinationHash` since `since`. */
export async function countAuthCodesSince(db: Db, destinationHash: string, since: Date): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(authCodeLog)
    .where(and(eq(authCodeLog.destinationHash, destinationHash), gt(authCodeLog.sentAt, since)));
  return row?.n ?? 0;
}

/** Records one code send, and drops rows older than `keepSince` (they no longer count toward any cap). */
export async function logAuthCode(
  db: Db,
  entry: { destinationHash: string; channel: string; purpose: string; sentAt: Date },
  keepSince: Date,
): Promise<void> {
  await db.insert(authCodeLog).values(entry);
  await db.delete(authCodeLog).where(lt(authCodeLog.sentAt, keepSince));
}
