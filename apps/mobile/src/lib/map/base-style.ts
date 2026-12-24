import type { LayerSpecification, StyleSpecification, SymbolLayerSpecification } from '@maplibre/maplibre-gl-style-spec';
import type { Lang } from '../i18n';
import { applySovereignty } from './sovereignty';
import darkJson from './styles/dark.json';
import libertyJson from './styles/liberty.json';

export type BaseMap = 'satellite' | 'street';
type Scheme = 'light' | 'dark';

const liberty = libertyJson as unknown as StyleSpecification;
const dark = darkJson as unknown as StyleSpecification;

/** The stored choice; satellite when there is none. */
export function parseBaseMap(value: string | null): BaseMap {
  return value === 'street' ? 'street' : 'satellite';
}

/** Whether what is drawn on this base stands on a dark ground. */
export function isOnDark(base: BaseMap, scheme: Scheme): boolean {
  return base === 'satellite' || scheme === 'dark';
}

const isSymbol = (l: LayerSpecification): l is SymbolLayerSpecification => l.type === 'symbol';

/** Names in the app's language; the vendored styles show "Latin + local script". */
function inLanguage(layer: LayerSpecification, lang: Lang): LayerSpecification {
  if (!isSymbol(layer) || !JSON.stringify(layer.layout?.['text-field'] ?? '').includes('name:latin')) return layer;
  const name = ['coalesce', ['get', `name:${lang}`], ['get', 'name:latin'], ['get', 'name']];
  return { ...layer, layout: { ...layer.layout, 'text-field': name as never } };
}

const CITY_LABELS = new Set(['label_city', 'label_city_capital', 'place_city', 'place_city_large']);

/** Trains and stations stand where the cities are: their names move to a free side instead of going away. */
function besideTrains(layer: LayerSpecification): LayerSpecification {
  if (!isSymbol(layer) || !CITY_LABELS.has(layer.id)) return layer;
  const { 'text-anchor': _, 'text-offset': __, ...layout } = layer.layout ?? {};
  return {
    ...layer,
    layout: {
      ...layout,
      'text-variable-anchor': ['bottom', 'left', 'right', 'top', 'bottom-left', 'bottom-right', 'top-left', 'top-right'],
      'text-radial-offset': 0.8,
      'text-justify': 'auto',
    },
  };
}

/** Road shields ask for the length of a number that many roads here do not have; the renderer warns of each. */
function withRoadNumber(layer: LayerSpecification): LayerSpecification {
  if (!isSymbol(layer) || !layer.id.includes('shield')) return layer;
  const filter = JSON.stringify(layer.filter).replaceAll('["get","ref_length"]', '["coalesce",["get","ref_length"],99]');
  return { ...layer, filter: JSON.parse(filter) };
}

const seaLabel = liberty.layers.find((l) => l.id === 'water_name_point_label') as SymbolLayerSpecification;

const without = (key: string, from: object) => Object.fromEntries(Object.entries(from).filter(([k]) => k !== key));

/**
 * The dark style as published has almost unreadable names, none for the seas, a sea hardly apart
 * from the land, and asks for two images its sprite does not have.
 */
function streetDark(): StyleSpecification {
  const layers = dark.layers.map((l): LayerSpecification => {
    if (l.type === 'fill' && l.id === 'water') return { ...l, paint: { ...l.paint, 'fill-color': '#17283A' } };
    if (l.type === 'fill' && l.paint?.['fill-pattern'] === 'wood-pattern') return { ...l, paint: without('fill-pattern', l.paint) };
    if (!isSymbol(l) || !l.layout?.['text-field']) return l;
    const color = l['source-layer'] === 'place' ? '#C3CCC8' : '#8F9B96';
    const layout = JSON.stringify(l.layout['icon-image'] ?? '').includes('circle-11') ? without('icon-image', l.layout) : l.layout;
    return { ...l, layout, paint: { ...l.paint, 'text-color': color, 'text-halo-color': 'rgba(0,0,0,0.8)', 'text-halo-width': 1.2 } };
  });
  const sea: LayerSpecification = {
    ...seaLabel,
    paint: { 'text-color': '#8FA6C4', 'text-halo-color': 'rgba(0,0,0,0.8)', 'text-halo-width': 1.2 },
  };
  return { ...dark, layers: [...layers, sea] };
}

