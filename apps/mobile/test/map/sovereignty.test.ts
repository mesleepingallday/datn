import type { FilterSpecification, StyleSpecification, SymbolLayerSpecification } from '@maplibre/maplibre-gl-style-spec';
import { featureFilter, validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it } from 'vitest';
import { applySovereignty, ARCHIPELAGOS, EAST_SEA, SOVEREIGNTY_LABELS } from '../../src/lib/map/sovereignty';
import dark from '../../src/lib/map/styles/dark.json';
import liberty from '../../src/lib/map/styles/liberty.json';

const STYLES: [string, StyleSpecification][] = [
  ['liberty', liberty as unknown as StyleSpecification],
  ['dark', dark as unknown as StyleSpecification],
];

/** Runs a layer filter on one feature at a place, the way the renderer does (z14 tile). */
function shown(filter: FilterSpecification, at: [number, number], props: Record<string, unknown>, line = false): boolean {
  const z = 14;
  const n = 2 ** z;
  const wx = ((at[0] + 180) / 360) * n;
  const wy = ((1 - Math.asinh(Math.tan((at[1] * Math.PI) / 180)) / Math.PI) / 2) * n;
  const canonical = { z, x: Math.floor(wx), y: Math.floor(wy) };
  const p = { x: Math.round((wx % 1) * 8192), y: Math.round((wy % 1) * 8192) };
  const geometry = line ? [[p, { x: p.x + 1, y: p.y + 1 }]] : [[p]];
  const feature = { type: line ? 2 : 1, properties: props, geometry };
  return featureFilter(filter, 'layers[0].filter' as never).filter({ zoom: z } as never, feature as never, canonical as never);
}

const inside: Record<string, [number, number]> = {
  'Phú Lâm': [112.336, 16.834],
  'Hoàng Sa': [111.607, 16.534],
  'Tri Tôn': [111.201, 15.784],
  'Linh Côn': [112.73, 16.667],
  'Trường Sa Lớn': [111.92, 8.645],
  'Song Tử Tây': [114.331, 11.429],
  'Ba Bình': [114.366, 10.377],
  'Vành Khăn': [115.53, 9.9],
  'An Bang': [112.92, 7.893],
  'Đá Subi': [114.08, 10.92],
};
const outside: Record<string, [number, number]> = {
  'Đà Nẵng': [108.21, 16.07],
  'Lý Sơn': [109.12, 15.38],
  'Phú Quý': [108.94, 10.52],
  'Tam Á (Hải Nam)': [109.51, 18.25],
  'Balabac (Palawan)': [117.06, 7.99],
  'Quezon (Palawan)': [118.0, 9.24],
  'Rizal (Palawan)': [117.64, 9.03],
  'Kudat (Borneo)': [116.85, 6.88],
  'Kota Kinabalu (Borneo)': [116.07, 5.98],
  Miri: [113.99, 4.39],
};
const places = Object.values(ARCHIPELAGOS);
const symbols = (s: StyleSpecification) => s.layers.filter((l): l is SymbolLayerSpecification => l.type === 'symbol');

describe.each(STYLES)('applySovereignty on %s', (_, style) => {
  const out = applySovereignty(style);
  const base = symbols(out).filter((l) => l.source !== 'sovereignty');

  it('is a valid style and leaves the input alone', () => {
    const before = JSON.stringify(style);
    expect(validateStyleMin(out).map((e) => e.message)).toEqual(validateStyleMin(style).map((e) => e.message));
    expect(JSON.stringify(style)).toBe(before);
  });
  it('keeps every symbol layer, each with the area filter', () => {
    expect(base.map((l) => l.id)).toEqual(symbols(style).map((l) => l.id));
    for (const l of base) {
      for (const area of places) expect(JSON.stringify(l.filter), l.id).toContain(JSON.stringify(['!', ['within', area]]));
      expect((l.filter as unknown[])[0], l.id).toBe('all');
    }
  });
  it('hides a place label inside the areas and keeps it outside', () => {
    const cities = base.filter((l) => l['source-layer'] === 'place');
    const any = (at: [number, number]) =>
      cities.some((l) => shown(l.filter!, at, { class: 'city', name: 'X', rank: 5 }));
    for (const [name, at] of Object.entries(inside)) expect(any(at), name).toBe(false);
    for (const [name, at] of Object.entries(outside)) expect(any(at), name).toBe(true);
  });
  it('draws no maritime, disputed or claimed boundary, nor one inside the areas', () => {
    const lines = out.layers.filter((l) => 'source-layer' in l && l['source-layer'] === 'boundary');
    expect(lines.length).toBeGreaterThan(0);
    const land = { admin_level: 2, maritime: 0, disputed: 0 };
    const any = (at: [number, number], props: Record<string, unknown>) =>
      lines.some((l) => shown((l as { filter: FilterSpecification }).filter, at, props, true));
    expect(any([106, 17], land)).toBe(true);
    expect(any([106, 17], { ...land, maritime: 1 })).toBe(false);
    expect(any([106, 17], { ...land, disputed: 1 })).toBe(false);
    expect(any([106, 17], { ...land, claimed_by: 'CN' })).toBe(false);
    for (const level of [2, 3, 4, 6]) expect(any([114.366, 10.377], { ...land, admin_level: level })).toBe(false);
    // Below zoom 6 a tile merges the islands' rings with borders on land, which no filter can tell apart.
    for (const l of lines) if (shown((l as { filter: FilterSpecification }).filter, [106, 17], { ...land, admin_level: 4 }, true)) expect(l.minzoom, l.id).toBeGreaterThanOrEqual(6);
  });
  it('names the sea Biển Đông and skips sea features without a Vietnamese or Latin name', () => {
    const water = base.filter((l) => l['source-layer'] === 'water_name');
    expect(water.length).toBeGreaterThan(0);
    for (const l of water) {
      if (l.layout!['symbol-placement'] !== 'line') {
        for (const strait of [[110.2, 15.2], [110.67, 15.67]] as [number, number][])
          expect(shown(l.filter!, strait, { name: 'S. Triton Straits', 'name:latin': 'S. Triton Straits' })).toBe(false);
      }
      expect(JSON.stringify(l.layout!['text-field'])).toContain(EAST_SEA);
      expect(shown(l.filter!, [111.09, 12.75], { name: '月轮海丘' }, l.layout!['symbol-placement'] === 'line')).toBe(false);
    }
  });
  it('adds the two labels on top of the base, from zoom 4 with no upper limit', () => {
    const own = out.layers.filter((l) => 'source' in l && l.source === 'sovereignty');
    expect(out.layers.slice(-own.length)).toEqual(own);
    const main = own.find((l) => l.id === 'sovereignty-main') as SymbolLayerSpecification;
    expect(main.minzoom).toBe(4);
    expect(main.maxzoom).toBeUndefined();
    expect(main.layout!['text-allow-overlap']).toBe(true);
    expect(SOVEREIGNTY_LABELS).toEqual(['Hoàng Sa (Việt Nam)', 'Trường Sa (Việt Nam)']);
    const data = JSON.stringify(out.sources.sovereignty);
    for (const label of SOVEREIGNTY_LABELS) expect(data).toContain(label);
  });
});
