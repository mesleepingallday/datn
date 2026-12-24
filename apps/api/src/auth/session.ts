import type { MiddlewareHandler } from 'hono';
import { ApiError } from '../http';
import type { Auth } from './auth';

export type SessionUser = { id: string; name: string; email: string; emailVerified: boolean };

declare module 'hono' {
  interface ContextVariableMap {
    user: SessionUser;
  }
}

/** By the real clock, like the ban check at sign-in. */
const isBanned = ({ banned, banExpires }: { banned?: boolean | null | undefined; banExpires?: Date | null | undefined }) =>
  banned === true && (!banExpires || banExpires.getTime() > Date.now());

/**
 * Requires a valid Better Auth session (cookie or bearer); sets `c.var.user`.
 * A ban deletes the sessions there are, but a sign-in under way can still add one: that one counts as none.
 */
export function requireSession(auth: Auth | null): MiddlewareHandler {
  return async (c, next) => {
    if (!auth) throw new ApiError(503, 'AUTH_NOT_CONFIGURED', 'Accounts are not configured on this server');
    const found = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!found || isBanned(found.user)) throw new ApiError(401, 'UNAUTHENTICATED', 'Sign in to use this');
    const { id, name, email, emailVerified } = found.user;
    c.set('user', { id, name, email, emailVerified });
    await next();
  };
}
