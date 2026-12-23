import {
  runKey,
  type IncidentKind,
  type IncidentStage,
  type IncidentSummaryDto,
  type NetworkStation,
  type RunStatus,
  type RunSummaryDto,
} from '@vr/core';
import { localName, type Lang } from '../i18n';
import { statusTone, type Tone } from '../live-format';

/** The app's own sources, bottom to top. `stationLabels` is apart so that missing fonts cannot hide the dots. */
export const APP_SOURCES = {
  track: 'app-track',
  stations: 'app-stations',
  stationLabels: 'app-station-labels',
  incidents: 'app-incidents',
  trains: 'app-trains',
} as const;
export type AppSource = (typeof APP_SOURCES)[keyof typeof APP_SOURCES];
/** The data of every app source. */
export type AppData = Record<AppSource, GeoJSON.GeoJSON>;

type Geo<P> = {
  type: 'FeatureCollection';
  features: { type: 'Feature'; properties: P; geometry: { type: 'Point'; coordinates: [number, number] } }[];
};

export type StationProps = { code: string; title: string; selected: boolean };

export function stationsGeoJson(line: NetworkStation[], lang: Lang, selectedCode: string | null): Geo<StationProps> {
  return {
    type: 'FeatureCollection',
    features: line.map((s) => ({
      type: 'Feature',
      properties: { code: s.code, title: localName(s, lang), selected: s.code === selectedCode },
      geometry: { type: 'Point', coordinates: [s.lng, s.lat] },
    })),
  };
}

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
