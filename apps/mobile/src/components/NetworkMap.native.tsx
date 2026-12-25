import { Camera, type CameraRef, GeoJSONSource, Layer, Map, type MapRef, type PressEvent, type ViewStateChangeEvent } from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View, type NativeSyntheticEvent } from 'react-native';
import { boundsFor } from '../lib/map-geometry';
import { layersBySource } from '../lib/map/app-layers';
import { centerPadding, fitPadding, PLACE_ZOOM } from '../lib/map/camera';
import { APP_SOURCES, type AppData, type AppSource } from '../lib/map/geojson';
import { FINGER_REACH, PRESSABLE, selectionAt } from '../lib/map/hit';
import { MapControls } from './map/MapControls';
import { MapCredits } from './map/MapCredits';
import { useMapCamera, type CameraDriver } from './map/useMapCamera';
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
  const { view, room, follow, onSelect } = props;
  const { base, setBase, style, layers, credits, data } = useMapLayers(props);
  const groups = useMemo(() => layersBySource(layers), [layers]);
  const cameraRef = useRef<CameraRef>(null);
  const map = useRef<MapRef>(null);
  const driver = useRef<CameraDriver>({
    fit: (bounds, padding, duration) => cameraRef.current?.fitBounds(bounds, { duration, padding }),
    fly: ({ lng, lat }, padding, duration) => {
      const go = (zoom: number) =>
        cameraRef.current?.flyTo({ center: [lng, lat], zoom: Math.max(zoom, PLACE_ZOOM), duration, padding });
      // It fails only while the map comes or goes.
      void map.current?.getZoom().then(go, () => {});
    },
    glide: ({ lng, lat }, padding, duration) =>
      cameraRef.current?.easeTo({ center: [lng, lat], duration, easing: 'linear', padding }),
  });
  const camera = useMapCamera(driver, props);
  // The library marks the moves the user makes, pan and zoom alike.
  const moved = ({ nativeEvent: e }: NativeSyntheticEvent<ViewStateChangeEvent>) => {
    if (e.userInteraction) camera.userMoved({ lng: e.center[0], lat: e.center[1], zoom: e.zoom });
  };
  const start = useRef(
    view.kind === 'fit'
      ? { bounds: boundsFor(view.region), padding: fitPadding(room) }
      : { center: [view.lng, view.lat] as [number, number], zoom: PLACE_ZOOM, padding: centerPadding(room) },
  ).current;

  // As on web, one question to the map for every layer; the sources' own presses would let the
  // topmost layer win instead of `selectionAt`.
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
        // As on the web: nothing in the app turns the map back to north.
        touchRotate={false}
        touchPitch={false}
        // It fails only while the map goes away.
        onPress={(e) => void press(e.nativeEvent).catch(() => {})}
        onRegionWillChange={moved}
        // Every frame of a move: only while there is something to stop.
        onRegionIsChanging={follow ? moved : undefined}
        onRegionDidChange={camera.moveEnded}
      >
        <Camera ref={cameraRef} initialViewState={start} />
        {groups.map(({ source, layers: own }) => (
          <GeoJSONSource key={source} id={source} data={json[source]}>
            {own.map((layer) => (
              <Layer key={layer.id} {...layer} />
            ))}
          </GeoJSONSource>
        ))}
      </Map>
      <MapCredits {...credits} />
      <MapControls base={base} onBase={setBase} room={room} />
    </View>
  );
}
