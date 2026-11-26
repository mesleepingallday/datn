import { describe, expect, it } from 'vitest';
import { isValidApiUrl, resolveApiUrl } from '../src/lib/config';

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
