import { describe, expect, it } from 'vitest';
import { buildTripLink, parseTripParams } from '../src/index';

describe('trip links', () => {
  it('builds a link and parses it back', () => {
    const link = buildTripLink('http://10.0.2.2:3000/', { code: 'SE1', service: '2026-12-21', from: 'HNO', to: 'DNA' });
    expect(link).toBe('http://10.0.2.2:3000/t/SE1?date=2026-12-21&from=HNO&to=DNA');
    const url = new URL(link);
    const parsed = parseTripParams(url.pathname.split('/').at(-1)!, Object.fromEntries(url.searchParams));
    expect(parsed).toEqual({ code: 'SE1', service: '2026-12-21', from: 'HNO', to: 'DNA' });
  });

  it('omits from/to when absent', () => {
    expect(buildTripLink('https://x.vn', { code: 'SE3', service: '2026-01-02' })).toBe('https://x.vn/t/SE3?date=2026-01-02');
  });

  it('takes the codes with Đ, whichever of the two look-alikes the link has', () => {
    const link = buildTripLink('https://x.vn', { code: 'HĐ1', service: '2026-12-21' });
    const code = decodeURIComponent(new URL(link).pathname.split('/').at(-1)!);
    expect(parseTripParams(code, { date: '2026-12-21' })).toEqual({ code: 'HĐ1', service: '2026-12-21' });
    expect(parseTripParams('h\u00d01', { date: '2026-12-21' })?.code).toBe('H\u01101');
  });

  it('rejects bad dates and codes, drops bad stations', () => {
    expect(parseTripParams('SE1', { date: '2026-02-30' })).toBeNull();
    expect(parseTripParams('SE1', {})).toBeNull();
    expect(parseTripParams('<script>', { date: '2026-12-21' })).toBeNull();
    expect(parseTripParams('se1', { date: '2026-12-21', from: '"><x', to: 'sgo' })).toEqual({ code: 'SE1', service: '2026-12-21', to: 'SGO' });
  });
});
