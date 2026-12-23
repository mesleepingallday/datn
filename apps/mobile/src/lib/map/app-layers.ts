import type { LayerSpecification, StyleSpecification } from '@maplibre/maplibre-gl-style-spec';
import type { Palette } from '../../design/tokens';
import { incidentFill, toneFill } from '../map-live';
import { APP_SOURCES, type AppData, type AppSource } from './geojson';

/** Fonts the glyph server has: Noto Sans Regular, Bold and Italic only. */
const LABEL_FONT = ['Noto Sans Bold'];

/**
 * The railway on top of the base map, bottom to top, the same on phone and web. Layers of one
 * source stand together, so the phone can nest them in their source without changing the order.
 * `onDark`: the ground is imagery or the dark street map.
 */
export const appLayers = (colors: Palette, onDark: boolean): LayerSpecification[] => [
  {
    id: 'app-track-casing',
    type: 'line',
    source: APP_SOURCES.track,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': colors.surface, 'line-width': 7, 'line-opacity': 0.9 },
  },
  {
    id: 'app-track-line',
    type: 'line',
    source: APP_SOURCES.track,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': colors.go, 'line-width': 4 },
  },
  {
    id: 'app-station-dots',
    type: 'circle',
    source: APP_SOURCES.stations,
    paint: {
      'circle-radius': ['case', ['get', 'selected'], 9, 6],
      'circle-color': ['case', ['get', 'selected'], colors.go, colors.surface],
      'circle-stroke-color': ['case', ['get', 'selected'], colors.surface, colors.go],
      'circle-stroke-width': ['case', ['get', 'selected'], 3, 2],
    },
  },
  {
    id: 'app-station-labels',
    type: 'symbol',
    source: APP_SOURCES.stationLabels,
    minzoom: 6,
    layout: {
      'text-font': LABEL_FONT,
      'text-field': ['get', 'title'],
      'text-size': 12,
      'text-offset': [0, 1.2],
      'text-anchor': 'top',
    },
    paint: {
      'text-color': onDark ? '#FFFFFF' : colors.ink,
      'text-halo-color': onDark ? '#0B1512' : colors.surface,
      'text-halo-width': 1.5,
    },
  },
  {
    id: 'app-incident-pins',
    type: 'circle',
    source: APP_SOURCES.incidents,
    paint: {
      'circle-radius': ['case', ['get', 'selected'], 13, 10],
      'circle-color': incidentFill(colors),
      'circle-stroke-color': colors.surface,
      'circle-stroke-width': 3,
    },
  },
  {
    id: 'app-train-dots',
    type: 'circle',
    source: APP_SOURCES.trains,
    paint: {
      'circle-radius': ['case', ['get', 'selected'], 11, 8],
      'circle-color': [
        'match',
        ['get', 'tone'],
        'ok',
        toneFill('ok', colors),
        'warn',
        toneFill('warn', colors),
        'danger',
        toneFill('danger', colors),
        toneFill('muted', colors),
      ],
      'circle-stroke-color': colors.surface,
      'circle-stroke-width': 3,
    },
  },
];

/** The layers of each source, in drawing order. */
export function layersBySource(layers: LayerSpecification[]): { source: AppSource; layers: LayerSpecification[] }[] {
  const groups: { source: AppSource; layers: LayerSpecification[] }[] = [];
  for (const layer of layers) {
    const source = (layer as { source: AppSource }).source;
    const last = groups.at(-1);
    if (last?.source === source) last.layers.push(layer);
    else groups.push({ source, layers: [layer] });
  }
  return groups;
}

/** The base style with the app's sources and layers in it (web; the phone nests them as components). */
export function withApp(style: StyleSpecification, data: AppData, layers: LayerSpecification[]): StyleSpecification {
  const sources = Object.fromEntries(Object.entries(data).map(([id, d]) => [id, { type: 'geojson' as const, data: d }]));
  return { ...style, sources: { ...style.sources, ...sources }, layers: [...style.layers, ...layers] };
}
