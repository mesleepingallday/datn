import { describe, expect, it } from 'vitest';
import { isPhoneSignInEnabled, isValidApiUrl, planConnectionTest, resolveApiUrl } from '../src/lib/config';

describe('resolveApiUrl', () => {
  it('trims whitespace and trailing slashes', () => {
    expect(resolveApiUrl(' http://192.168.1.5:3000/ ', 'http://e')).toBe('http://192.168.1.5:3000');
  });
  it('skips an invalid override', () => {
    expect(resolveApiUrl('not a url', 'https://a.trycloudflare.com')).toBe('https://a.trycloudflare.com');
  });
  it('falls back to localhost', () => {
    expect(resolveApiUrl(null, undefined)).toBe('http://localhost:3000');
  });
});

describe('isValidApiUrl', () => {
  it('accepts only http(s)', () => {
    expect(isValidApiUrl('ftp://x')).toBe(false);
    expect(isValidApiUrl('https://x.y')).toBe(true);
    expect(isValidApiUrl('')).toBe(false);
  });
});

describe('planConnectionTest', () => {
  it('rejects an invalid draft without a URL to test', () => {
    expect(planConnectionTest('not a url', 'http://e')).toEqual({ valid: false });
  });
  it('saves and tests the typed URL', () => {
    expect(planConnectionTest(' http://10.0.0.5:3000/ ', 'http://e')).toEqual({
      valid: true,
      override: 'http://10.0.0.5:3000/',
      url: 'http://10.0.0.5:3000',
    });
  });
  it('an empty draft clears the override and tests the default', () => {
    expect(planConnectionTest('  ', 'http://e')).toEqual({ valid: true, override: null, url: 'http://e' });
    expect(planConnectionTest('', undefined)).toEqual({ valid: true, override: null, url: 'http://localhost:3000' });
  });
});

describe('isPhoneSignInEnabled', () => {
  it('is off unless the env flag is exactly "on"', () => {
    expect(isPhoneSignInEnabled(undefined)).toBe(false);
    expect(isPhoneSignInEnabled('')).toBe(false);
    expect(isPhoneSignInEnabled('off')).toBe(false);
    expect(isPhoneSignInEnabled('true')).toBe(false);
    expect(isPhoneSignInEnabled('on')).toBe(true);
    expect(isPhoneSignInEnabled(' ON ')).toBe(true);
  });
});
