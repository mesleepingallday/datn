import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from '@maplibre/maplibre-gl-style-spec';
import type { Palette } from '../../design/tokens';
import { incidentFill, toneFill } from '../map-live';
import { APP_SOURCES, type AppData, type AppSource } from './geojson';

/** Fonts the glyph server has: Noto Sans Regular, Bold and Italic only. */
const LABEL_FONT = ['Noto Sans Bold'];

/** Where a label may stand, the first choice first: right of its point, then left, below, above and the corners. */
const ANY_SIDE = ['left', 'right', 'top', 'bottom', 'top-left', 'top-right', 'bottom-left', 'bottom-right'];

/** A size that grows from the whole country (zoom 5) to a town (zoom 11). */
const byZoom = (country: Size, region: Size, town: Size): ExpressionSpecification =>
  ['interpolate', ['linear'], ['zoom'], 5, country, 8, region, 11, town] as ExpressionSpecification;
type Size = number | ExpressionSpecification;
const ifSelected = (yes: number, no: number): ExpressionSpecification => ['case', ['get', 'selected'], yes, no];
const ifFaded = <T extends string | number>(yes: T, no: T): ExpressionSpecification => ['case', ['get', 'faded'], yes, no];

/** The palette colour of a train's status. */
const trainColor = (colors: Palette): ExpressionSpecification => [
  'match',
  ['get', 'tone'],
  'ok',
  toneFill('ok', colors),
  'warn',
  toneFill('warn', colors),
  'danger',
  toneFill('danger', colors),
  toneFill('muted', colors),
];

/** No text on the map is smaller, whatever the zoom: labels that do not fit are left out instead. */
const LABEL_SIZE = 14;

/**
 * The railway on top of the base map, bottom to top, the same on phone and web. Layers of one
 * source stand together, so the phone can nest them in their source without changing the order.
 * Labels get their room from the top layer down: the selected train, then the dots of all trains,
 * the ends of lines (a traveller looks for Hà Nội), the other trains, stations, and the base map.
 * `onDark`: the ground is imagery or the dark street map.
 */
