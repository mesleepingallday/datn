import {
  runKey,
  type IncidentKind,
  type IncidentStage,
  type IncidentSummaryDto,
  type NetworkStation,
  type RunStatus,
  type RunSummaryDto,
} from '@vr/core';
import { statusTone, type Tone } from './live-format';
import { localName, type Lang } from './i18n';
import type { TileSource } from './tiles';

type RasterSource = { type: 'raster'; tiles: string[]; tileSize: number; attribution: string };

/** A MapLibre style (v8) that shows one raster tile source; used by the native map. */
export type RasterStyle = {
  version: 8;
  glyphs: string;
  sources: { osm: RasterSource };
  layers: { id: string; type: 'raster'; source: 'osm' }[];
};

export const GLYPHS_URL = 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf';
/** A font stack served by GLYPHS_URL. */
export const LABEL_FONT = ['Open Sans Semibold'];

export function rasterStyle(t: TileSource): RasterStyle {
  // MapLibre has no {s} placeholder; expand it into explicit subdomain URLs.
  const tiles = t.url.includes('{s}') ? ['a', 'b', 'c'].map((s) => t.url.replace('{s}', s)) : [t.url];
  return {
    version: 8,
    // Fonts for the station labels; a raster-only style has none of its own.
    glyphs: GLYPHS_URL,
    sources: { osm: { type: 'raster', tiles, tileSize: 256, attribution: t.attribution } },
    layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
  };
}

export type StationProps = { code: string; title: string; selected: boolean };
type PointFeature = { type: 'Feature'; properties: StationProps; geometry: { type: 'Point'; coordinates: [number, number] } };

export function stationsGeoJson(
  line: NetworkStation[],
  lang: Lang,
  selectedCode: string | null,
): { type: 'FeatureCollection'; features: PointFeature[] } {
  return {
    type: 'FeatureCollection',
    features: line.map((s) => ({
      type: 'Feature',
      properties: { code: s.code, title: localName(s, lang), selected: s.code === selectedCode },
      geometry: { type: 'Point', coordinates: [s.lng, s.lat] },
    })),
  };
}

type Geo<P> = {
  type: 'FeatureCollection';
  features: { type: 'Feature'; properties: P; geometry: { type: 'Point'; coordinates: [number, number] } }[];
};

/** The railway track as one LineString; `track` is [lng, lat] pairs. */
export function trackGeoJson(track: [number, number][]): {
  type: 'Feature';
  properties: Record<string, never>;
  geometry: { type: 'LineString'; coordinates: [number, number][] };
} {
  return { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: track } };
}

export type TrainProps = { key: string; code: string; status: RunStatus; tone: Tone; selected: boolean };

export function trainsGeoJson(runs: RunSummaryDto[], selectedKey: string | null): Geo<TrainProps> {
  return {
    type: 'FeatureCollection',
    features: runs.map((r) => {
      const key = runKey(r.trainCode, r.serviceDate);
      return {
        type: 'Feature',
        properties: { key, code: r.trainCode, status: r.status, tone: statusTone(r.status), selected: key === selectedKey },
        geometry: { type: 'Point', coordinates: [r.lng, r.lat] },
      };
    }),
  };
}

export type IncidentProps = { id: string; kind: IncidentKind; stage: IncidentStage; selected: boolean };

export function incidentsGeoJson(incidents: IncidentSummaryDto[], selectedId: string | null): Geo<IncidentProps> {
  return {
    type: 'FeatureCollection',
    features: incidents.map((i) => ({
      type: 'Feature',
      properties: { id: i.id, kind: i.kind, stage: i.stage, selected: i.id === selectedId },
      geometry: { type: 'Point', coordinates: [i.lng, i.lat] },
    })),
  };
}

export function lineGeoJson(line: NetworkStation[]): {
  type: 'Feature';
  properties: Record<string, never>;
  geometry: { type: 'LineString'; coordinates: [number, number][] };
} {
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'LineString', coordinates: line.map((s) => [s.lng, s.lat]) },
  };
}
