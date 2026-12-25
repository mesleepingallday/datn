import type { IncidentSummaryDto, NetworkLineDto, NetworkStation, RunSummaryDto } from '@vr/core';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it } from 'vitest';
import { palettes } from '../../src/design/tokens';
import { appLayers, layersBySource, withApp } from '../../src/lib/map/app-layers';
import { baseStyle } from '../../src/lib/map/base-style';
import { APP_SOURCES, incidentsGeoJson, stationsGeoJson, tracksGeoJson, trainsGeoJson, type AppData } from '../../src/lib/map/geojson';
import { pickHit, PRESSABLE, selectionAt } from '../../src/lib/map/hit';
import type { PlacedTrain } from '../../src/lib/map/positions';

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
const rail = (id: string, stations: NetworkStation[], track: [number, number, number][] = [[1, 2, 0], [3, 4, 1]]) =>
  ({ id, stations, track }) as unknown as NetworkLineDto;
const lines = [
  rail('BN', [st('HNO', 21, 105.8), st('DNA', 16, 108.2), st('SGO', 10.8, 106.7)]),
  rail('HP', [st('HNO', 21, 105.8), st('GLA', 21, 105.9), st('HPG', 20.9, 106.7)]),
  rail('QN', [st('QNH', 13.8, 109.2), st('SGO', 10.8, 106.7)]),
];
const run = { trainCode: 'SE3', serviceDate: '2026-12-10', status: 'delayed', lat: 1, lng: 2 } as RunSummaryDto;
const placed = (code: string, lng = 2): PlacedTrain => ({ key: `${code}@2026-12-10`, run: { ...run, trainCode: code }, lat: 1, lng, km: 0 });
const incident = { id: 'i1', kind: 'flood', stage: 'reported', lat: 1, lng: 2 } as unknown as IncidentSummaryDto;

describe('stationsGeoJson', () => {
  const props = (id: string | null, selected: string | null = null) => stationsGeoJson(lines, id, 'en', selected).features.map((f) => f.properties);
  it('has every station once, in the language, and marks the selected one and the ends of lines', () => {
    expect(props(null, 'DNA')).toEqual([
      { code: 'HNO', title: 'HNO Station', selected: false, end: true },
      { code: 'DNA', title: 'DNA Station', selected: true, end: false },
      { code: 'SGO', title: 'SGO Station', selected: false, end: true },
      { code: 'GLA', title: 'GLA Station', selected: false, end: false },
      { code: 'HPG', title: 'HPG Station', selected: false, end: true },
      { code: 'QNH', title: 'QNH Station', selected: false, end: true },
    ]);
    expect(stationsGeoJson(lines, null, 'en', null).features[0]!.geometry).toEqual({ type: 'Point', coordinates: [105.8, 21] });
    expect(stationsGeoJson(lines, null, 'vi', null).features[0]!.properties.title).toBe('Ga HNO');
  });
  it('has only those of the chosen line', () => expect(props('HP').map((p) => p.code)).toEqual(['HNO', 'GLA', 'HPG']));
});

describe('tracksGeoJson', () => {
  const order = (id: string | null) => tracksGeoJson(lines, id).features.map((f) => [f.properties.line, f.properties.faded]);
  it('draws the North–South line over those that share its track, all alike', () => {
    expect(order(null)).toEqual([['HP', false], ['QN', false], ['BN', false]]);
  });
  it('draws the chosen line on top and fades the others', () => {
    expect(order('QN')).toEqual([['HP', true], ['BN', true], ['QN', false]]);
    expect(order('BN')).toEqual([['HP', true], ['QN', true], ['BN', false]]);
  });
  it('drops the km, prefers the old field’s track for the North–South line, and falls back to its stations', () => {
    const coords = (l: NetworkLineDto[], main?: [number, number][]) => tracksGeoJson(l, null, main).features.at(-1)!.geometry.coordinates;
    expect(coords(lines)).toEqual([[1, 2], [3, 4]]);
    expect(coords(lines, [[7, 8], [9, 10], [11, 12]])).toEqual([[7, 8], [9, 10], [11, 12]]);
    expect(coords([rail('BN', lines[0]!.stations, [])], [])).toEqual([[105.8, 21], [108.2, 16], [106.7, 10.8]]);
  });
});

