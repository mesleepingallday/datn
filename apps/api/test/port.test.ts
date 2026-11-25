import { describe, expect, it } from 'vitest';
import { parsePort } from '../src/port';

describe('parsePort', () => {
  it('defaults to 3000 when unset or blank', () => {
    expect(parsePort(undefined)).toBe(3000);
    expect(parsePort('')).toBe(3000);
  });

  it('accepts a valid port', () => {
    expect(parsePort('8080')).toBe(8080);
  });

  it('throws a clear error on an invalid port', () => {
    for (const bad of ['abc', '0', '65536', '30.5', '-1']) {
      expect(() => parsePort(bad), bad).toThrow(`Invalid PORT "${bad}"`);
    }
  });
});
