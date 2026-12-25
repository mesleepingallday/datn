/**
 * Who may reach `/admin` (admin spec, section 3; ADR-0010).
 *
 * A caller who is not on this machine gets the 404 of an unknown route, so
 * nothing tells them that the page exists.
 */
import { isIPv4 } from 'node:net';
import type { Context, MiddlewareHandler } from 'hono';
import type { Auth } from '../auth/auth';
import { requireSession } from '../auth/session';
import { ApiError } from '../http';

const LOCAL_HOST = /^(?:localhost|127\.0\.0\.1)(?::\d+)?$/;
/** Headers that a proxy or a tunnel adds, by their lower-case name. */
const PROXY_HEADER = /^(?:x-forwarded-.*|forwarded|via|cf-connecting-ip|x-real-ip)$/;

/** 127.0.0.0/8, also IPv4-mapped (`::ffff:127.0.0.1`), and `::1`. */
export function isLoopback(ip: string | undefined): boolean {
  if (!ip) return false;
  const v4 = ip.replace(/^::ffff:/i, '');
  return ip === '::1' || (isIPv4(v4) && v4.startsWith('127.'));
}

/**
 * True if a proxy or a tunnel carried the request. Those connect from loopback, so the socket address proves nothing
 * then. The page is for a browser that talks to this server directly, whatever `TRUST_PROXY_HOPS` is.
 */
const isProxied = (c: Context): boolean => [...c.req.raw.headers.keys()].some((name) => PROXY_HEADER.test(name));

/** For `/admin/*`: listed operators exist, the caller is on this machine, and the request is not from another site. */
export function adminGate(deps: { emails: string[]; clientIp: (c: Context) => string | undefined }): MiddlewareHandler {
  return async (c, next) => {
    // A Request built in a test has no Host header; a server always has one.
    const host = (c.req.header('host') ?? new URL(c.req.url).host).toLowerCase();
    const local = isLoopback(deps.clientIp(c)) && !isProxied(c);
    // The Host check stops DNS rebinding.
    if (deps.emails.length === 0 || !local || !LOCAL_HOST.test(host)) throw new ApiError(404, 'NOT_FOUND', 'Route not found');
    // Another site, or another port of localhost such as the passenger web, may not call or read the admin API.
    const origin = c.req.header('origin');
    if (origin !== undefined && origin !== `http://${host}`) throw new ApiError(403, 'ADMIN_ORIGIN', 'Requests from another origin are not allowed');
    await next();
  };
}

/** For `/admin/api/*`: a session whose verified email is listed. Sets `c.var.user`. */
export function requireAdmin(deps: { emails: string[]; auth: Auth | null }): MiddlewareHandler {
  const listed = new Set(deps.emails.map((email) => email.toLowerCase()));
  const session = requireSession(deps.auth);
  return (c, next) =>
    session(c, async () => {
      const { email, emailVerified } = c.get('user');
      if (!emailVerified || !listed.has(email.toLowerCase())) throw new ApiError(403, 'ADMIN_ONLY', 'This account is not an operator');
      await next();
    });
}
