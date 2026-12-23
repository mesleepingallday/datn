import { Camera, type CameraRef, GeoJSONSource, Layer, Map, type MapRef, type PressEvent } from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { useReduceMotion } from '../hooks/useReduceMotion';
import { boundsFor, FIT_PADDING } from '../lib/map-geometry';
import { layersBySource } from '../lib/map/app-layers';
import { APP_SOURCES, type AppData, type AppSource } from '../lib/map/geojson';
import { FINGER_REACH, PRESSABLE, selectionAt } from '../lib/map/hit';
import { MapControls } from './map/MapControls';
import { MapCredits } from './map/MapCredits';
import { useMapLayers } from './map/useMapLayers';
import type { NetworkMapProps } from './NetworkMap.types';

const useJson = (data: GeoJSON.GeoJSON) => useMemo(() => JSON.stringify(data), [data]);

/** The sources as strings, each made again only when its own data changes. */
function useDataJson(data: AppData): Record<AppSource, string> {
  const track = useJson(data[APP_SOURCES.track]);
  // The stations' three sources share one object, as the trains' three do.
  const stations = useJson(data[APP_SOURCES.stations]);
  const incidents = useJson(data[APP_SOURCES.incidents]);
  const trains = useJson(data[APP_SOURCES.trains]);
  return {
    [APP_SOURCES.track]: track,
    [APP_SOURCES.stations]: stations,
    [APP_SOURCES.stationLabels]: stations,
    [APP_SOURCES.endLabels]: stations,
    [APP_SOURCES.incidents]: incidents,
    [APP_SOURCES.trains]: trains,
    [APP_SOURCES.trainLabels]: trains,
    [APP_SOURCES.trainRoom]: trains,
  };
}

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

  // As on web, one question to the map for every layer; the sources' own presses would let the
  // topmost layer win instead of `selectionAt`.
  const map = useRef<MapRef>(null);
  const press = async ({ point: [x, y], lngLat: [lng, lat] }: PressEvent) => {
    const r = FINGER_REACH;
    const features = await map.current?.queryRenderedFeatures([[x - r, y - r], [x + r, y + r]], { layers: PRESSABLE });
    const hits = (features ?? []).flatMap((f) =>
      f.geometry.type === 'Point' ? [{ x: f.geometry.coordinates[0]!, y: f.geometry.coordinates[1]!, properties: f.properties }] : [],
    );
    onSelect(selectionAt({ x: lng, y: lat }, hits));
  };

  // The library turns objects into strings at every render, and a train moves every second.
  const styleJson = useMemo(() => JSON.stringify(style), [style]);
  const json = useDataJson(data);

  return (
    <View style={StyleSheet.absoluteFill}>
      <Map
        ref={map}
        style={StyleSheet.absoluteFill}
        mapStyle={styleJson}
        logo={false}
        attribution={false}
        // It fails only while the map goes away.
        onPress={(e) => void press(e.nativeEvent).catch(() => {})}
      >
        <Camera ref={camera} initialViewState={{ bounds: boundsFor(region), padding: FIT_PADDING }} />
        {groups.map(({ source, layers: own }) => (
          <GeoJSONSource key={source} id={source} data={json[source]}>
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
