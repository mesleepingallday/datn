// Checks the generated file of data/curated, not the code.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = <T>(name: string): T =>
  JSON.parse(readFileSync(new URL(`../../../data/curated/${name}`, import.meta.url), 'utf8')) as T;
const { stations, license } = read<{ license: string; stations: { nameVi: string; km: number }[] }>(
  'main-line-places.json',
);
const { lines } = read<{ lines: { id: string; stations: { code: string; km: number }[] }[] }>('lines.json');
const names = new Map(read<{ code: string; nameVi: string }[]>('stations.json').map((s) => [s.code, s.nameVi]));
const known = lines.find((l) => l.id === 'BN')!.stations.map((s) => ({ nameVi: names.get(s.code)!, km: s.km }));

const kmOf = (name: string): number => {
  const found = stations.filter((s) => s.nameVi === name);
  expect(found, name).toHaveLength(1);
  return found[0]!.km;
};

describe('main-line-places.json', () => {
  it('is under the licence of OpenStreetMap', () => {
    expect(license).toBe('ODbL-1.0');
  });

  it('is ordered by km, on the main line, with km to 1 decimal', () => {
    for (let i = 1; i < stations.length; i++) expect(stations[i]!.km).toBeGreaterThanOrEqual(stations[i - 1]!.km);
    for (const s of stations) {
      expect(s.km).toBeGreaterThanOrEqual(0);
      expect(s.km).toBeLessThanOrEqual(1726);
      expect(Number(s.km.toFixed(1)), s.nameVi).toBe(s.km);
      expect(s.nameVi).not.toMatch(/^ga /i);
    }
  });

  it('has no place twice', () => {
    expect(new Set(stations.map((s) => `${s.nameVi}@${s.km}`)).size).toBe(stations.length);
  });

  it('holds the 42 stations where passenger trains stop', () => {
    expect(known).toHaveLength(42);
    for (const k of known) expect(stations).toContainEqual(k);
  });

  // Stations without passenger stops, in line order between two stations with them.
  it.each([
    ['Yên Trung', ['Hòa Duyệt', 'Thanh Luyện'], 'Hương Phố'],
    ['Huế', ['Thừa Lưu', 'Hải Vân'], 'Đà Nẵng'],
    ['Kim Liên', ['Thanh Khê'], 'Đà Nẵng'],
    ['Diêu Trì', ['Tân Vinh', 'Vân Canh'], 'La Hai'],
    ['Nha Trang', ['Ngã Ba'], 'Tháp Chàm'],
    ['Long Khánh', ['Hố Nai'], 'Biên Hòa'],
  ])('places the stations after %s: %j', (from, between, to) => {
    const km = [from, ...between, to].map(kmOf);
    expect(km).toEqual([...km].sort((a, b) => a - b));
  });

  // Km posts that newspapers gave for incidents between two stations.
  it.each([
    [358.498, 'Hòa Duyệt', 'Thanh Luyện'],
    [748.5, 'Thừa Lưu', 'Lăng Cô'],
    [751.62, 'Thừa Lưu', 'Lăng Cô'],
    [1112.24, 'Tân Vinh', 'Vân Canh'],
  ])('has km %d between %s and %s', (km, a, b) => {
    expect(kmOf(a)).toBeLessThan(km);
    expect(kmOf(b)).toBeGreaterThan(km);
  });
});
