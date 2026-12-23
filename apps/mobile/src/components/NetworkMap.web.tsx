import 'maplibre-gl/dist/maplibre-gl.css';
import {
  getVersion,
  GPUInitializationError,
  Map as GlMap,
  setWorkerUrl,
  type GeoJSONSource,
  type PointLike,
  type StyleSpecification,
} from 'maplibre-gl';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useTheme } from '../design/theme';
import { useReduceMotion } from '../hooks/useReduceMotion';
import { boundsFor, FIT_PADDING } from '../lib/map-geometry';
import { withApp } from '../lib/map/app-layers';
import { APP_SOURCES, type AppData } from '../lib/map/geojson';
import { nearestHit } from '../lib/map/hit';
import { MapControls } from './map/MapControls';
import { MapCredits } from './map/MapCredits';
import { useMapLayers } from './map/useMapLayers';
import { Text } from './ui/text';
import type { NetworkMapProps } from './NetworkMap.types';

// Metro cannot bundle the worker; metro.config.cjs copies it to public/.
setWorkerUrl(`${process.env.EXPO_BASE_URL ?? ''}/maplibre-gl-worker.mjs?v=${getVersion()}`);

/** Imagery is stretched past its last level; closer than this there is nothing more to see. */
const MAX_ZOOM = 18;
const PRESSABLE = ['app-train-dots', 'app-incident-pins', 'app-station-dots', 'app-station-labels'];

/** How far from a dot a press still counts: a 44 px target for fingers, close for a mouse. */
const reach = () => (window.matchMedia('(pointer: coarse)').matches ? 22 : 4);

function hitAt(map: GlMap, point: { x: number; y: number }) {
  const r = reach();
  const box: [PointLike, PointLike] = [[point.x - r, point.y - r], [point.x + r, point.y + r]];
  // None of them exist for a moment while the base map changes.
  const layers = PRESSABLE.filter((id) => map.getLayer(id));
  if (layers.length === 0) return undefined;
  const hits = map.queryRenderedFeatures(box, { layers }).flatMap((f) => {
    if (f.geometry.type !== 'Point') return [];
    const { x, y } = map.project(f.geometry.coordinates as [number, number]);
    return [{ x, y, source: f.source, properties: f.properties }];
  });
  return nearestHit(point, hits);
}

function push(map: GlMap, id: keyof AppData, data: AppData) {
  // A source is missing while a new style loads; `style.load` pushes everything again.
  map.getSource<GeoJSONSource>(id)?.setData(data[id]).catch(() => {});
}

export default function NetworkMap(props: NetworkMapProps) {
  const { region } = props;
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { base, setBase, style, layers, credits, data } = useMapLayers(props);
  const animate = !useReduceMotion();
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<GlMap | null>(null);
  const [failed, setFailed] = useState(false);

  // What the map's own listeners need, always the latest.
  const latest = useRef({ props, data, animate });
  useLayoutEffect(() => {
    latest.current = { props, data, animate };
  });

  // The style and region the map already shows, so the effects below skip their first run.
  const shown = useRef({ style, layers, region });
  useEffect(() => {
    let m: GlMap;
    try {
      m = new GlMap({
        container: box.current!,
        style: withApp(shown.current.style, latest.current.data, shown.current.layers) as StyleSpecification,
        bounds: boundsFor(shown.current.region),
        fitBoundsOptions: { padding: FIT_PADDING },
        maxZoom: MAX_ZOOM,
        attributionControl: false,
        dragRotate: false,
        touchPitch: false,
      });
    } catch (e) {
      if (!(e instanceof GPUInitializationError)) throw e;
      setFailed(true);
      return;
    }
    map.current = m;
    m.touchZoomRotate.disableRotation();
    m.keyboard.disableRotation();
    m.on('style.load', () => {
      for (const id of Object.values(APP_SOURCES)) push(m, id, latest.current.data);
    });
    m.on('moveend', () => {
      zoomTarget.current = null;
    });
    m.on('click', (e) => {
      const { onSelect, onSelectTrain, onSelectIncident } = latest.current.props;
      const hit = hitAt(m, e.point);
      if (!hit) onSelect(null);
      else if (hit.source === APP_SOURCES.trains) onSelectTrain?.(String(hit.properties.key));
      else if (hit.source === APP_SOURCES.incidents) onSelectIncident?.(String(hit.properties.id));
      else onSelect(String(hit.properties.code));
    });
    m.on('mousemove', (e) => {
      m.getCanvas().style.cursor = hitAt(m, e.point) ? 'pointer' : '';
    });
    return () => {
      map.current = null;
      m.remove();
    };
    // Once: later changes reach the map through the effects below.
  }, []);

  // A new base map, scheme or language: the camera stays, and the new style carries the app's layers.
  useEffect(() => {
    if (shown.current.style === style && shown.current.layers === layers) return;
    shown.current = { ...shown.current, style, layers };
    map.current?.setStyle(withApp(style, latest.current.data, layers) as StyleSpecification, { diff: false });
  }, [style, layers]);

  // One effect per source, so a train that moves does not send the stations again.
  const pushed = useRef(data);
  useEffect(() => {
    const before = pushed.current;
    pushed.current = data;
    if (!map.current) return;
    for (const id of Object.values(APP_SOURCES)) if (before[id] !== data[id]) push(map.current, id, data);
  }, [data]);

  // The canvas is what a screen reader meets; its name follows the language.
  useEffect(() => {
    map.current?.getCanvas().setAttribute('aria-label', t('map.title'));
  }, [t]);

  // Quick clicks add up: the next step counts from where the running zoom is going.
  const zoomTarget = useRef<number | null>(null);
  const zoomBy = (by: 1 | -1) => {
    const m = map.current;
    if (!m) return;
    const target = Math.min(m.getMaxZoom(), Math.max(m.getMinZoom(), (zoomTarget.current ?? m.getZoom()) + by));
    // Starting a zoom ends the running one, whose `moveend` clears the target: set it after.
    m.zoomTo(target, { animate });
    zoomTarget.current = m.isMoving() ? target : null;
  };

  useEffect(() => {
    if (shown.current.region === region) return;
    shown.current = { ...shown.current, region };
    map.current?.fitBounds(boundsFor(region), { animate: latest.current.animate, duration: 800, padding: FIT_PADDING });
  }, [region]);

  if (failed)
    return (
      <View className="flex-1 items-center justify-center p-6">
        <Text className="text-center text-ink-2">{t('map.unavailable')}</Text>
      </View>
    );
  return (
    <View className="flex-1">
      <div ref={box} style={{ position: 'absolute', inset: 0, backgroundColor: colors.canvas }} />
      <MapCredits {...credits} />
      <MapControls
        base={base}
        onBase={setBase}
        onZoom={zoomBy}
      />
    </View>
  );
}
