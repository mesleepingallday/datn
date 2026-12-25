import { describe, expect, it } from 'vitest';
import { authErrorCode, authErrorInfo, isNetworkError } from '../src/lib/auth-errors';
import { createI18n } from '../src/lib/i18n';

describe('authErrorInfo', () => {
  it('reads the code from either shape', () => {
    expect(authErrorCode({ status: 400, code: 'INVALID_OTP' })).toBe('INVALID_OTP');
    expect(authErrorCode({ status: 503, error: { code: 'AUTH_NOT_CONFIGURED' } })).toBe('AUTH_NOT_CONFIGURED');
    expect(authErrorCode(null)).toBeNull();
  });
  it('knows an unanswered request', () => {
    expect(isNetworkError(new TypeError('Network request failed'))).toBe(true);
    expect(isNetworkError({ status: 0 })).toBe(true);
    expect(isNetworkError({ status: 500 })).toBe(false);
    expect(authErrorInfo(new Error('x')).key).toBe('auth.errors.network');
  });
  it('maps log-in errors to one generic message', () => {
    expect(authErrorInfo({ status: 401, code: 'INVALID_EMAIL_OR_PASSWORD' }, 'sign-in').key).toBe('auth.errors.badLogin');
    expect(authErrorInfo({ status: 401, code: 'USER_NOT_FOUND' }, 'sign-in').key).toBe('auth.errors.generic');
  });
  it('flags an unverified email', () => {
    const info = authErrorInfo({ status: 403, code: 'EMAIL_NOT_VERIFIED' }, 'sign-in');
    expect(info.unverified).toBe(true);
    expect(info.key).toBe('auth.errors.unverified');
  });
  it('maps sign-up, phone and code errors', () => {
    expect(authErrorInfo({ status: 400, code: 'PASSWORD_COMPROMISED' }).key).toBe('auth.errors.breached');
    expect(authErrorInfo({ status: 400, code: 'INVALID_EMAIL' }).key).toBe('auth.errors.badEmail');
    expect(authErrorInfo({ status: 400, code: 'INVALID_PHONE_NUMBER' }).key).toBe('auth.errors.badPhone');
    expect(authErrorInfo({ status: 503, code: 'SMS_UNAVAILABLE' }).key).toBe('auth.errors.smsUnavailable');
    expect(authErrorInfo({ status: 400, code: 'INVALID_OTP' }).key).toBe('auth.errors.wrongCode');
    expect(authErrorInfo({ status: 400, code: 'TOO_MANY_ATTEMPTS' }).key).toBe('auth.errors.tooManyTries');
    expect(authErrorInfo({ status: 429, code: 'TOO_MANY_FAILED_CODES' }).key).toBe('auth.errors.tooManyTries');
  });
  it('an expired code asks for a new one; reset has its own text', () => {
    const verify = authErrorInfo({ status: 400, code: 'OTP_EXPIRED' }, 'verify-code');
    expect(verify).toMatchObject({ key: 'auth.errors.codeExpired', expired: true });
    expect(authErrorInfo({ status: 400, code: 'OTP_EXPIRED' }, 'reset').key).toBe('auth.errors.resetExpired');
  });
  it('429 on a send waits, elsewhere it is generic', () => {
    expect(authErrorInfo({ status: 429 }, 'send-code')).toEqual({ key: 'auth.errors.waitSeconds', params: { seconds: 60 } });
    expect(authErrorInfo({ status: 429, retryAfter: 12.2 }, 'send-code').params).toEqual({ seconds: 13 });
    expect(authErrorInfo({ status: 429 }, 'sign-in').key).toBe('auth.errors.tooManyRequests');
  });
  it('accounts disabled on the server', () => {
    expect(authErrorInfo({ status: 503, error: { code: 'AUTH_NOT_CONFIGURED' } })).toMatchObject({ notConfigured: true });
  });
  it('a session too old to delete', () => {
    expect(authErrorInfo({ status: 403, code: 'SESSION_NOT_FRESH' }, 'delete').key).toBe('auth.errors.sessionNotFresh');
    expect(authErrorInfo({ status: 400, code: 'SESSION_EXPIRED' }, 'delete').key).toBe('auth.errors.sessionNotFresh');
  });
  it('a web origin the server does not allow', () => {
    expect(authErrorInfo({ status: 403, code: 'INVALID_ORIGIN' }).key).toBe('auth.errors.originBlocked');
    expect(authErrorInfo({ status: 403, code: 'MISSING_OR_NULL_ORIGIN' }).key).toBe('auth.errors.originBlocked');
  });
  it('a banned account says so, wherever it signs in', () => {
    for (const context of ['sign-in', 'verify-code', 'other'] as const) {
      expect(authErrorInfo({ status: 403, code: 'BANNED_USER' }, context).key).toBe('auth.errors.banned');
    }
    expect(createI18n('vi').t('auth.errors.banned')).toBe('Tài khoản này đã bị khóa nên không đăng nhập được.');
    expect(createI18n('en').t('auth.errors.banned')).toBe("This account is locked, so you can't sign in.");
  });
  it('unknown errors are generic', () => {
    expect(authErrorInfo({ status: 500 }).key).toBe('auth.errors.generic');
    expect(authErrorInfo({ status: 500, error: { code: 'INTERNAL', message: 'Internal error' } }, 'sign-in')).toEqual({ key: 'auth.errors.generic', params: {} });
  });
});

describe('synthetic network error', () => {
  it('maps NETWORK_ERROR (503) to the network message, not generic', () => {
    const info = authErrorInfo({ status: 503, code: 'NETWORK_ERROR' }, 'sign-up');
    expect(info.key).toBe('auth.errors.network');
    expect(info.network).toBe(true);
  });
});