const SATELLITE_LABELS = new Set(['place', 'water_name', 'waterway', 'transportation_name']);

/** The street map's names of places, waters and roads, in white for imagery. */
function overImagery(): LayerSpecification[] {
  return liberty.layers.flatMap((l) => {
    if (!isSymbol(l) || !SATELLITE_LABELS.has(l['source-layer'] ?? '') || l.id.includes('shield')) return [];
    const layout = Object.fromEntries(Object.entries(l.layout ?? {}).filter(([key]) => !key.startsWith('icon-')));
    const water = l['source-layer'] === 'water_name' || l['source-layer'] === 'waterway';
    return [
      {
        ...l,
        layout,
        paint: { 'text-color': water ? '#CFE3FF' : '#FFFFFF', 'text-halo-color': 'rgba(8,16,14,0.85)', 'text-halo-width': 1.4 },
      },
    ];
  });
}

/**
 * Sentinel-2 cloudless by EOX has about 10 m a pixel, which zoom 14 shows in full; closer up the
 * renderer stretches that level. Esri's World Imagery needs the owner's key.
 */
function imagery(arcgisKey: string | undefined) {
  const key = arcgisKey?.trim();
  return key
    ? {
        tiles: [
          `https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=${encodeURIComponent(key)}`,
        ],
        maxzoom: 19,
      }
    : {
        tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg'],
        maxzoom: 14,
      };
}

function satellite(arcgisKey: string | undefined): StyleSpecification {
  return {
    version: 8,
    glyphs: liberty.glyphs,
    sources: {
      satellite: { type: 'raster', tileSize: 256, ...imagery(arcgisKey) },
      openmaptiles: liberty.sources.openmaptiles!,
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': '#0C1C2B' } },
      { id: 'satellite', type: 'raster', source: 'satellite' },
      ...overImagery(),
    ],
  };
}

/** The base map, without the railway: `withApp` (web) or the native layers add that. Pure. */
export function baseStyle(p: { base: BaseMap; scheme: Scheme; lang: Lang; arcgisKey?: string }): StyleSpecification {
  const style = p.base === 'satellite' ? satellite(p.arcgisKey) : p.scheme === 'dark' ? streetDark() : { ...liberty, layers: liberty.layers.map(withRoadNumber) };
  return applySovereignty({ ...style, layers: style.layers.map((l) => besideTrains(inLanguage(l, p.lang))) }, isOnDark(p.base, p.scheme));
}

export type Credit = { label: string; url: string };

/** What must be credited on the map, the railway track (OpenStreetMap) included. */
export function baseCredits(base: BaseMap, arcgisKey?: string): Credit[] {
  const vector: Credit[] = [
    { label: 'OpenFreeMap', url: 'https://openfreemap.org' },
    { label: '© OpenMapTiles', url: 'https://www.openmaptiles.org/' },
    { label: '© OpenStreetMap (ODbL)', url: 'https://www.openstreetmap.org/copyright' },
  ];
  if (base === 'street') return vector;
  const image: Credit[] = arcgisKey?.trim()
    ? [{ label: 'Esri, Vantor, Earthstar Geographics, and the GIS User Community', url: 'https://www.esri.com' }]
    : [
        { label: 'Sentinel-2 cloudless 2024 © EOX (Copernicus Sentinel data 2024)', url: 'https://s2maps.eu' },
        { label: 'CC BY-NC-SA 4.0', url: 'https://creativecommons.org/licenses/by-nc-sa/4.0/' },
      ];
  return [...image, ...vector];
}

/** The credits in one line for a phone; pressing it shows `baseCredits`. */
export function shortCredit(base: BaseMap, arcgisKey?: string): string {
  if (base === 'street') return 'OpenFreeMap © OpenMapTiles, OpenStreetMap';
  return `© ${arcgisKey?.trim() ? 'Esri' : 'EOX'}, OpenMapTiles, OpenStreetMap…`;
}
