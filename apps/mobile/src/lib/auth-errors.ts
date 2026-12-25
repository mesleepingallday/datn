/**
 * Maps what the auth server (Better Auth, or our own envelope) answered to an i18n key. Pure: no
 * react-native. Better Auth errors reach the client as `{ status, statusText, code?, message? }`;
 * our own routes answer `{ error: { code, message } }`, which better-fetch spreads one level down.
 */

export type AuthErrorContext = 'sign-in' | 'sign-up' | 'send-code' | 'verify-code' | 'reset' | 'delete' | 'other';

export type AuthErrorInfo = {
  key: string;
  /** i18n interpolation values (empty when the text has none). */
  params: Record<string, string | number>;
  /** The email needs a code before sign-in: the app sends a fresh one and goes to the code screen. */
  unverified?: boolean;
  /** The code (or reset) is no longer usable: the person must ask for a new one. */
  expired?: boolean;
  /** The server has no accounts configured. */
  notConfigured?: boolean;
  /** No answer from the server (offline, wrong address, timeout). */
  network?: boolean;
};

type Raw = { status?: unknown; code?: unknown; retryAfter?: unknown; error?: { code?: unknown } };

/** The server's error code, wherever the client put it. */
export function authErrorCode(err: unknown): string | null {
  if (typeof err !== 'object' || err === null) return null;
  const e = err as Raw;
  if (typeof e.code === 'string') return e.code;
  if (typeof e.error === 'object' && e.error !== null && typeof e.error.code === 'string') return e.error.code;
  return null;
}

function statusOf(err: unknown): number | null {
  if (typeof err !== 'object' || err === null) return null;
  const s = (err as Raw).status;
  return typeof s === 'number' ? s : null;
}

/** Whether the request never got an answer (the client turns a failed fetch into status 0 or an Error). */
export function isNetworkError(err: unknown): boolean {
  if (err instanceof Error) return true;
  const status = statusOf(err);
  return status === null || status === 0;
}

const DEFAULT_WAIT_SECONDS = 60;

/** The i18n key (under `auth.errors`) and parameters for a failed auth request. */
export function authErrorInfo(err: unknown, context: AuthErrorContext = 'other'): AuthErrorInfo {
  const info = classify(err, context);
  return { ...info, params: info.params ?? {} };
}

function classify(err: unknown, context: AuthErrorContext): Omit<AuthErrorInfo, 'params'> & { params?: Record<string, string | number> } {
  if (isNetworkError(err)) return { key: 'auth.errors.network', network: true };
  const code = authErrorCode(err);
  const status = statusOf(err);

  switch (code) {
    case 'NETWORK_ERROR':
      return { key: 'auth.errors.network', network: true };
    case 'AUTH_NOT_CONFIGURED':
      return { key: 'auth.errors.notConfigured', notConfigured: true };
    case 'INVALID_EMAIL_OR_PASSWORD':
      return { key: 'auth.errors.badLogin' };
    case 'BANNED_USER':
      return { key: 'auth.errors.banned' };
    case 'EMAIL_NOT_VERIFIED':
      return { key: 'auth.errors.unverified', unverified: true };
    case 'PASSWORD_COMPROMISED':
      return { key: 'auth.errors.breached' };
    case 'PASSWORD_TOO_SHORT':
    case 'PASSWORD_TOO_LONG':
      return { key: 'auth.errors.shortPassword' };
    case 'INVALID_EMAIL':
      return { key: 'auth.errors.badEmail' };
    case 'INVALID_PHONE_NUMBER':
      return { key: 'auth.errors.badPhone' };
    case 'SMS_UNAVAILABLE':
      return { key: 'auth.errors.smsUnavailable' };
    case 'EMAIL_UNAVAILABLE':
      return { key: 'auth.errors.emailUnavailable' };
    case 'INVALID_OTP':
    case 'OTP_NOT_FOUND':
      return { key: 'auth.errors.wrongCode' };
    case 'OTP_EXPIRED':
      return { key: context === 'reset' ? 'auth.errors.resetExpired' : 'auth.errors.codeExpired', expired: true };
    case 'TOO_MANY_ATTEMPTS':
    case 'TOO_MANY_FAILED_CODES':
      return { key: 'auth.errors.tooManyTries' };
    case 'INVALID_ORIGIN':
    case 'MISSING_OR_NULL_ORIGIN':
      return { key: 'auth.errors.originBlocked' };
    case 'SESSION_NOT_FRESH':
    case 'SESSION_EXPIRED':
      return { key: 'auth.errors.sessionNotFresh' };
    default:
      break;
  }

  if (status === 429) {
    if (context === 'send-code') {
      const raw = (err as Raw).retryAfter;
      const seconds = typeof raw === 'number' && raw > 0 ? Math.ceil(raw) : DEFAULT_WAIT_SECONDS;
      return { key: 'auth.errors.waitSeconds', params: { seconds } };
    }
    return { key: 'auth.errors.tooManyRequests' };
  }
  return { key: 'auth.errors.generic' };
}