export const appLayers = (colors: Palette, onDark: boolean): LayerSpecification[] => {
  const stationLabel = {
    type: 'symbol',
    source: APP_SOURCES.stationLabels,
    layout: {
      'text-font': LABEL_FONT,
      'text-field': ['get', 'title'],
      'text-size': LABEL_SIZE,
      'text-variable-anchor': ['top', 'bottom', 'left', 'right'],
      'text-radial-offset': 0.8,
      'text-justify': 'auto',
    },
    paint: {
      'text-color': onDark ? '#FFFFFF' : colors.ink,
      'text-halo-color': onDark ? '#0B1512' : colors.surface,
      'text-halo-width': 1.5,
    },
  } as const;
  // The status colour on a wide halo of the card colour: a small pill, unlike the names of places.
  const trainLabel = {
    type: 'symbol',
    source: APP_SOURCES.trainLabels,
    paint: { 'text-color': trainColor(colors), 'text-halo-color': colors.surface, 'text-halo-width': 2.5 },
  } as const;
  const trainText = {
    'text-font': LABEL_FONT,
    'text-field': ['get', 'code'],
    'text-variable-anchor': ANY_SIDE,
    'text-justify': 'auto',
  } as const;
  return [
    {
      id: 'app-track-casing',
      type: 'line',
      source: APP_SOURCES.track,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': colors.surface, 'line-width': byZoom(ifFaded(3, 4), ifFaded(4, 6), ifFaded(5, 7)) },
    },
    {
      id: 'app-track-line',
      type: 'line',
      source: APP_SOURCES.track,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        // A plain grey, not a see-through green: where two lines share a track it would show twice.
        'line-color': ifFaded(colors.ink3, colors.go),
        'line-width': byZoom(ifFaded(1.5, 2.5), ifFaded(2, 3.5), ifFaded(2.5, 4)),
      },
    },
    {
      id: 'app-station-dots',
      type: 'circle',
      source: APP_SOURCES.stations,
      paint: {
        'circle-radius': byZoom(ifSelected(7, 2), ifSelected(8, 4), ifSelected(9, 6)),
        'circle-color': ['case', ['get', 'selected'], colors.go, colors.surface],
        'circle-stroke-color': ['case', ['get', 'selected'], colors.surface, colors.go],
        'circle-stroke-width': byZoom(ifSelected(3, 1), ifSelected(3, 1.5), ifSelected(3, 2)),
      },
    },
    { ...stationLabel, id: 'app-station-labels', minzoom: 7, filter: ['!', ['any', ['get', 'end'], ['get', 'selected']]] },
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
        'circle-radius': byZoom(ifSelected(7, 3.5), ifSelected(9, 6), ifSelected(11, 8)),
        'circle-color': trainColor(colors),
        'circle-stroke-color': colors.surface,
        'circle-stroke-width': byZoom(ifSelected(3, 1.5), ifSelected(3, 2), 3),
      },
    },
    {
      ...trainLabel,
      id: 'app-train-labels',
      filter: ['!', ['get', 'selected']],
      layout: { ...trainText, 'text-size': LABEL_SIZE, 'text-radial-offset': byZoom(0.5, 0.75, 0.9) },
    },
    {
      ...stationLabel,
      id: 'app-station-end-labels',
      source: APP_SOURCES.endLabels,
      minzoom: 4,
      filter: ['any', ['get', 'end'], ['get', 'selected']],
      layout: { ...stationLabel.layout, 'text-variable-anchor': ANY_SIDE },
    },
    {
      // Never seen: a letter as large as the dot, which keeps every label off the trains.
      id: 'app-train-room',
      type: 'symbol',
      source: APP_SOURCES.trainRoom,
      layout: {
        'text-font': LABEL_FONT,
        'text-field': 'O',
        'text-size': byZoom(ifSelected(16, 8), ifSelected(20, 12), ifSelected(24, 16)),
        'text-padding': 0,
        'text-allow-overlap': true,
      },
      // At 0 the phone would leave the layer out altogether.
      paint: { 'text-opacity': 0.01 },
    },
    {
      ...trainLabel,
      id: 'app-train-label-selected',
      source: APP_SOURCES.trainRoom,
      filter: ['get', 'selected'],
      layout: { ...trainText, 'text-size': 16, 'text-radial-offset': byZoom(0.75, 0.9, 1), 'text-allow-overlap': true },
    },
  ] as LayerSpecification[];
};

/** A layer for the phone, naming the layer it stands on (`afterId` of the library's Layer). */
export type ChainedLayer = LayerSpecification & { afterId?: string };

/**
 * The layers of each source, in drawing order. After a change of base map Android adds the sources
 * again in any order, each on top; the chain of `afterId`s puts every layer back in its place, and
 * with it which one a press finds. A new layer in `appLayers` joins the chain by itself.
 */
export function layersBySource(layers: LayerSpecification[]): { source: AppSource; layers: ChainedLayer[] }[] {
  const groups: { source: AppSource; layers: ChainedLayer[] }[] = [];
  layers.forEach((layer, i) => {
    const source = (layer as { source: AppSource }).source;
    const chained: ChainedLayer = i === 0 ? layer : { ...layer, afterId: layers[i - 1]!.id };
    const last = groups.at(-1);
    if (last?.source === source) last.layers.push(chained);
    else groups.push({ source, layers: [chained] });
  });
  return groups;
}

/** The base style with the app's sources and layers in it (web; the phone nests them as components). */
export function withApp(style: StyleSpecification, data: AppData, layers: LayerSpecification[]): StyleSpecification {
  const sources = Object.fromEntries(Object.entries(data).map(([id, d]) => [id, { type: 'geojson' as const, data: d }]));
  return { ...style, sources: { ...style.sources, ...sources }, layers: [...style.layers, ...layers] };
}
