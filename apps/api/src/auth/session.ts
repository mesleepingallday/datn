import type { MiddlewareHandler } from 'hono';
import { ApiError } from '../http';
import type { Auth } from './auth';

export type SessionUser = { id: string; name: string; email: string; emailVerified: boolean };

declare module 'hono' {
  interface ContextVariableMap {
    user: SessionUser;
  }
}

/** Requires a valid Better Auth session (cookie or bearer); sets `c.var.user`. */
export function requireSession(auth: Auth | null): MiddlewareHandler {
  return async (c, next) => {
    if (!auth) throw new ApiError(503, 'AUTH_NOT_CONFIGURED', 'Accounts are not configured on this server');
    const found = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!found) throw new ApiError(401, 'UNAUTHENTICATED', 'Sign in to use this');
    const { id, name, email, emailVerified } = found.user;
    c.set('user', { id, name, email, emailVerified });
    await next();
  };
}