describe('trainsGeoJson', () => {
  it('has the code, the tone and the place, with the selected train last, on top', () => {
    const fc = trainsGeoJson([placed('SE1', 5), placed('SE3')], 'SE1@2026-12-10');
    expect(fc.features.map((f) => [f.properties.code, f.properties.selected, f.geometry.coordinates])).toEqual([
      ['SE3', false, [2, 1]],
      ['SE1', true, [5, 1]],
    ]);
    expect(fc.features[0]!.properties).toMatchObject({ key: 'SE3@2026-12-10', status: 'delayed', tone: 'warn' });
  });
  it('is green only for a train reported on time', () => {
    const toneOf = (basis: 'reported' | 'timetable') => {
      const train = placed('SE1');
      return trainsGeoJson([{ ...train, run: { ...train.run, status: 'on_time', basis } }], null).features[0]!.properties.tone;
    };
    expect([toneOf('reported'), toneOf('timetable')]).toEqual(['ok', 'muted']);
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
  it('writes no label smaller than 14 px, and the selected train’s larger than the others', () => {
    const size = (id: string) => (appLayers(palettes.light, true).find((l) => l.id === id)!.layout as Record<string, unknown>)['text-size'];
    for (const id of ['app-station-labels', 'app-station-end-labels', 'app-train-labels']) expect(size(id)).toBe(14);
    expect(size('app-train-label-selected')).toBe(16);
  });
  it('gives labels their room, from the top down: selected train, dots, ends of lines, trains, stations', () => {
    const symbols = appLayers(palettes.light, false).filter((l) => l.type === 'symbol').map((l) => l.id);
    expect(symbols.reverse()).toEqual([
      'app-train-label-selected',
      'app-train-room',
      'app-station-end-labels',
      'app-train-labels',
      'app-station-labels',
    ]);
  });
  it('always shows the selected train’s code, above every other label', () => {
    const last = appLayers(palettes.light, false).at(-1)!;
    expect(last).toMatchObject({ id: 'app-train-label-selected', filter: ['get', 'selected'], layout: { 'text-allow-overlap': true } });
  });
  it('makes a valid style on top of every base', () => {
    const stations = stationsGeoJson(lines, null, 'vi', 'DNA');
    const trains = trainsGeoJson([placed('SE3')], null);
    const data: AppData = {
      [APP_SOURCES.track]: tracksGeoJson(lines, 'HP'),
      [APP_SOURCES.stations]: stations,
      [APP_SOURCES.stationLabels]: stations,
      [APP_SOURCES.incidents]: incidentsGeoJson([incident], null),
      [APP_SOURCES.trains]: trains,
      [APP_SOURCES.trainLabels]: trains,
      [APP_SOURCES.endLabels]: stations,
      [APP_SOURCES.trainRoom]: trains,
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

describe('pickHit', () => {
  it('takes the nearest, and the topmost (first) of two at one place', () => {
    const hits = [{ id: 'a', x: 10, y: 0 }, { id: 'b', x: 10, y: 0 }, { id: 'near', x: 3, y: 0 }];
    expect(pickHit({ x: 0, y: 0 }, hits)?.id).toBe('near');
    expect(pickHit({ x: 10, y: 0 }, hits)?.id).toBe('a');
    expect(pickHit({ x: 0, y: 0 }, [])).toBeUndefined();
  });
});

describe('selectionAt', () => {
  const at = (x: number, properties: GeoJSON.GeoJsonProperties) => ({ x, y: 0, properties });
  // What the sources really carry: an end of a line has its own label layer, above the incidents.
  const station = at(1, stationsGeoJson(lines, null, 'vi', null).features[0]!.properties);
  const pin = at(5, incidentsGeoJson([incident], null).features[0]!.properties);
  const train = (code: string, x: number) => at(x, trainsGeoJson([placed(code)], null).features[0]!.properties);
  const pick = (...hits: ReturnType<typeof at>[]) => selectionAt({ x: 0, y: 0 }, hits);
  it('takes a train in reach before an incident, and both before a station that is nearer', () => {
    expect(pick(station, pin, train('SE1', 15))).toEqual({ kind: 'train', id: 'SE1@2026-12-10' });
    expect(pick(station, pin)).toEqual({ kind: 'incident', id: 'i1' });
    expect(pick(station)).toEqual({ kind: 'station', id: 'HNO' });
    expect(pick()).toBeNull();
  });
  it('takes the nearest of two trains', () => {
    expect(pick(train('SE1', 15), train('SE2', 9))).toEqual({ kind: 'train', id: 'SE2@2026-12-10' });
  });
  it('is asked of every dot, pin and label, and never of the track or the room for the dots', () => {
    const ids = appLayers(palettes.light, false).map((l) => l.id);
    expect([...PRESSABLE].sort()).toEqual(ids.filter((id) => !id.startsWith('app-track') && id !== 'app-train-room').sort());
  });
});
