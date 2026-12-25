import {
  MAIN_LINE_ID,
  type IncidentKind,
  type IncidentStage,
  type IncidentSummaryDto,
  type NetworkLineDto,
  type RunStatus,
} from '@vr/core';
import { localName, type Lang } from '../i18n';
import { statusTone, type Tone } from '../live-format';
import { trackCoordinates } from '../map-live';
import type { PlacedTrain } from './positions';

/** The app's own sources, bottom to top. Labels are apart so that missing fonts cannot hide the dots. */
export const APP_SOURCES = {
  track: 'app-track',
  stations: 'app-stations',
  stationLabels: 'app-station-labels',
  incidents: 'app-incidents',
  trains: 'app-trains',
  trainLabels: 'app-train-labels',
  endLabels: 'app-end-labels',
  trainRoom: 'app-train-room',
} as const;
export type AppSource = (typeof APP_SOURCES)[keyof typeof APP_SOURCES];
/** The data of every app source. */
export type AppData = Record<AppSource, GeoJSON.GeoJSON>;

type Geo<P> = {
  type: 'FeatureCollection';
  features: { type: 'Feature'; properties: P; geometry: { type: 'Point'; coordinates: [number, number] } }[];
};

/** `end`: the first or last station of a line shown. */
export type StationProps = { code: string; title: string; selected: boolean; end: boolean };

/** The stations of the chosen line, or of every line; one that several lines share is there once. */
export function stationsGeoJson(
  lines: readonly NetworkLineDto[],
  lineId: string | null,
  lang: Lang,
  selectedCode: string | null,
): Geo<StationProps> {
  const shown = lines.filter((l) => lineId === null || l.id === lineId);
  const ends = new Set(shown.flatMap((l) => [l.stations[0]?.code, l.stations.at(-1)?.code]));
  const stations = new Map(shown.flatMap((l) => l.stations).map((s) => [s.code, s]));
  return {
    type: 'FeatureCollection',
    features: [...stations.values()].map((s) => ({
      type: 'Feature',
      properties: { code: s.code, title: localName(s, lang), selected: s.code === selectedCode, end: ends.has(s.code) },
      geometry: { type: 'Point', coordinates: [s.lng, s.lat] },
    })),
  };
}

export type TrackProps = { line: string; faded: boolean };

/**
 * Every line's track, in drawing order: the chosen line last, on top, and the North–South line over
 * the lines that share its track. `mainTrack` is the older `track` of `/network`: a server without
 * `lines` has the real North–South track only there.
 */
export function tracksGeoJson(
  lines: readonly NetworkLineDto[],
  lineId: string | null,
  mainTrack?: [number, number][],
): {
  type: 'FeatureCollection';
  features: { type: 'Feature'; properties: TrackProps; geometry: { type: 'LineString'; coordinates: [number, number][] } }[];
} {
  const height = (l: NetworkLineDto) => (l.id === lineId ? 2 : l.id === MAIN_LINE_ID ? 1 : 0);
  return {
    type: 'FeatureCollection',
    features: [...lines]
      .sort((a, b) => height(a) - height(b))
      .map((l) => {
        const own = l.track.map(([lng, lat]): [number, number] => [lng, lat]);
        const main = l.id === MAIN_LINE_ID && mainTrack && mainTrack.length > own.length ? mainTrack : own;
        return {
          type: 'Feature',
          properties: { line: l.id, faded: lineId !== null && l.id !== lineId },
          geometry: { type: 'LineString', coordinates: trackCoordinates(main, l.stations) },
        };
      }),
  };
}

export type TrainProps = { key: string; code: string; status: RunStatus; tone: Tone; selected: boolean };

/** The trains, the selected one last, on top. */
export function trainsGeoJson(trains: readonly PlacedTrain[], selectedKey: string | null): Geo<TrainProps> {
  const selected = (t: PlacedTrain) => t.key === selectedKey;
  return {
    type: 'FeatureCollection',
    features: [...trains.filter((t) => !selected(t)), ...trains.filter(selected)].map((t) => ({
      type: 'Feature',
      properties: { key: t.key, code: t.run.trainCode, status: t.run.status, tone: statusTone(t.run.status, t.run.basis), selected: selected(t) },
      geometry: { type: 'Point', coordinates: [t.lng, t.lat] },
    })),
  };
}

export type IncidentProps = { id: string; kind: IncidentKind; stage: IncidentStage; selected: boolean };

export function incidentsGeoJson(incidents: readonly IncidentSummaryDto[], selectedId: string | null): Geo<IncidentProps> {
  return {
    type: 'FeatureCollection',
    features: incidents.map((i) => ({
      type: 'Feature',
      properties: { id: i.id, kind: i.kind, stage: i.stage, selected: i.id === selectedId },
      geometry: { type: 'Point', coordinates: [i.lng, i.lat] },
    })),
  };
}
