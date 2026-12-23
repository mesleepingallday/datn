import { Camera, type CameraRef, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { useReduceMotion } from '../hooks/useReduceMotion';
import { boundsFor, FIT_PADDING } from '../lib/map-geometry';
import { layersBySource } from '../lib/map/app-layers';
import { APP_SOURCES, type AppSource } from '../lib/map/geojson';
import { MapControls } from './map/MapControls';
import { MapCredits } from './map/MapCredits';
import { useMapLayers } from './map/useMapLayers';
import type { NetworkMapProps } from './NetworkMap.types';

type Pressed = Record<string, unknown> | null | undefined;

export default function NetworkMap(props: NetworkMapProps) {
  const { region, onSelect, onSelectTrain, onSelectIncident } = props;
  const { base, setBase, style, layers, credits, data } = useMapLayers(props);
  const groups = useMemo(() => layersBySource(layers), [layers]);
  const reduceMotion = useReduceMotion();
  const camera = useRef<CameraRef>(null);
  // Imperative, so a new region object with the same bounds (re-focus after a pan) still moves the map.
  // The latest preference is read when the region changes; it must not move the map by itself.
  const duration = useRef(800);
  duration.current = reduceMotion ? 0 : 800;
  useEffect(() => {
    camera.current?.fitBounds(boundsFor(region), { duration: duration.current, padding: FIT_PADDING });
  }, [region]);

  const selectStation = (p: Pressed) => typeof p?.code === 'string' && onSelect(p.code);
  const press: Partial<Record<AppSource, (p: Pressed) => void>> = {
    [APP_SOURCES.stations]: selectStation,
    [APP_SOURCES.stationLabels]: selectStation,
    [APP_SOURCES.incidents]: (p) => typeof p?.id === 'string' && onSelectIncident?.(p.id),
    [APP_SOURCES.trains]: (p) => typeof p?.key === 'string' && onSelectTrain?.(p.key),
  };

  return (
    <View style={StyleSheet.absoluteFill}>
      <Map style={StyleSheet.absoluteFill} mapStyle={style} logo={false} attribution={false} onPress={() => onSelect(null)}>
        <Camera ref={camera} initialViewState={{ bounds: boundsFor(region), padding: FIT_PADDING }} />
        {groups.map(({ source, layers: own }) => {
          const onPress = press[source];
          return (
            <GeoJSONSource
              key={source}
              id={source}
              data={data[source]}
              onPress={
                onPress &&
                ((e) => {
                  // Keep the map's own onPress (which clears the selection) from firing too.
                  e.stopPropagation();
                  onPress(e.nativeEvent.features[0]?.properties);
                })
              }
            >
              {own.map((layer) => (
                <Layer key={layer.id} {...layer} />
              ))}
            </GeoJSONSource>
          );
        })}
      </Map>
      <MapCredits credits={credits} />
      <MapControls base={base} onBase={setBase} />
    </View>
  );
}
