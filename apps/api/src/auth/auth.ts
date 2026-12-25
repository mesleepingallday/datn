import { deleteUnverifiedUserByEmail, type Db } from '@vr/db';
import * as schema from '@vr/db';
import { expo } from '@better-auth/expo';
import { betterAuth, createLogger } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { admin, emailOTP, phoneNumber } from 'better-auth/plugins';
import { isPasswordCompromised } from 'better-auth/plugins/haveibeenpwned';
import { isPlaceholderEmail, normalizeVnPhone, PHONE_EMAIL_DOMAIN } from '@vr/core';
import { adminOrigins, isLocalDev, parseWebOrigins, type Env } from './env';
import { loggable } from '../log';
import { createCodeLimiter } from './code-limit';
import { codeEmail, existingAccountEmail, langFrom, phoneCodeSms } from './messages';
import type { Mailer } from './mailer';
import { hashPassword, verifyPassword } from './password';
import type { SmsSender } from './sms';

export type { SmsSender } from './sms';

export type AuthDeps = {
  mailer: Mailer;
  sms?: SmsSender;
  env: Env;
  /** Defaults to `parseWebOrigins(env)`. */
  webOrigins?: string[];
};

/** Thrown by `createAuth` when the secret is missing outside development. */
export class AuthConfigError extends Error {
  readonly code = 'AUTH_NOT_CONFIGURED';
}

const DEV_SECRET = 'dev-only-secret-do-not-use-in-production-0123456789';
/** Set by the server from the connection's address; never trusted from the client. */
export const CLIENT_IP_HEADER = 'x-vr-client-ip';
/**
 * Every route of the `admin` plugin. It is used for its ban check only: the routes include impersonation and setting
 * passwords, and leave no audit entry (ADR-0010). A test compares this list with the plugin's endpoints.
 */
export const DISABLED_ADMIN_PATHS = [
  '/admin/set-role',
  '/admin/get-user',
  '/admin/create-user',
  '/admin/update-user',
  '/admin/list-users',
  '/admin/list-user-sessions',
  '/admin/unban-user',
  '/admin/ban-user',
  '/admin/impersonate-user',
  '/admin/stop-impersonating',
  '/admin/revoke-user-session',
  '/admin/revoke-user-sessions',
  '/admin/remove-user',
  '/admin/set-user-password',
  '/admin/has-permission',
];
/** Better Auth's own log, which keeps its levels and its look. */
const authLog = createLogger();
const DAY = 60 * 60 * 24;
/** Paths whose body carries a password that is about to be stored, and the field that holds it. */
const PASSWORD_FIELDS: Record<string, string> = {
  '/sign-up/email': 'password',
  '/change-password': 'newPassword',
  '/reset-password': 'newPassword',
  '/email-otp/reset-password': 'password',
};
const HIBP_TIMEOUT_MS = 4000;
/** Paths that check a code someone typed; wrong answers are counted per destination. */
const PHONE_VERIFY = '/phone-number/verify';
/** Only these answers mean someone typed a wrong or stale code; other 4xx (weak password, bad body) are not guesses. */
const OTP_FAILURE_CODES = new Set(['INVALID_OTP', 'OTP_EXPIRED', 'TOO_MANY_ATTEMPTS']);
/** Which stored code a verify path checks (Better Auth's identifier is `<type>-otp-<email>`). */
function emailOtpType(path: string, body: Record<string, unknown> | undefined): string | null {
  if (path === '/email-otp/verify-email') return 'email-verification';
  if (path === '/email-otp/reset-password') return 'forget-password';
  return typeof body?.type === 'string' ? body.type : null;
}
const EMAIL_VERIFY_PATHS = ['/email-otp/verify-email', '/email-otp/check-verification-otp', '/email-otp/reset-password'];

/** The claims of a Google ID token. Only called on tokens Better Auth has already verified (or just received from Google's token endpoint). */
function idTokenClaims(token: string): Record<string, unknown> | null {
  try {
    return JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8')) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Have I Been Pwned range check (k-anonymity: only a 5-character hash prefix leaves the server).
 * Fails open: if the service is unreachable, slow or answers badly, the password is allowed and the failure is logged.
 */
const lockedError = () =>
  APIError.from('TOO_MANY_REQUESTS', { code: 'TOO_MANY_FAILED_CODES', message: 'Too many wrong codes. Try again tomorrow.' });

let breachCheckFailures = 0;

async function isBreached(password: string): Promise<boolean> {
  try {
    return await Promise.race([
      isPasswordCompromised(password),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), HIBP_TIMEOUT_MS).unref()),
    ]);
  } catch (err) {
    breachCheckFailures++;
    console.error(`[auth] breached-password check unavailable, allowing the password (fail-open #${breachCheckFailures} since start):`, err instanceof Error ? err.message : err);
    return false;
  }
}

