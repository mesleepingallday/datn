import type { FilterSpecification, LayerSpecification, StyleSpecification, SymbolLayerSpecification } from '@maplibre/maplibre-gl-style-spec';

/**
 * What the base maps (OpenStreetMap data) must not say about the East Sea: the two archipelagos carry
 * Vietnam's name and no other label, the sea is "Biển Đông", and no boundary or reserve is drawn on the water.
 */

export const EAST_SEA = 'Biển Đông';
export const SOVEREIGNTY_LABELS = ['Hoàng Sa (Việt Nam)', 'Trường Sa (Việt Nam)'];

type Area = { type: 'Polygon'; coordinates: [number, number][][] };

/** Every base label inside these is hidden. */
export const ARCHIPELAGOS: { hoangSa: Area; truongSa: Area } = {
  hoangSa: { type: 'Polygon', coordinates: [[[110, 15], [113.5, 15], [113.5, 17.5], [110, 17.5], [110, 15]]] },
  // The slanted south-east side keeps clear of Borneo, Balabac and Palawan.
  truongSa: {
    type: 'Polygon',
    coordinates: [[[111, 6.2], [114.6, 6.2], [116, 7.9], [116.6, 8.5], [117.4, 9.6], [118, 10.4], [118, 12.5], [111, 12.5], [111, 6.2]]],
  },
};

/** Where the labels stand: the middle first, then (close up, where the middle is off screen) larger islands. */
const ANCHORS: [label: string, middle: [number, number], islands: [number, number][]][] = [
  [
    SOVEREIGNTY_LABELS[0]!,
    [112, 16.5],
    [[112.336, 16.834], [111.607, 16.534], [112.73, 16.667], [111.201, 15.784], [111.5, 17.08], [112.52, 16.03]],
  ],
  [
    SOVEREIGNTY_LABELS[1]!,
    [114, 10],
    [
      [111.92, 8.645], [112.23, 8.86], [112.92, 7.893], [112.89, 9.55], [113.69, 8.97], [114.329, 9.886], [114.362, 10.179],
      [114.366, 10.377], [114.08, 10.92], [114.285, 11.053], [114.331, 11.429], [115.53, 9.9], [115.8, 10.73],
    ],
  ],
];

const SOURCE = 'sovereignty';
/** Below this zoom the islands are too close together for their own labels. */
const ISLAND_ZOOM = 8;
/** Up to this zoom a tile joins the islands' rings with borders on land into one feature, so neither can be hidden alone. */
const LOCAL_BOUNDARY_ZOOM = 6;

const and = (filter: FilterSpecification | undefined, extra: unknown[]): FilterSpecification =>
  ['all', ...(filter === undefined ? [] : [filter]), ...extra] as unknown as FilterSpecification;

const outsideAreas = Object.values(ARCHIPELAGOS).map((area) => ['!', ['within', area]]);

/** The East Sea in any of the names it has in the data ("南海/Biển Đông/South China Sea", "West Philippine Sea"). */
const isEastSea = [
  'any',
  ...['name', 'name:en', 'name:latin'].flatMap((key) =>
    [EAST_SEA, 'South China Sea', 'West Philippine Sea', '南海', '南中国海'].map((sea) => ['in', sea, ['to-string', ['get', key]]]),
  ),
];

function symbolLayer(layer: SymbolLayerSpecification): SymbolLayerSpecification {
  if (layer['source-layer'] !== 'water_name') return { ...layer, filter: and(layer.filter, outsideAreas) };
  const text = layer.layout?.['text-field'] ?? '';
  return {
    ...layer,
    // Undersea features that only have a Chinese name are all around the two archipelagos.
    filter: and(layer.filter, [...outsideAreas, ['any', ['has', 'name:vi'], ['has', 'name:latin']]]),
    layout: { ...layer.layout, 'text-field': ['case', isEastSea, EAST_SEA, text] as never },
  };
}

function boundaryLayer(layer: Extract<LayerSpecification, { type: 'line' }>): LayerSpecification {
  const local = !/"admin_level"\],2\]/.test(JSON.stringify(layer.filter));
  return {
    ...layer,
    ...(local ? { minzoom: Math.max(layer.minzoom ?? 0, LOCAL_BOUNDARY_ZOOM) } : null),
    filter: and(layer.filter, [
      ['!=', ['get', 'maritime'], 1],
      ['!=', ['get', 'disputed'], 1],
      ['!', ['has', 'claimed_by']],
      ...outsideAreas,
    ]),
  };
}

function labels(onDark: boolean): LayerSpecification[] {
  const look: Pick<SymbolLayerSpecification, 'layout' | 'paint'> = {
    layout: {
      'text-field': ['get', 'label'],
      'text-font': ['Noto Sans Bold'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 4, 11, 8, 14],
      'text-max-width': 8,
    },
    paint: onDark
      ? { 'text-color': '#FFFFFF', 'text-halo-color': '#0B1512', 'text-halo-width': 1.5 }
      : { 'text-color': '#14201C', 'text-halo-color': '#FFFFFF', 'text-halo-width': 1.5 },
  };
  return [
    {
      ...look,
      id: 'sovereignty-islands',
      type: 'symbol',
      source: SOURCE,
      minzoom: ISLAND_ZOOM,
      filter: ['==', ['get', 'middle'], false],
    },
    {
      ...look,
      id: 'sovereignty-main',
      type: 'symbol',
      source: SOURCE,
      minzoom: 4,
      filter: ['==', ['get', 'middle'], true],
      layout: { ...look.layout, 'text-allow-overlap': true },
    },
  ];
}

/** The style with those rules applied to every label and boundary, and the two names on top. Pure. */
export function applySovereignty(style: StyleSpecification, onDark = false): StyleSpecification {
  const point = (label: string, coordinates: [number, number], middle: boolean) => ({
    type: 'Feature' as const,
    properties: { label, middle },
    geometry: { type: 'Point' as const, coordinates },
  });
  return {
    ...style,
    sources: {
      ...style.sources,
      [SOURCE]: {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: ANCHORS.flatMap(([label, middle, islands]) => [
            point(label, middle, true),
            ...islands.map((at) => point(label, at, false)),
          ]),
        },
      },
    },
    layers: [
      ...style.layers.flatMap((layer) => {
        // Nature reserves, China's marine ones in the East Sea among them.
        if ('source-layer' in layer && layer['source-layer'] === 'park') return [];
        if (layer.type === 'symbol') return [symbolLayer(layer)];
        if (layer.type === 'line' && layer['source-layer'] === 'boundary') return [boundaryLayer(layer)];
        return [layer];
      }),
      ...labels(onDark),
    ],
  };
}
