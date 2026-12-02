import { Camera, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native';
import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { boundsFor } from '../lib/map-geometry';
import { lineGeoJson, rasterStyle, stationsGeoJson } from '../lib/maplibre-style';
import { resolveTiles } from '../lib/tiles';
import { colors } from '../theme';
import type { NetworkMapProps } from './NetworkMap.types';

// Same tile source as the web map; no API key needed.
const style = rasterStyle(resolveTiles(process.env.EXPO_PUBLIC_TILE_URL, process.env.EXPO_PUBLIC_TILE_ATTRIBUTION));

export default function NetworkMap({ line, region, selectedCode, onSelect, lang }: NetworkMapProps) {
  const track = useMemo(() => lineGeoJson(line), [line]);
  const stations = useMemo(() => stationsGeoJson(line, lang, selectedCode), [line, lang, selectedCode]);
  const bounds = useMemo(() => boundsFor(region), [region]);

  return (
    <Map style={StyleSheet.absoluteFill} mapStyle={style} logo={false} onPress={() => onSelect(null)}>
      <Camera initialViewState={{ bounds }} bounds={bounds} duration={800} easing="ease" />
      <GeoJSONSource id="track" data={track}>
        <Layer id="track-line" type="line" paint={{ 'line-color': colors.primary, 'line-width': 4 }} />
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
            'circle-color': ['case', ['get', 'selected'], colors.danger, colors.primary],
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': 2,
          }}
        />
        <Layer
          id="station-labels"
          type="symbol"
          minzoom={6}
          layout={{ 'text-field': ['get', 'title'], 'text-size': 12, 'text-offset': [0, 1.2], 'text-anchor': 'top' }}
          paint={{ 'text-color': '#222222', 'text-halo-color': '#ffffff', 'text-halo-width': 1 }}
        />
      </GeoJSONSource>
    </Map>
  );
}
