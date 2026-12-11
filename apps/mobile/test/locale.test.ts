import { describe, expect, it } from 'vitest';
import { detectLang } from '../src/lib/locale';

describe('detectLang', () => {
  it('any Vietnamese locale is vi', () => {
    expect(detectLang('vi_VN')).toBe('vi');
    expect(detectLang('vi-VN')).toBe('vi');
    expect(detectLang('vi')).toBe('vi');
    expect(detectLang('VI-vn')).toBe('vi');
    expect(detectLang('vi_VN.UTF-8')).toBe('vi');
  });
  it('every other locale is en', () => {
    expect(detectLang('en-US')).toBe('en');
    expect(detectLang('fr_FR')).toBe('en');
    expect(detectLang('vie')).toBe('en');
  });
  it('no locale is en', () => {
    expect(detectLang('')).toBe('en');
    expect(detectLang(undefined)).toBe('en');
    expect(detectLang(null)).toBe('en');
    expect(detectLang()).toBe('en');
  });
});
