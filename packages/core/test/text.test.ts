import { describe, expect, it } from 'vitest';
import { normalizeTrainCode, normalizeVi } from '../src/index';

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

describe('normalizeTrainCode', () => {
  it('drops spaces and dashes and upper-cases', () => {
    expect(normalizeTrainCode(' se 1 ')).toBe('SE1');
    expect(normalizeTrainCode('se-1')).toBe('SE1');
  });

  it('writes both Icelandic eths as the Vietnamese Đ', () => {
    expect(normalizeTrainCode('H\u00d01')).toBe('H\u01101');
    expect(normalizeTrainCode('h\u00f0 1')).toBe('H\u01101');
    expect(normalizeTrainCode('h\u0111-1')).toBe('H\u01101');
  });

  it('keeps HD1 a train of its own', () => {
    expect(normalizeTrainCode('HD1')).toBe('HD1');
  });
});
