import type { NetworkStation } from '@vr/core';
import { describe, expect, it } from 'vitest';
import { boundsFor } from '../src/lib/map-geometry';
import { lineGeoJson, rasterStyle, stationsGeoJson } from '../src/lib/maplibre-style';

const st = (code: string, lat: number, lng: number): NetworkStation => ({
  code,
  nameVi: `Ga ${code}`,
  nameEn: `${code} Station`,
  province: '',
  lat,
  lng,
  facilities: [],
  aliases: [],
  km: 0,
});

describe('rasterStyle', () => {
  it('builds a v8 raster style from the tile source', () => {
    const s = rasterStyle({ url: 'https://t.example/{z}/{x}/{y}.png', attribution: 'A' });
    expect(s.version).toBe(8);
    expect(s.sources.osm).toEqual({
      type: 'raster',
      tiles: ['https://t.example/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: 'A',
    });
    expect(s.layers).toEqual([{ id: 'osm', type: 'raster', source: 'osm' }]);
  });
  it('expands {s} into a, b, c subdomains', () => {
    const s = rasterStyle({ url: 'https://{s}.t.example/{z}/{x}/{y}.png', attribution: 'A' });
    expect(s.sources.osm.tiles).toEqual([
      'https://a.t.example/{z}/{x}/{y}.png',
      'https://b.t.example/{z}/{x}/{y}.png',
      'https://c.t.example/{z}/{x}/{y}.png',
    ]);
  });
});

describe('boundsFor', () => {
  it('is center plus/minus half the deltas, as [lng, lat]', () => {
    expect(boundsFor({ latitude: 16, longitude: 108, latitudeDelta: 2, longitudeDelta: 4 })).toEqual({
      ne: [110, 17],
      sw: [106, 15],
    });
  });
});

describe('geojson', () => {
  const line = [st('HNO', 21, 105.8), st('DNA', 16, 108.2), st('SGO', 10.8, 106.7)];
  it('marks only the selected station and uses the language', () => {
    const fc = stationsGeoJson(line, 'en', 'DNA');
    expect(fc.features.map((f) => f.properties)).toEqual([
      { code: 'HNO', title: 'HNO Station', selected: false },
      { code: 'DNA', title: 'DNA Station', selected: true },
      { code: 'SGO', title: 'SGO Station', selected: false },
    ]);
    expect(fc.features[0].geometry).toEqual({ type: 'Point', coordinates: [105.8, 21] });
    expect(stationsGeoJson(line, 'vi', null).features[0].properties.title).toBe('Ga HNO');
  });
  it('draws the line in input order', () => {
    expect(lineGeoJson(line).geometry.coordinates).toEqual([
      [105.8, 21],
      [108.2, 16],
      [106.7, 10.8],
    ]);
  });
});
