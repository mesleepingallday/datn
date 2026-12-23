import { useMemo } from 'react';
import { useTheme } from '../../design/theme';
import { trackCoordinates } from '../../lib/map-live';
import { appLayers } from '../../lib/map/app-layers';
import { baseCredits, baseStyle, isOnDark, shortCredit } from '../../lib/map/base-style';
import { APP_SOURCES, incidentsGeoJson, stationsGeoJson, trackGeoJson, trainsGeoJson, type AppData } from '../../lib/map/geojson';
import { useBaseMap } from '../../state/map-base';
import type { NetworkMapProps } from '../NetworkMap.types';

// Read at build time; Expo inlines EXPO_PUBLIC_* only for static `process.env.NAME` access.
const arcgisKey = process.env.EXPO_PUBLIC_ARCGIS_API_KEY;

const NO_RUNS: NonNullable<NetworkMapProps['trains']> = [];
const NO_INCIDENTS: NonNullable<NetworkMapProps['incidents']> = [];

/** Everything both renderers draw: the base style, the app's data and layers, and the credits. */
export function useMapLayers({
  line,
  lang,
  track: osmTrack,
  trains = NO_RUNS,
  incidents = NO_INCIDENTS,
  selectedCode,
  selectedTrainKey = null,
  selectedIncidentId = null,
}: NetworkMapProps) {
  const { colors, scheme } = useTheme();
  const [base, setBase] = useBaseMap();
  const style = useMemo(() => baseStyle({ base, scheme, lang, arcgisKey }), [base, scheme, lang]);
  const layers = useMemo(() => appLayers(colors, isOnDark(base, scheme)), [colors, base, scheme]);
  const credits = useMemo(() => ({ short: shortCredit(base, arcgisKey), all: baseCredits(base, arcgisKey) }), [base]);

  // The OSM polyline when the server has it, else straight lines between stations.
  const track = useMemo(() => trackGeoJson(trackCoordinates(osmTrack, line)), [osmTrack, line]);
  const stations = useMemo(() => stationsGeoJson(line, lang, selectedCode), [line, lang, selectedCode]);
  const pins = useMemo(() => incidentsGeoJson(incidents, selectedIncidentId), [incidents, selectedIncidentId]);
  const dots = useMemo(() => trainsGeoJson(trains, selectedTrainKey), [trains, selectedTrainKey]);
  const data = useMemo<AppData>(
    () => ({
      [APP_SOURCES.track]: track,
      [APP_SOURCES.stations]: stations,
      [APP_SOURCES.stationLabels]: stations,
      [APP_SOURCES.incidents]: pins,
      [APP_SOURCES.trains]: dots,
    }),
    [track, stations, pins, dots],
  );
  return { base, setBase, style, layers, credits, data };
}
