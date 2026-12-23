import { useMemo } from 'react';
import { useTheme } from '../../design/theme';
import { appLayers } from '../../lib/map/app-layers';
import { baseCredits, baseStyle, isOnDark, shortCredit } from '../../lib/map/base-style';
import { APP_SOURCES, incidentsGeoJson, stationsGeoJson, tracksGeoJson, trainsGeoJson, type AppData } from '../../lib/map/geojson';
import type { MapSelection } from '../../lib/map/map-state';
import { useBaseMap } from '../../state/map-base';
import type { NetworkMapProps } from '../NetworkMap.types';

// Read at build time; Expo inlines EXPO_PUBLIC_* only for static `process.env.NAME` access.
const arcgisKey = process.env.EXPO_PUBLIC_ARCGIS_API_KEY;

const NO_INCIDENTS: NonNullable<NetworkMapProps['incidents']> = [];

/** Everything both renderers draw: the base style, the app's data and layers, and the credits. */
export function useMapLayers({ lines, lineId, mainTrack, lang, trains, incidents = NO_INCIDENTS, selected }: NetworkMapProps) {
  const { colors, scheme } = useTheme();
  const [base, setBase] = useBaseMap();
  const style = useMemo(() => baseStyle({ base, scheme, lang, arcgisKey }), [base, scheme, lang]);
  const layers = useMemo(() => appLayers(colors, isOnDark(base, scheme)), [colors, base, scheme]);
  const credits = useMemo(() => ({ short: shortCredit(base, arcgisKey), all: baseCredits(base, arcgisKey) }), [base]);

  const idOf = (kind: MapSelection['kind']) => (selected?.kind === kind ? selected.id : null);
  const [stationCode, incidentId, trainKey] = [idOf('station'), idOf('incident'), idOf('train')];
  // One memo per source: a train that moves leaves the others as they are.
  const track = useMemo(() => tracksGeoJson(lines, lineId, mainTrack), [lines, lineId, mainTrack]);
  const stations = useMemo(() => stationsGeoJson(lines, lineId, lang, stationCode), [lines, lineId, lang, stationCode]);
  const pins = useMemo(() => incidentsGeoJson(incidents, incidentId), [incidents, incidentId]);
  const dots = useMemo(() => trainsGeoJson(trains, trainKey), [trains, trainKey]);
  const data = useMemo<AppData>(
    () => ({
      [APP_SOURCES.track]: track,
      [APP_SOURCES.stations]: stations,
      [APP_SOURCES.stationLabels]: stations,
      [APP_SOURCES.incidents]: pins,
      [APP_SOURCES.trains]: dots,
      [APP_SOURCES.trainLabels]: dots,
      [APP_SOURCES.endLabels]: stations,
      [APP_SOURCES.trainRoom]: dots,
    }),
    [track, stations, pins, dots],
  );
  return { base, setBase, style, layers, credits, data };
}
