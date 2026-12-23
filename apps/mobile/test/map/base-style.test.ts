import type { StyleSpecification, SymbolLayerSpecification } from '@maplibre/maplibre-gl-style-spec';
import { createExpression, validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it } from 'vitest';
import { baseCredits, baseStyle, isOnDark, parseBaseMap, type BaseMap } from '../../src/lib/map/base-style';

const symbols = (s: StyleSpecification) => s.layers.filter((l): l is SymbolLayerSpecification => l.type === 'symbol');
const own = (l: SymbolLayerSpecification) => l.source === 'sovereignty';
const VARIANTS = (['satellite', 'street'] as BaseMap[]).flatMap((base) =>
  (['light', 'dark'] as const).flatMap((scheme) => (['vi', 'en'] as const).map((lang) => ({ base, scheme, lang }))),
);

function text(layer: SymbolLayerSpecification, properties: Record<string, unknown>): unknown {
  const e = createExpression(layer.layout!['text-field'] as never, 'layers[0].layout.text-field' as never);
  if (e.result === 'error') throw new Error(JSON.stringify(e.value));
  return String(e.value.evaluate({ zoom: 6 } as never, { type: 1, properties } as never));
}

describe('baseStyle', () => {
  it.each(VARIANTS)('$base $scheme $lang: valid, sovereign, only fonts that exist', (p) => {
    const s = baseStyle(p);
    expect(validateStyleMin(s)).toEqual([]);
    expect(s.glyphs).toBe('https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf');
    expect(symbols(s).some(own)).toBe(true);
    for (const l of symbols(s)) {
      if (!l.layout?.['text-field']) continue;
      expect(['Noto Sans Regular', 'Noto Sans Bold', 'Noto Sans Italic'], l.id).toContain((l.layout['text-font'] as string[])[0]);
      if (!own(l)) expect(JSON.stringify(l.filter), l.id).toContain('within');
    }
    expect(s.layers.some((l) => l.id.startsWith('app-'))).toBe(false);
  });
  it.each(VARIANTS)('$base $scheme $lang: names in the language, Biển Đông for the sea', (p) => {
    const layers = symbols(baseStyle(p)).filter((l) => !own(l));
    const names = { name: '北京', 'name:latin': 'Beijing latin', 'name:vi': 'Bắc Kinh', 'name:en': 'Beijing' };
    const place = layers.filter((l) => l['source-layer'] === 'place');
    expect(place.length).toBeGreaterThan(3);
    for (const l of place) {
      expect(text(l, names)).toBe(p.lang === 'vi' ? 'Bắc Kinh' : 'Beijing');
      expect(text(l, { name: 'Huế', 'name:latin': 'Huế' })).toBe('Huế');
      expect(text(l, { name: '北京' })).toBe('北京');
    }
    const sea = layers.filter((l) => l['source-layer'] === 'water_name');
    expect(sea.some((l) => l.layout?.['symbol-placement'] !== 'line')).toBe(true);
    for (const l of sea) {
      expect(text(l, { name: '南海/Biển Đông/South China Sea', 'name:vi': 'Biển Đông', 'name:en': 'South China Sea' })).toBe('Biển Đông');
      expect(text(l, { name: 'West Philippine Sea', 'name:en': 'West Philippine Sea' })).toBe('Biển Đông');
      expect(text(l, { name: 'Vịnh Bắc Bộ', 'name:latin': 'Vịnh Bắc Bộ' })).toBe('Vịnh Bắc Bộ');
    }
  });
  it('follows the scheme on street only', () => {
    const at = (base: BaseMap, scheme: 'light' | 'dark') => JSON.stringify(baseStyle({ base, scheme, lang: 'vi' }));
    expect(at('street', 'light')).not.toBe(at('street', 'dark'));
    expect(at('satellite', 'light')).toBe(at('satellite', 'dark'));
    expect(isOnDark('satellite', 'light')).toBe(true);
    expect(isOnDark('street', 'light')).toBe(false);
    expect(isOnDark('street', 'dark')).toBe(true);
  });
  it('dark street asks for no image the sprite does not have', () => {
    const s = JSON.stringify(baseStyle({ base: 'street', scheme: 'dark', lang: 'vi' }));
    expect(s).not.toContain('circle-11');
    expect(s).not.toContain('wood-pattern');
  });
  it('satellite without a key is EOX, stretched past its last sharp level', () => {
    for (const arcgisKey of [undefined, '', '  ']) {
      const s = baseStyle({ base: 'satellite', scheme: 'light', lang: 'vi', arcgisKey });
      expect(s.sources.satellite).toMatchObject({
        type: 'raster',
        tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg'],
        tileSize: 256,
        maxzoom: 14,
      });
      expect(JSON.stringify(s)).not.toContain('arcgis');
    }
  });
  it('satellite with a key is Esri World Imagery', () => {
    const s = baseStyle({ base: 'satellite', scheme: 'light', lang: 'vi', arcgisKey: ' k/1 ' });
    expect(s.sources.satellite).toMatchObject({
      tiles: ['https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=k%2F1'],
    });
    expect(JSON.stringify(s)).not.toContain('eox');
  });
  it('satellite labels are white with a halo, without icons, shields or points of interest', () => {
    const labels = symbols(baseStyle({ base: 'satellite', scheme: 'light', lang: 'vi' })).filter((l) => !own(l));
    for (const l of labels) {
      expect(['place', 'water_name', 'waterway', 'transportation_name']).toContain(l['source-layer']);
      expect(l.layout?.['icon-image']).toBeUndefined();
      expect(l.id).not.toContain('shield');
      expect(l.paint!['text-halo-width'], l.id).toBeGreaterThan(1);
    }
  });
});

describe('baseCredits', () => {
  const labels = (base: BaseMap, key?: string) => baseCredits(base, key).map((c) => c.label);
  it('credits the base, its labels and the track, each with a link', () => {
    expect(labels('street')).toEqual(['OpenFreeMap', '© OpenMapTiles', '© OpenStreetMap (ODbL)']);
    expect(labels('satellite')[0]).toBe('Sentinel-2 cloudless 2024 © EOX (Copernicus Sentinel data 2024)');
    expect(labels('satellite', 'k')[0]).toBe('Esri, Vantor, Earthstar Geographics, and the GIS User Community');
    for (const base of ['satellite', 'street'] as const) {
      expect(labels(base).slice(-3)).toEqual(labels('street'));
      for (const c of [...baseCredits(base), ...baseCredits(base, 'k')]) expect(c.url).toMatch(/^https:\/\//);
    }
  });
});

describe('parseBaseMap', () => {
  it('is satellite unless street was stored', () => {
    expect(parseBaseMap('street')).toBe('street');
    for (const v of ['satellite', 'x', '', null]) expect(parseBaseMap(v)).toBe('satellite');
  });
});
