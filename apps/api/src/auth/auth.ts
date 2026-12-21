import type { Db } from '@vr/db';
import * as schema from '@vr/db';
import { expo } from '@better-auth/expo';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { emailOTP } from 'better-auth/plugins';
import { isLocalDev, parseWebOrigins, type Env } from './env';
import { codeEmail, existingAccountEmail, langFrom } from './messages';
import type { Mailer } from './mailer';
import { hashPassword, verifyPassword } from './password';

/** SMS is not used by the email accounts of this sprint; the phone method will take it. */
export interface SmsSender {
  send(toE164: string, text: string): Promise<void>;
}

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

export function createAuth(db: Db, deps: AuthDeps) {
  const { mailer, env } = deps;
  const dev = isLocalDev(env);
  const secret = env.BETTER_AUTH_SECRET || (dev ? DEV_SECRET : '');
  if (!secret) throw new AuthConfigError('BETTER_AUTH_SECRET is not set: add it to apps/api/.env (openssl rand -base64 32)');

  const webOrigins = deps.webOrigins ?? parseWebOrigins(env);
  const port = env.PORT || '3000';

  const langOf = (ctx: { request?: Request | undefined; headers?: Headers | undefined } | null | undefined) =>
    langFrom(ctx?.request?.headers.get('x-lang') ?? ctx?.headers?.get('x-lang'));

  return betterAuth({
    appName: 'Tra cứu Đường sắt',
    baseURL: env.BETTER_AUTH_URL || `http://localhost:${port}`,
    basePath: '/api/auth',
    secret,
    database: drizzleAdapter(db, { provider: 'pg', schema }),
    trustedOrigins: ['vr://', ...webOrigins, ...(dev ? ['exp://**', 'exp+nguyen-hai://**'] : [])],
    // Not used by the app: block the sign-in-by-code and change-email flows.
    disabledPaths: ['/sign-in/email-otp', '/email-otp/request-email-change', '/email-otp/change-email'],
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
          await mailer.send({ to: email, ...codeEmail(langOf(ctx), type, otp) });
        },
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
