import { describe, expect, it } from 'vitest';
import { createI18n, localName } from '../src/lib/i18n';
import { en } from '../src/lib/i18n/en';
import { vi } from '../src/lib/i18n/vi';

function leaves(o: object, prefix = ''): [string, unknown][] {
  return Object.entries(o).flatMap(([k, v]) =>
    typeof v === 'object' && v !== null ? leaves(v, `${prefix}${k}.`) : [[`${prefix}${k}`, v] as [string, unknown]],
  );
}

describe('i18n', () => {
  it('en has every vi key and no value is empty', () => {
    const enMap = new Map(leaves(en));
    for (const [key, value] of leaves(vi)) {
      expect(enMap.has(key), key).toBe(true);
      expect(typeof value === 'string' && value.length > 0, `vi ${key}`).toBe(true);
      const e = enMap.get(key);
      expect(typeof e === 'string' && e.length > 0, `en ${key}`).toBe(true);
    }
    expect(enMap.size).toBe(leaves(vi).length);
  });
  it('day badge interpolates', () => {
    expect(createI18n('en').t('results.dayBadge', { count: 1 })).toContain('+1');
    expect(createI18n('vi').t('results.dayBadge', { count: 2 })).toContain('+2');
  });
  it('duration in both languages', () => {
    expect(createI18n('vi').t('results.duration', { hours: 31, minutes: 5 })).toBe('31 giờ 5 phút');
    expect(createI18n('en').t('results.duration', { hours: 31, minutes: 5 })).toBe('31h 5m');
  });
  it('localName', () => {
    expect(localName({ nameVi: 'Hà Nội', nameEn: 'Ha Noi' }, 'en')).toBe('Ha Noi');
    expect(localName({ nameVi: 'Hà Nội', nameEn: 'Ha Noi' }, 'vi')).toBe('Hà Nội');
  });
});
