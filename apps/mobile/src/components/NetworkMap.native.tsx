import { Camera, type CameraRef, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useRef } from 'react';
import { StyleSheet } from 'react-native';
import { useTheme } from '../design/theme';
import { boundsFor } from '../lib/map-geometry';
import { LABEL_FONT, lineGeoJson, rasterStyle, stationsGeoJson } from '../lib/maplibre-style';
import { resolveTiles } from '../lib/tiles';
import type { NetworkMapProps } from './NetworkMap.types';

// Same tile source as the web map; no API key needed.
const tiles = resolveTiles(process.env.EXPO_PUBLIC_TILE_URL, process.env.EXPO_PUBLIC_TILE_ATTRIBUTION);

export default function NetworkMap({ line, region, selectedCode, onSelect, lang }: NetworkMapProps) {
  const { colors, scheme } = useTheme();
  const style = useMemo(() => rasterStyle(tiles, scheme), [scheme]);
  const track = useMemo(() => lineGeoJson(line), [line]);
  const stations = useMemo(() => stationsGeoJson(line, lang, selectedCode), [line, lang, selectedCode]);
  const camera = useRef<CameraRef>(null);
  // Imperative, so a new region object with the same bounds (re-focus after a pan) still moves the map.
  useEffect(() => {
    camera.current?.fitBounds(boundsFor(region), { duration: 800 });
  }, [region]);

  return (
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
    </Map>
  );
}
