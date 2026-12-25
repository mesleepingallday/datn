import { describe, expect, it } from 'vitest';
import { createI18n, localName } from '../src/lib/i18n';
import { en } from '../src/lib/i18n/en';
import { vi } from '../src/lib/i18n/vi';

// Plural forms (key_one, key_other, ...) count as the same key.
const PLURAL = /_(zero|one|two|few|many|other)$/;

function leaves(o: object, prefix = ''): [string, unknown][] {
  return Object.entries(o).flatMap(([k, v]) =>
    typeof v === 'object' && v !== null
      ? leaves(v, `${prefix}${k}.`)
      : [[`${prefix}${k.replace(PLURAL, '')}`, v] as [string, unknown]],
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
    expect(enMap.size).toBe(new Set(leaves(vi).map(([k]) => k)).size);
  });
  it('day badge interpolates', () => {
    expect(createI18n('en').t('results.dayBadge', { count: 1 })).toContain('+1');
    expect(createI18n('vi').t('results.dayBadge', { count: 2 })).toContain('+2');
  });
  it('english day badge and stop count are pluralised', () => {
    const en = createI18n('en');
    expect(en.t('results.dayBadge', { count: 1 })).toBe('+1 day');
    expect(en.t('results.dayBadge', { count: 2 })).toBe('+2 days');
    expect(en.t('results.stops', { count: 1 })).toBe('1 stop in between');
    expect(en.t('results.stops', { count: 3 })).toBe('3 stops in between');
    expect(createI18n('vi').t('results.stops', { count: 1 })).toBe('1 ga dừng giữa');
  });
  it('duration in both languages', () => {
    expect(createI18n('vi').t('results.duration', { hours: 31, minutes: 5 })).toBe('31 giờ 5 phút');
    expect(createI18n('en').t('results.duration', { hours: 31, minutes: 5 })).toBe('31h 5m');
  });
  // Lookup only: a text may name booking to hand over to the official site, or to say the app doesn't do it.
  it('no text promises booking or payment in the app', () => {
    const booking = /đặt vé|mua vé|bán vé|thanh toán|\bbook|\bbuy|\btickets\b|payment/i;
    const allowed = /dsvn\.vn|trang chính thức|official site|liên kết đặt vé|booking link|không (bán|thu thập)|\b(sells|collects) no\b/i;
    const promises = [...leaves(vi), ...leaves(en)].filter(([, text]) => booking.test(String(text)) && !allowed.test(String(text)));
    expect(promises).toEqual([]);
  });
  it('localName', () => {
    expect(localName({ nameVi: 'Hà Nội', nameEn: 'Ha Noi' }, 'en')).toBe('Ha Noi');
    expect(localName({ nameVi: 'Hà Nội', nameEn: 'Ha Noi' }, 'vi')).toBe('Hà Nội');
  });
});
