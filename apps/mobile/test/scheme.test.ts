import { describe, expect, it } from 'vitest';
import { parseThemePref, resolveScheme } from '../src/design/scheme';

describe('resolveScheme', () => {
  it('an explicit pick wins over the system', () => {
    expect(resolveScheme('light', 'dark')).toBe('light');
    expect(resolveScheme('dark', 'light')).toBe('dark');
    expect(resolveScheme('dark', null)).toBe('dark');
  });
  it('system follows the OS', () => {
    expect(resolveScheme('system', 'dark')).toBe('dark');
    expect(resolveScheme('system', 'light')).toBe('light');
  });
  it('system is light when the OS reports nothing', () => {
    expect(resolveScheme('system', null)).toBe('light');
    expect(resolveScheme('system', undefined)).toBe('light');
  });
});

describe('parseThemePref', () => {
  it('keeps the known values', () => {
    expect(parseThemePref('light')).toBe('light');
    expect(parseThemePref('dark')).toBe('dark');
    expect(parseThemePref('system')).toBe('system');
  });
  it('anything else means system', () => {
    expect(parseThemePref(null)).toBe('system');
    expect(parseThemePref(undefined)).toBe('system');
    expect(parseThemePref('')).toBe('system');
    expect(parseThemePref('Dark')).toBe('system');
  });
});