/** `AUTH_RATE_LIMIT=off` / `HIBP_CHECK=off` take effect only in local dev or tests. */
export function safetySwitches(env: Env): { rateLimitOff: boolean; hibpOff: boolean; ignored: string[] } {
  const allowed = isLocalDev(env) || env.NODE_ENV === 'test';
  const rateLimitOff = allowed && env.AUTH_RATE_LIMIT === 'off';
  const hibpOff = allowed && env.HIBP_CHECK === 'off';
  const ignored = [env.AUTH_RATE_LIMIT === 'off' && !rateLimitOff && 'AUTH_RATE_LIMIT=off', env.HIBP_CHECK === 'off' && !hibpOff && 'HIBP_CHECK=off'].filter((x): x is string => !!x);
  return { rateLimitOff, hibpOff, ignored };
}

/** Text that Postgres and a URL can hold: no NUL and no half of a surrogate pair. */
const isStorable = (text: string) => !/\0|\p{Surrogate}/u.test(text);

export function createAuth(db: Db, deps: AuthDeps): Auth {
  const { mailer, sms, env } = deps;
  const dev = isLocalDev(env);
  const secret = env.BETTER_AUTH_SECRET || (dev ? DEV_SECRET : '');
  if (!secret) throw new AuthConfigError('BETTER_AUTH_SECRET is not set: add it to apps/api/.env (openssl rand -base64 32)');

  // Test-only switches: honoured on a developer's machine or under NODE_ENV=test, ignored (server.ts warns) anywhere else.
  const { rateLimitOff, hibpOff } = safetySwitches(env);

  const webOrigins = deps.webOrigins ?? parseWebOrigins(env);
  const port = env.PORT || '3000';

  const limiter = createCodeLimiter(db, secret);
  const googleIds = [env.GOOGLE_WEB_CLIENT_ID, env.GOOGLE_ANDROID_CLIENT_ID, env.GOOGLE_IOS_CLIENT_ID].filter((id): id is string => !!id);

  const langOf = (ctx: { request?: Request | undefined; headers?: Headers | undefined } | null | undefined) =>
    langFrom(ctx?.request?.headers.get('x-lang') ?? ctx?.headers?.get('x-lang'));

  const auth = betterAuth({
    appName: 'Tra cứu Đường sắt',
    // An unexpected error goes to `app.onError`. Otherwise the router prints it whole, with emails and password hashes.
    onAPIError: { throw: true },
    logger: { log: (level, message, ...args) => authLog[level](String(loggable(message)), ...args.map(loggable)) },
    baseURL: env.BETTER_AUTH_URL || `http://localhost:${port}`,
    basePath: '/api/auth',
    secret,
    database: drizzleAdapter(db, { provider: 'pg', schema }),
    trustedOrigins: ['vr://', ...webOrigins, ...adminOrigins(env), ...(dev ? ['exp://**', 'exp+nguyen-hai://**'] : [])],
    // Not used by the app: block the sign-in-by-code and change-email flows.
    // Phone sign-in is code-only: no phone+password sign-in, no phone password reset.
    disabledPaths: [
      '/sign-in/email-otp',
      '/email-otp/request-email-change',
      '/email-otp/change-email',
      '/sign-in/phone-number',
      '/phone-number/request-password-reset',
      '/phone-number/reset-password',
      // Deprecated alias of /email-otp/request-password-reset: it issues a fresh code without passing the send cap.
      '/forget-password/email-otp',
      ...DISABLED_ADMIN_PATHS,
    ],
    // Google joins an existing account with the same verified address.
    account: { accountLinking: { enabled: true, trustedProviders: ['google'] } },
    // Only when the web client id is set; otherwise /sign-in/social answers PROVIDER_NOT_FOUND.
    // The array is accepted as the ID token audience (web, Android, iOS); the redirect flow uses the first (web).
    socialProviders: env.GOOGLE_WEB_CLIENT_ID
      ? {
          google: {
            clientId: googleIds,
            clientSecret: env.GOOGLE_CLIENT_SECRET ?? '',
            // Same mapping as Better Auth's default, plus one rule: when Google vouches for the address, an unconfirmed
            // email sign-up for it is removed first, so a squatter cannot keep the real owner out (or merge into their account).
            getUserInfo: async (token) => {
              const c = token.idToken ? idTokenClaims(token.idToken) : null;
              if (!c || typeof c.email !== 'string') return null;
              const verified = c.email_verified === true || c.email_verified === 'true';
              if (verified) await deleteUnverifiedUserByEmail(db, c.email);
              return {
                user: { name: String(c.name ?? ''), email: c.email, image: typeof c.picture === 'string' ? c.picture : undefined, emailVerified: verified },
                data: c as never,
              };
            },
          },
        }
      : {},
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        const body = ctx.body as Record<string, unknown> | undefined;

        if (ctx.path.startsWith('/phone-number/')) {
          if (!sms) throw APIError.from('SERVICE_UNAVAILABLE', { code: 'SMS_UNAVAILABLE', message: 'Phone sign-in is not available on this server' });
          // +84 mobiles only (SMS-pumping fraud); stored and compared in E.164 whatever the person typed.
          const e164 = typeof body?.phoneNumber === 'string' ? normalizeVnPhone(body.phoneNumber) : null;
          if (!e164) throw APIError.from('BAD_REQUEST', { code: 'INVALID_PHONE_NUMBER', message: 'Only Vietnamese (+84) mobile numbers are supported' });
          if (ctx.path === PHONE_VERIFY && (await limiter.isLocked('sms', e164))) throw lockedError();
          // The cap is checked here, before the endpoint runs: the endpoint issues a fresh code (and resets the
          // wrong-attempt counter) before it sends, so a capped request that reached it would still reset the guesses.
          if (ctx.path === '/phone-number/send-otp' && !(await limiter.allow('sms', e164, 'phone-sign-in'))) return ctx.json({ message: 'code sent' });
          // Without a session the answer would still describe the account, its ban included.
          return { context: { ...ctx, body: { ...body, phoneNumber: e164, disableSession: false } } };
        }

        const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : null;
        if (email && EMAIL_VERIFY_PATHS.includes(ctx.path) && (await limiter.isLocked('email', email))) throw lockedError();
        // Same reason as for phone: the email-OTP endpoints issue a fresh code before they call sendVerificationOTP.
        // Sign-up and sign-in also send codes but must run; they are counted in sendVerificationOTP below.
        if (email && (ctx.path === '/email-otp/request-password-reset' || ctx.path === '/email-otp/send-verification-otp')) {
          const type = ctx.path === '/email-otp/request-password-reset' ? 'forget-password' : String(body?.type ?? '');
          if ((type === 'email-verification' || type === 'forget-password') && !(await limiter.allow('email', email, type))) return ctx.json({ success: true });
        }

        // The placeholder email of phone accounts must not be claimable by email sign-up.
        if (typeof body?.email === 'string' && isPlaceholderEmail(body.email.trim())) {
          throw APIError.from('BAD_REQUEST', { code: 'INVALID_EMAIL', message: 'Invalid email' });
        }

        // The database or the link in the mail cannot hold such text. Both come into play for a new email only.
        if (ctx.path === '/sign-up/email' && [body?.name, body?.image, body?.callbackURL].some((v) => typeof v === 'string' && !isStorable(v))) {
          throw APIError.from('BAD_REQUEST', { code: 'INVALID_TEXT', message: 'Invalid text' });
        }
        // Better Auth refuses it for a new email only, which tells whether the email has an account.
        if (ctx.path === '/sign-up/email' && body?.phoneNumber != null) {
          throw APIError.from('BAD_REQUEST', { code: 'PHONE_NUMBER_CANNOT_BE_SET', message: 'A phone number cannot be set at sign-up' });
        }

        const field = PASSWORD_FIELDS[ctx.path];
        const password = field ? body?.[field] : undefined;
        if (!(hibpOff) && typeof password === 'string' && password.length >= 8 && (await isBreached(password))) {
          throw APIError.from('BAD_REQUEST', {
            code: 'PASSWORD_COMPROMISED',
            message: 'This password appears in a known data breach. Choose a different one.',
          });
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        const returned = ctx.context.returned;
        if (!(returned instanceof APIError) || returned.statusCode < 400) return;
        if ((returned.body as { code?: string } | undefined)?.code === 'TOO_MANY_FAILED_CODES') return;
        const failure = (returned.body as { code?: string } | undefined)?.code;
        if (!failure || !OTP_FAILURE_CODES.has(failure)) return;
        const body = ctx.body as Record<string, unknown> | undefined;
        // A wrong guess only counts when a code was issued for this destination: expired / exhausted codes prove one
        // existed; a plain INVALID_OTP is checked against the stored code (kept, with its attempts, after a wrong guess).
        // Otherwise anyone could lock a victim out by guessing at an address that never asked for a code.
        const issued = async (identifier: string | null) =>
          failure !== 'INVALID_OTP' || (!!identifier && !!(await ctx.context.internalAdapter.findVerificationValue(identifier)));
        if (ctx.path === PHONE_VERIFY) {
          const e164 = typeof body?.phoneNumber === 'string' ? normalizeVnPhone(body.phoneNumber) : null;
          if (e164 && (await issued(`phone-number-otp-${e164}`))) await limiter.recordFailure('sms', e164);
        } else if (EMAIL_VERIFY_PATHS.includes(ctx.path) && typeof body?.email === 'string') {
          const email = body.email.trim().toLowerCase();
          const type = emailOtpType(ctx.path, body);
          if (await issued(type ? `${type}-otp-${email}` : null)) await limiter.recordFailure('email', email);
        }
      }),
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      password: { hash: hashPassword, verify: verifyPassword },
      // The user described then: as the database would have made it, down to the columns of the plugins.
      customSyntheticUser: ({ coreFields, additionalFields, id }) => ({ ...coreFields, ...additionalFields, role: 'user', banned: false, phoneNumberVerified: false, id }),
      // Sign-up with a taken email answers like a new one; the owner gets this notice instead.
      onExistingUserSignUp: async ({ user }, request) => {
        await mailer.send({ to: user.email, ...existingAccountEmail(langFrom(request?.headers.get('x-lang'))) });
      },
    },
    emailVerification: { autoSignInAfterVerification: true, sendOnSignIn: true },
    session: { expiresIn: 30 * DAY, updateAge: DAY },
    user: { deleteUser: { enabled: true } },
    advanced: {
      cookiePrefix: 'vr',
      // Only the header the server sets from the socket address: X-Forwarded-For is client-controlled.
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
      // Mail goes out after the response, so a real account and an unknown one answer in the same time.
      backgroundTasks: {
        handler: (p) => void p.catch((err) => console.error('[auth] background task failed:', loggable(err))),
      },
    },
    rateLimit: {
      enabled: !rateLimitOff,
      storage: 'database',
      window: 60,
      max: 100,
      customRules: {
        '/sign-in/email': { window: 60, max: 5 },
        '/sign-up/email': { window: 60, max: 3 },
        '/phone-number/send-otp': { window: 60, max: 3 },
        '/phone-number/verify': { window: 60, max: 10 },
        '/email-otp/send-verification-otp': { window: 60, max: 3 },
        '/email-otp/request-password-reset': { window: 60, max: 3 },
        '/email-otp/verify-email': { window: 60, max: 10 },
        '/email-otp/check-verification-otp': { window: 60, max: 10 },
        '/email-otp/reset-password': { window: 60, max: 10 },
      },
    },
    plugins: [
      expo(),
      // Refuses a new session for a banned account (BANNED_USER).
      admin(),
      emailOTP({
        otpLength: 6,
        expiresIn: 600,
        allowedAttempts: 5,
        overrideDefaultEmailVerification: true,
        async sendVerificationOTP({ email, otp, type }, ctx) {
          if (type === 'sign-in' || type === 'change-email') return;
          if (isPlaceholderEmail(email)) return;
          // The email-OTP routes were capped in the before-hook; sign-up and sign-in sends are counted here.
          // Over the cap: send nothing (the response is already the same).
          // (Sign-up reaches /email-otp/send-verification-otp internally, without the hooks: compare with the URL requested.)
          const requested = ctx?.request ? new URL(ctx.request.url).pathname : '';
          const counted = (ctx?.path === '/email-otp/request-password-reset' || ctx?.path === '/email-otp/send-verification-otp') && requested.endsWith(ctx.path);
          if (!counted && !(await limiter.allow('email', email, type))) return;
          await mailer.send({ to: email, ...codeEmail(langOf(ctx), type, otp) });
        },
      }),
      phoneNumber({
        otpLength: 6,
        expiresIn: 300,
        allowedAttempts: 5,
        phoneNumberValidator: (phone) => normalizeVnPhone(phone) === phone,
        async sendOTP({ phoneNumber: to, code }, ctx) {
          if (!sms) return;
          await sms.send(to, phoneCodeSms(langOf(ctx), code));
        },
        // Signing in with a new number creates the account; the placeholder email is never shown or mailed.
        signUpOnVerification: {
          getTempEmail: (phone) => `${phone.replace(/\D/g, '')}@${PHONE_EMAIL_DOMAIN}`,
          getTempName: (phone) => phone,
        },
      }),
    ],
  });
  return auth;
}

/**
 * What the rest of the server uses of Better Auth. Spelled out because the inferred type of the configured
 * instance (with its plugins) is too large to export from a declaration file.
 */
export interface Auth {
  handler(request: Request): Promise<Response>;
  api: {
    getSession(ctx: { headers: Headers }): Promise<{
      user: { id: string; name: string; email: string; emailVerified: boolean; banned?: boolean | null | undefined; banExpires?: Date | null | undefined };
    } | null>;
  };
}
