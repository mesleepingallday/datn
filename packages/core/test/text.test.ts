import { describe, expect, it } from 'vitest';
import { normalizeVi } from '../src/index';

describe('normalizeVi', () => {
  it('lowercases and strips diacritics', () => {
    expect(normalizeVi('Hà Nội')).toBe('ha noi');
  });

  it('maps đ to d', () => {
    expect(normalizeVi('Đà Nẵng')).toBe('da nang');
  });

  it('trims surrounding whitespace', () => {
    expect(normalizeVi('  Huế ')).toBe('hue');
  });
});
