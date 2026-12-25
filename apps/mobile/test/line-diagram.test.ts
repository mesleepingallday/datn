import type { NetworkStation } from '@vr/core';
import { describe, expect, it } from 'vitest';
import { diagramRows, formatKm } from '../src/lib/line-diagram';

const st = (code: string, km: number): NetworkStation => ({
  code,
  km,
  nameVi: code,
  nameEn: code,
  province: '',
  lat: 0,
  lng: 0,
  facilities: [],
  aliases: [],
});

describe('line diagram', () => {
  it('orders by km and flags majors and ends', () => {
    const rows = diagramRows([st('DNA', 791), st('HNO', 0), st('PLY', 56), st('SGO', 1726), st('HUE', 688)], 'BN');
    expect(rows.map((r) => r.code)).toEqual(['HNO', 'PLY', 'HUE', 'DNA', 'SGO']);
    expect(rows.filter((r) => r.major).map((r) => r.code)).toEqual(['HNO', 'HUE', 'DNA', 'SGO']);
    expect(rows[0]!.first && rows[4]!.last).toBe(true);
    expect(rows[1]!.first || rows[1]!.last).toBe(false);
  });
  it('flags only the two ends on another line', () => {
    const rows = diagramRows([st('QNH', 0), st('DTR', 10), st('NTR', 229), st('SGO', 640)], 'QN');
    expect(rows.filter((r) => r.major).map((r) => r.code)).toEqual(['QNH', 'SGO']);
  });
  it('keeps ties in input order', () => {
    expect(diagramRows([st('B', 5), st('A', 5)], 'BN').map((r) => r.code)).toEqual(['B', 'A']);
  });
  it('formats km per language', () => {
    expect(formatKm(1726, 'vi')).toBe('1.726');
    expect(formatKm(1726, 'en')).toBe('1,726');
    expect(formatKm(56, 'en')).toBe('56');
  });
});
