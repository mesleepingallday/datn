import type { IncidentSummaryDto, NetworkStation, RunSummaryDto } from '@vr/core';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it } from 'vitest';
import { palettes } from '../../src/design/tokens';
import { appLayers, layersBySource, withApp } from '../../src/lib/map/app-layers';
import { baseStyle } from '../../src/lib/map/base-style';
import { APP_SOURCES, incidentsGeoJson, stationsGeoJson, trackGeoJson, trainsGeoJson, type AppData } from '../../src/lib/map/geojson';
import { nearestHit } from '../../src/lib/map/hit';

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
const line = [st('HNO', 21, 105.8), st('DNA', 16, 108.2), st('SGO', 10.8, 106.7)];
const run = { trainCode: 'SE3', serviceDate: '2026-12-10', status: 'delayed', lat: 1, lng: 2 } as RunSummaryDto;
const incident = { id: 'i1', kind: 'flood', stage: 'reported', lat: 1, lng: 2 } as unknown as IncidentSummaryDto;

describe('geojson', () => {
  it('marks only the selected station and uses the language', () => {
    const fc = stationsGeoJson(line, 'en', 'DNA');
    expect(fc.features.map((f) => f.properties)).toEqual([
      { code: 'HNO', title: 'HNO Station', selected: false },
      { code: 'DNA', title: 'DNA Station', selected: true },
      { code: 'SGO', title: 'SGO Station', selected: false },
    ]);
    expect(fc.features[0]!.geometry).toEqual({ type: 'Point', coordinates: [105.8, 21] });
    expect(stationsGeoJson(line, 'vi', null).features[0]!.properties!.title).toBe('Ga HNO');
  });
});

describe('appLayers', () => {
  const variants = [
    [palettes.light, false],
    [palettes.light, true],
    [palettes.dark, true],
  ] as const;
  it('has the same ids and sources whatever the colours, all with the app- prefix', () => {
    const shape = variants.map(([c, d]) => appLayers(c, d).map((l) => [l.id, 'source' in l && l.source]));
    expect(shape[1]).toEqual(shape[0]);
    expect(shape[2]).toEqual(shape[0]);
    for (const [id, source] of shape[0]!) {
      expect(id).toMatch(/^app-/);
      expect(Object.values(APP_SOURCES)).toContain(source);
    }
  });
  it('keeps text out of the sources of the track, dots and pins, so missing fonts cannot hide them', () => {
    const groups = layersBySource(appLayers(palettes.light, false));
    for (const g of groups) if (g.layers.some((l) => l.type === 'symbol')) expect(g.layers.every((l) => l.type === 'symbol')).toBe(true);
  });
  it('groups by source without changing the drawing order', () => {
    const layers = appLayers(palettes.light, false);
    const groups = layersBySource(layers);
    expect(groups.flatMap((g) => g.layers.map(({ afterId: _, ...l }) => l))).toEqual(layers);
    expect(groups.map((g) => g.source)).toEqual(Object.values(APP_SOURCES));
  });
  it('has each layer name the one below it, so the order holds however the phone re-adds the sources', () => {
    const chained = layersBySource(appLayers(palettes.light, false)).flatMap((g) => g.layers);
    expect(chained[0]!.afterId).toBeUndefined();
    chained.slice(1).forEach((l, i) => expect(l.afterId, l.id).toBe(chained[i]!.id));
  });
  it('writes white names on dark imagery and ink names on the light street map', () => {
    const label = (onDark: boolean) => appLayers(palettes.light, onDark).find((l) => l.id === 'app-station-labels')!.paint as Record<string, unknown>;
    expect(label(true)['text-color']).toBe('#FFFFFF');
    expect(label(false)['text-color']).toBe(palettes.light.ink);
  });
  it('makes a valid style on top of every base', () => {
    const stations = stationsGeoJson(line, 'vi', null);
    const data: AppData = {
      [APP_SOURCES.track]: trackGeoJson([[1, 2], [3, 4]]),
      [APP_SOURCES.stations]: stations,
      [APP_SOURCES.stationLabels]: stations,
      [APP_SOURCES.incidents]: incidentsGeoJson([incident], null),
      [APP_SOURCES.trains]: trainsGeoJson([run], null),
    };
    for (const [colors, onDark] of variants) {
      const base = baseStyle({ base: onDark ? 'satellite' : 'street', scheme: 'light', lang: 'vi' });
      const s = withApp(base, data, appLayers(colors, onDark));
      expect(validateStyleMin(s)).toEqual([]);
      expect(s.layers.slice(0, base.layers.length)).toEqual(base.layers);
      expect(s.sources[APP_SOURCES.trains]).toEqual({ type: 'geojson', data: data[APP_SOURCES.trains] });
      expect(base.sources).not.toHaveProperty(APP_SOURCES.trains);
    }
  });
});

describe('nearestHit', () => {
  it('takes the nearest, and the topmost (first) of two at one place', () => {
    const hits = [{ id: 'train', x: 10, y: 0 }, { id: 'station', x: 10, y: 0 }, { id: 'near', x: 3, y: 0 }];
    expect(nearestHit({ x: 0, y: 0 }, hits)?.id).toBe('near');
    expect(nearestHit({ x: 10, y: 0 }, hits)?.id).toBe('train');
    expect(nearestHit({ x: 0, y: 0 }, [])).toBeUndefined();
  });
});
