import { useEffect, useRef } from 'react';
import { StyleSheet } from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { localName } from '../lib/i18n';
import { colors } from '../theme';
import type { NetworkMapProps } from './NetworkMap.types';

export default function NetworkMap({ line, region, selectedCode, onSelect, lang }: NetworkMapProps) {
  const map = useRef<MapView>(null);
  useEffect(() => {
    map.current?.animateToRegion(region);
  }, [region]);

  return (
    <MapView
      ref={map}
      provider={PROVIDER_GOOGLE}
      style={StyleSheet.absoluteFill}
      initialRegion={region}
      onPress={() => onSelect(null)}
    >
      <Polyline
        coordinates={line.map((s) => ({ latitude: s.lat, longitude: s.lng }))}
        strokeColor={colors.primary}
        strokeWidth={4}
      />
      {line.map((s) => (
        <Marker
          key={s.code}
          identifier={s.code}
          coordinate={{ latitude: s.lat, longitude: s.lng }}
          title={localName(s, lang)}
          pinColor={s.code === selectedCode ? colors.danger : colors.primary}
          onPress={() => onSelect(s.code)}
        />
      ))}
    </MapView>
  );
}
