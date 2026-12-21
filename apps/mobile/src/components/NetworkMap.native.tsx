import { Camera, type CameraRef, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useRef } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../design/theme';
import { boundsFor } from '../lib/map-geometry';
import { toneFill, trackCoordinates } from '../lib/map-live';
import { incidentsGeoJson, LABEL_FONT, rasterStyle, stationsGeoJson, trackGeoJson, trainsGeoJson } from '../lib/maplibre-style';
import { resolveTiles } from '../lib/tiles';
import { Text } from './ui/text';
import type { NetworkMapProps } from './NetworkMap.types';

const OSM_COPYRIGHT = 'https://www.openstreetmap.org/copyright';
const NO_RUNS: NonNullable<NetworkMapProps['trains']> = [];
const NO_INCIDENTS: NonNullable<NetworkMapProps['incidents']> = [];

// Same tile source as the web map; no API key needed.
const tiles = resolveTiles(process.env.EXPO_PUBLIC_TILE_URL, process.env.EXPO_PUBLIC_TILE_ATTRIBUTION);

export default function NetworkMap({
  line,
  region,
  selectedCode,
  onSelect,
  lang,
  track: osmTrack,
  trains = NO_RUNS,
  incidents = NO_INCIDENTS,
  selectedTrainKey = null,
  selectedIncidentId = null,
  onSelectTrain,
  onSelectIncident,
}: NetworkMapProps) {
  const { t } = useTranslation();
  const { colors, scheme } = useTheme();
  const style = useMemo(() => rasterStyle(tiles, scheme), [scheme]);
  // One `track` source: the OSM polyline when the server has it, else straight lines between stations.
  const track = useMemo(() => trackGeoJson(trackCoordinates(osmTrack, line)), [osmTrack, line]);
  const trainDots = useMemo(() => trainsGeoJson(trains, selectedTrainKey), [trains, selectedTrainKey]);
  const incidentPins = useMemo(() => incidentsGeoJson(incidents, selectedIncidentId), [incidents, selectedIncidentId]);
  const stations = useMemo(() => stationsGeoJson(line, lang, selectedCode), [line, lang, selectedCode]);
  const camera = useRef<CameraRef>(null);
  // Imperative, so a new region object with the same bounds (re-focus after a pan) still moves the map.
  useEffect(() => {
    camera.current?.fitBounds(boundsFor(region), { duration: 800 });
  }, [region]);

  return (
    <View style={StyleSheet.absoluteFill}>
    <Map style={StyleSheet.absoluteFill} mapStyle={style} logo={false} onPress={() => onSelect(null)}>
      <Camera ref={camera} initialViewState={{ bounds: boundsFor(region) }} />
      <GeoJSONSource id="track" data={track}>
        <Layer id="track-line" type="line" paint={{ 'line-color': colors.go, 'line-width': 4 }} />
      </GeoJSONSource>
      <GeoJSONSource
        id="stations"
        data={stations}
        onPress={(e) => {
          // Keep the map's own onPress (which clears the selection) from firing too.
          e.stopPropagation();
          const code = e.nativeEvent.features[0]?.properties?.code;
          if (typeof code === 'string') onSelect(code);
        }}
      >
        <Layer
          id="station-dots"
          type="circle"
          paint={{
            'circle-radius': ['case', ['get', 'selected'], 9, 6],
            'circle-color': ['case', ['get', 'selected'], colors.go, colors.surface],
            'circle-stroke-color': ['case', ['get', 'selected'], colors.surface, colors.go],
            'circle-stroke-width': ['case', ['get', 'selected'], 3, 2],
          }}
        />
        <Layer
          id="station-labels"
          type="symbol"
          minzoom={6}
          layout={{ 'text-font': LABEL_FONT, 'text-field': ['get', 'title'], 'text-size': 12, 'text-offset': [0, 1.2], 'text-anchor': 'top' }}
          paint={{ 'text-color': colors.ink, 'text-halo-color': colors.surface, 'text-halo-width': 1 }}
        />
      </GeoJSONSource>
      <GeoJSONSource
        id="incidents"
        data={incidentPins}
        onPress={(e) => {
          e.stopPropagation();
          const id = e.nativeEvent.features[0]?.properties?.id;
          if (typeof id === 'string') onSelectIncident?.(id);
        }}
      >
        <Layer
          id="incident-pins"
          type="circle"
          paint={{
            'circle-radius': ['case', ['get', 'selected'], 13, 10],
            'circle-color': colors.danger,
            'circle-stroke-color': colors.surface,
            'circle-stroke-width': 3,
          }}
        />
      </GeoJSONSource>
      <GeoJSONSource
        id="trains"
        data={trainDots}
        onPress={(e) => {
          e.stopPropagation();
          const key = e.nativeEvent.features[0]?.properties?.key;
          if (typeof key === 'string') onSelectTrain?.(key);
        }}
      >
        {/* No symbol layer: the code is in the selection card, not on the map. */}
        <Layer
          id="train-dots"
          type="circle"
          paint={{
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
          }}
        />
      </GeoJSONSource>
    </Map>
    {/* ODbL: the OSM credit stays readable on the map, not only behind the (i) button. */}
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 8, bottom: 8 }}>
      <Text
        variant="footnote"
        accessibilityRole="link"
        onPress={() => void Linking.openURL(OSM_COPYRIGHT)}
        className="rounded bg-surface px-2 py-1 text-ink-2"
      >
        {t('map.osmCredit')}
      </Text>
    </View>
    </View>
  );
}
