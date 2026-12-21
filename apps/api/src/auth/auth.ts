import type { Db } from '@vr/db';
import * as schema from '@vr/db';
import { expo } from '@better-auth/expo';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { emailOTP, phoneNumber } from 'better-auth/plugins';
import { isPasswordCompromised } from 'better-auth/plugins/haveibeenpwned';
import { normalizeVnPhone } from '@vr/core';
import { isLocalDev, parseWebOrigins, type Env } from './env';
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
const DAY = 60 * 60 * 24;
/** RFC 2606 reserves `.invalid`: a phone-only account's placeholder email can never receive mail. */
const PHONE_EMAIL_DOMAIN = 'phone.invalid';
/** Paths whose body carries a password that is about to be stored, and the field that holds it. */
const PASSWORD_FIELDS: Record<string, string> = {
  '/sign-up/email': 'password',
  '/change-password': 'newPassword',
  '/reset-password': 'newPassword',
  '/email-otp/reset-password': 'password',
};
const HIBP_TIMEOUT_MS = 4000;

/**
 * Have I Been Pwned range check (k-anonymity: only a 5-character hash prefix leaves the server).
 * Fails open: if the service is unreachable, slow or answers badly, the password is allowed and the failure is logged.
 */
async function isBreached(password: string): Promise<boolean> {
  try {
    return await Promise.race([
      isPasswordCompromised(password),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), HIBP_TIMEOUT_MS).unref()),
    ]);
  } catch (err) {
    console.error('[auth] breached-password check unavailable, allowing the password:', err instanceof Error ? err.message : err);
    return false;
  }
}

export function createAuth(db: Db, deps: AuthDeps): Auth {
  const { mailer, sms, env } = deps;
  const dev = isLocalDev(env);
  const secret = env.BETTER_AUTH_SECRET || (dev ? DEV_SECRET : '');
  if (!secret) throw new AuthConfigError('BETTER_AUTH_SECRET is not set: add it to apps/api/.env (openssl rand -base64 32)');

  const webOrigins = deps.webOrigins ?? parseWebOrigins(env);
  const port = env.PORT || '3000';

  const limiter = createCodeLimiter(db, secret);
  const googleIds = [env.GOOGLE_WEB_CLIENT_ID, env.GOOGLE_ANDROID_CLIENT_ID, env.GOOGLE_IOS_CLIENT_ID].filter((id): id is string => !!id);

  const langOf = (ctx: { request?: Request | undefined; headers?: Headers | undefined } | null | undefined) =>
    langFrom(ctx?.request?.headers.get('x-lang') ?? ctx?.headers?.get('x-lang'));

  const auth = betterAuth({
    appName: 'Tra cứu Đường sắt',
    baseURL: env.BETTER_AUTH_URL || `http://localhost:${port}`,
    basePath: '/api/auth',
    secret,
    database: drizzleAdapter(db, { provider: 'pg', schema }),
    trustedOrigins: ['vr://', ...webOrigins, ...(dev ? ['exp://**', 'exp+nguyen-hai://**'] : [])],
    // Not used by the app: block the sign-in-by-code and change-email flows.
    // Phone sign-in is code-only: no phone+password sign-in, no phone password reset.
    disabledPaths: [
      '/sign-in/email-otp',
      '/email-otp/request-email-change',
      '/email-otp/change-email',
      '/sign-in/phone-number',
      '/phone-number/request-password-reset',
      '/phone-number/reset-password',
    ],
    // Google joins an existing account with the same verified address.
    account: { accountLinking: { enabled: true, trustedProviders: ['google'] } },
    // Only when the web client id is set; otherwise /sign-in/social answers PROVIDER_NOT_FOUND.
    // The array is accepted as the ID token audience (web, Android, iOS); the redirect flow uses the first (web).
    socialProviders: env.GOOGLE_WEB_CLIENT_ID
      ? { google: { clientId: googleIds, clientSecret: env.GOOGLE_CLIENT_SECRET ?? '' } }
      : {},
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        const body = ctx.body as Record<string, unknown> | undefined;

        if (ctx.path.startsWith('/phone-number/')) {
          if (!sms) throw APIError.from('SERVICE_UNAVAILABLE', { code: 'SMS_UNAVAILABLE', message: 'Phone sign-in is not available on this server' });
          // +84 mobiles only (SMS-pumping fraud); stored and compared in E.164 whatever the person typed.
          const e164 = typeof body?.phoneNumber === 'string' ? normalizeVnPhone(body.phoneNumber) : null;
          if (!e164) throw APIError.from('BAD_REQUEST', { code: 'INVALID_PHONE_NUMBER', message: 'Only Vietnamese (+84) mobile numbers are supported' });
          return { context: { ...ctx, body: { ...body, phoneNumber: e164 } } };
        }

        // The placeholder email of phone accounts must not be claimable by email sign-up.
        if (typeof body?.email === 'string' && body.email.trim().toLowerCase().endsWith(`@${PHONE_EMAIL_DOMAIN}`)) {
          throw APIError.from('BAD_REQUEST', { code: 'INVALID_EMAIL', message: 'Invalid email' });
        }

        const field = PASSWORD_FIELDS[ctx.path];
        const password = field ? body?.[field] : undefined;
        if (env.HIBP_CHECK !== 'off' && typeof password === 'string' && password.length >= 8 && (await isBreached(password))) {
          throw APIError.from('BAD_REQUEST', {
            code: 'PASSWORD_COMPROMISED',
            message: 'This password appears in a known data breach. Choose a different one.',
          });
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
        handler: (p) => void p.catch((err) => console.error('[auth] background task failed:', err)),
      },
    },
    rateLimit: {
      enabled: env.AUTH_RATE_LIMIT !== 'off',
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
      emailOTP({
        otpLength: 6,
        expiresIn: 600,
        allowedAttempts: 5,
        overrideDefaultEmailVerification: true,
        async sendVerificationOTP({ email, otp, type }, ctx) {
          if (type === 'sign-in' || type === 'change-email') return;
          if (email.toLowerCase().endsWith(`@${PHONE_EMAIL_DOMAIN}`)) return;
          // Over the cap: answer like a success but send nothing.
          if (!(await limiter.allow('email', email, type))) return;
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
          if (!(await limiter.allow('sms', to, 'phone-sign-in'))) return;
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
  api: { getSession(ctx: { headers: Headers }): Promise<{ user: { id: string; name: string; email: string } } | null> };
}
