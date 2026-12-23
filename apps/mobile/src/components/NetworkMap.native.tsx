import { Camera, type CameraRef, GeoJSONSource, Layer, type LngLat, Map } from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { useReduceMotion } from '../hooks/useReduceMotion';
import { boundsFor, FIT_PADDING } from '../lib/map-geometry';
import { layersBySource } from '../lib/map/app-layers';
import { APP_SOURCES, type AppSource } from '../lib/map/geojson';
import { selectionAt } from '../lib/map/hit';
import { MapControls } from './map/MapControls';
import { MapCredits } from './map/MapCredits';
import { useMapLayers } from './map/useMapLayers';
import type { NetworkMapProps } from './NetworkMap.types';

export default function NetworkMap(props: NetworkMapProps) {
  const { region, onSelect } = props;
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

  // The library takes the topmost source in reach of the press; of its features the nearest is meant.
  const press = (source: AppSource, [lng, lat]: LngLat, features: GeoJSON.Feature[]) => {
    const hits = features.flatMap((f) =>
      f.geometry.type === 'Point' ? [{ x: f.geometry.coordinates[0]!, y: f.geometry.coordinates[1]!, source, properties: f.properties }] : [],
    );
    onSelect(selectionAt({ x: lng, y: lat }, hits));
  };

  return (
    <View style={StyleSheet.absoluteFill}>
      <Map style={StyleSheet.absoluteFill} mapStyle={style} logo={false} attribution={false} onPress={() => onSelect(null)}>
        <Camera ref={camera} initialViewState={{ bounds: boundsFor(region), padding: FIT_PADDING }} />
        {groups.map(({ source, layers: own }) => (
          <GeoJSONSource
            key={source}
            id={source}
            data={data[source]}
            onPress={
              source === APP_SOURCES.track
                ? undefined
                : (e) => {
                    // Keep the map's own onPress (which clears the selection) from firing too.
                    e.stopPropagation();
                    press(source, e.nativeEvent.lngLat, e.nativeEvent.features);
                  }
            }
          >
            {own.map((layer) => (
              <Layer key={layer.id} {...layer} />
            ))}
          </GeoJSONSource>
        ))}
      </Map>
      <MapCredits {...credits} />
      <MapControls base={base} onBase={setBase} />
    </View>
  );
}
