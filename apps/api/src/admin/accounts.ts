/** `/admin/api/accounts` and `/admin/api/audit` (admin spec, sections 5 and 6). */
import {
  normalizeVnPhone,
  PHONE_EMAIL_DOMAIN,
  type AdminAccountDto,
  type AdminAccountPageDto,
  type AuditAction,
  type AuditEntryDto,
  type AuditPageDto,
  type SignInMethod,
} from '@vr/core';
import {
  banAccount,
  deleteAccount,
  getAccount,
  listAccounts,
  listAudit,
  revokeAccountSessions,
  unbanAccount,
  type AccountRow,
  type AuditBy,
  type AuditRow,
} from '@vr/db';
import type { Context, Hono } from 'hono';
import { z } from 'zod';
import { ApiError, numberParam, parseQuery } from '../http';
import type { AdminDeps } from './routes';

const PAGE_SIZE = 20;

const accountsQuery = z.object({
  q: z.string().trim().max(100).optional(),
  page: numberParam(z.number().int().min(1)).default(1),
});
const auditQuery = z.object({
  before: numberParam(z.number().int().min(1)).optional(),
  limit: numberParam(z.number().int().min(1).max(100)).default(50),
});
const banBody = z.object({ reason: z.string().trim().min(1).max(200) });
const deleteBody = z.object({ confirm: z.string().trim() });

const notFound = () => new ApiError(404, 'ACCOUNT_NOT_FOUND', 'Account not found');

async function readBody<T extends z.ZodType>(c: Context, schema: T, shape: string): Promise<z.infer<T>> {
  const parsed = schema.safeParse(await c.req.json().catch(() => undefined));
  if (!parsed.success) throw new ApiError(400, 'INVALID_BODY', `Body must be ${shape}`);
  return parsed.data;
}

function methodsOf(row: AccountRow): SignInMethod[] {
  const methods: SignInMethod[] = [];
  if (row.providers.includes('credential')) methods.push('password');
  if (row.providers.includes('google')) methods.push('google');
  if (row.phoneNumber !== null && row.phoneNumberVerified) methods.push('phone');
  return methods;
}

/** The fields are named one by one, so a new column cannot leave by accident. */
function accountDto(row: AccountRow, admins: ReadonlySet<string>): AdminAccountDto {
  return {
    id: row.id,
    name: row.name,
    // A phone-only account has a placeholder address, which nobody may see.
    email: row.email.endsWith(`@${PHONE_EMAIL_DOMAIN}`) ? null : row.email,
    emailVerified: row.emailVerified,
    phone: row.phoneNumber,
    methods: methodsOf(row),
    sessions: row.sessions,
    lastActiveAt: row.lastActiveAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    ban: row.banned ? { reason: row.banReason } : null,
    isAdmin: admins.has(row.email.toLowerCase()),
  };
}

export function auditDto(row: AuditRow): AuditEntryDto {
  const { targetType: type, targetId: id, targetLabel: label } = row;
  return {
    id: row.id,
    at: row.at.toISOString(),
    actorEmail: row.actorEmail,
    action: row.action as AuditAction, // only our own actions are written
    target: type !== null && id !== null && label !== null ? { type, id, label } : null,
    detail: row.detail,
  };
}

/** Whether the operator typed the account's email or, if it has none, its phone number. */
function confirms(typed: string, { email, phone }: AdminAccountDto): boolean {
  if (email !== null) return typed.toLowerCase() === email.toLowerCase();
  return phone !== null && normalizeVnPhone(typed) === phone;
}

export function registerAccountRoutes(app: Hono, deps: Pick<AdminDeps, 'db' | 'emails' | 'realNow'>): void {
  const { db, realNow } = deps;
  const admins = new Set(deps.emails.map((email) => email.toLowerCase()));

  async function find(id: string): Promise<AdminAccountDto> {
    const row = await getAccount(db, id, realNow());
    if (!row) throw notFound();
    return accountDto(row, admins);
  }

  /** The account to act on. No action is possible on an operator's. */
  async function targetOf(id: string): Promise<AdminAccountDto> {
    const target = await find(id);
    if (target.isAdmin) throw new ApiError(403, 'TARGET_IS_ADMIN', "An operator's account cannot be acted on");
    return target;
  }

  function by(c: Context): AuditBy {
    const { id, email } = c.get('user');
    return { actorId: id, actorEmail: email, at: realNow() };
  }

  app.get('/admin/api/accounts', async (c) => {
    const { q, page } = parseQuery(accountsQuery, c.req.query());
    const { rows, total } = await listAccounts(db, {
      ...(q === undefined ? {} : { search: q }),
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
      now: realNow(),
    });
    return c.json({ accounts: rows.map((row) => accountDto(row, admins)), total, page, pageSize: PAGE_SIZE } satisfies AdminAccountPageDto);
  });

  app.get('/admin/api/accounts/:id', async (c) => c.json(await find(c.req.param('id'))));

  app.post('/admin/api/accounts/:id/revoke-sessions', async (c) => {
    const { id } = await targetOf(c.req.param('id'));
    const sessions = await revokeAccountSessions(db, id, by(c));
    if (sessions === null) throw notFound();
    return c.json({ sessions });
  });

  app.post('/admin/api/accounts/:id/ban', async (c) => {
    const { id } = await targetOf(c.req.param('id'));
    const { reason } = await readBody(c, banBody, '{ reason }, of 1 to 200 characters');
    const done = await banAccount(db, id, reason, by(c));
    const account = await find(id); // 404 if it was deleted meanwhile
    if (!done) throw new ApiError(409, 'ALREADY_BANNED', 'The account is already banned');
    return c.json(account);
  });

  app.post('/admin/api/accounts/:id/unban', async (c) => {
    const { id } = await targetOf(c.req.param('id'));
    const done = await unbanAccount(db, id, by(c));
    const account = await find(id);
    if (!done) throw new ApiError(409, 'NOT_BANNED', 'The account is not banned');
    return c.json(account);
  });

  app.post('/admin/api/accounts/:id/delete', async (c) => {
    const target = await targetOf(c.req.param('id'));
    const { confirm } = await readBody(c, deleteBody, '{ confirm }');
    if (!confirms(confirm, target)) {
      throw new ApiError(400, 'CONFIRM_MISMATCH', "confirm must be the account's email, or its phone number if it has no email");
    }
    if (!(await deleteAccount(db, target.id, by(c)))) throw notFound();
    return c.json({ ok: true });
  });

  app.get('/admin/api/audit', async (c) => {
    const { before, limit } = parseQuery(auditQuery, c.req.query());
    // One more than asked for tells whether there is a next page.
    const rows = await listAudit(db, { ...(before === undefined ? {} : { before }), limit: limit + 1 });
    const entries = rows.slice(0, limit).map(auditDto);
    const last = entries.at(-1);
    return c.json({ entries, nextBefore: rows.length > limit && last ? last.id : null } satisfies AuditPageDto);
  });
}
