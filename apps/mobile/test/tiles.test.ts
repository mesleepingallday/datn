import { describe, expect, it } from 'vitest';
import { OSM_ATTRIBUTION, OSM_TILE_URL, resolveTiles } from '../src/lib/tiles';

describe('resolveTiles', () => {
  it('defaults to OpenStreetMap', () => {
    expect(resolveTiles(undefined, undefined)).toEqual({ url: OSM_TILE_URL, attribution: OSM_ATTRIBUTION });
    expect(resolveTiles('  ', '')).toEqual({ url: OSM_TILE_URL, attribution: OSM_ATTRIBUTION });
  });
  it('uses the overrides', () => {
    expect(resolveTiles(' https://tiles.example/{z}/{x}/{y}.png ', '© Example')).toEqual({
      url: 'https://tiles.example/{z}/{x}/{y}.png',
      attribution: '© Example',
    });
  });
  it('keeps the OpenStreetMap credit when only the URL is overridden', () => {
    expect(resolveTiles('https://osm-mirror.example/{z}/{x}/{y}.png', undefined).attribution).toBe(OSM_ATTRIBUTION);
  });
});
