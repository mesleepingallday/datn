import 'leaflet/dist/leaflet.css';
import type { LatLngBoundsExpression } from 'leaflet';
import { useEffect } from 'react';
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap, useMapEvent, ZoomControl } from 'react-leaflet';
import { useTheme } from '../design/theme';
import { runKey } from '@vr/core';
import { localName } from '../lib/i18n';
import { statusTone } from '../lib/live-format';
import { incidentFill, toneFill, trackCoordinates } from '../lib/map-live';
import type { Region } from '../lib/map-geometry';
import { DARK_RASTER_PAINT } from '../lib/maplibre-style';
import { resolveTiles } from '../lib/tiles';
import type { NetworkMapProps } from './NetworkMap.types';

// Read once at build time; Expo inlines EXPO_PUBLIC_* only for static `process.env.NAME` access.
const tiles = resolveTiles(process.env.EXPO_PUBLIC_TILE_URL, process.env.EXPO_PUBLIC_TILE_ATTRIBUTION);

// The same dimming as the native dark raster paint, as a CSS filter on the tile images.
const DARK_TILE_FILTER = `brightness(${DARK_RASTER_PAINT['raster-brightness-max']}) saturate(${1 + DARK_RASTER_PAINT['raster-saturation']})`;

function boundsOf(r: Region): LatLngBoundsExpression {
  return [
    [r.latitude - r.latitudeDelta / 2, r.longitude - r.longitudeDelta / 2],
    [r.latitude + r.latitudeDelta / 2, r.longitude + r.longitudeDelta / 2],
  ];
}

/** MapContainer props are fixed after mount, so later region changes (a new object each time) are applied here. */
function FitRegion({ region }: { region: Region }) {
  const map = useMap();
  useEffect(() => {
    map.fitBounds(boundsOf(region));
  }, [map, region]);
  return null;
}

/** Dims the tile pane in dark mode (TileLayer takes no style of its own). */
function TileTone({ dark }: { dark: boolean }) {
  const map = useMap();
  useEffect(() => {
    const pane = map.getPane('tilePane');
    if (pane) pane.style.filter = dark ? DARK_TILE_FILTER : '';
  }, [map, dark]);
  return null;
}

/**
 * Leaflet's zoom buttons and attribution are white by default; give them the theme's surface and
 * ink so they do not glare on the dark map. Scoped to this map's container.
 */
function ControlTone() {
  const map = useMap();
  const { colors } = useTheme();
  useEffect(() => {
    const el = map.getContainer();
    const style = document.createElement('style');
    el.dataset.vrMap = '1';
    style.textContent = `
      [data-vr-map] .leaflet-bar { border-color: ${colors.hairline}; }
      [data-vr-map] .leaflet-bar a { background: ${colors.surface}; color: ${colors.ink}; border-bottom-color: ${colors.hairline}; }
      [data-vr-map] .leaflet-bar a:hover { background: ${colors.surface2}; }
      [data-vr-map] .leaflet-control-attribution { background: ${colors.surface}cc; color: ${colors.ink2}; }
      [data-vr-map] .leaflet-control-attribution a { color: ${colors.go}; }
    `;
    document.head.appendChild(style);
    return () => style.remove();
  }, [map, colors]);
  return null;
}

function MapClick({ onClick }: { onClick: () => void }) {
  useMapEvent('click', onClick);
  return null;
}

export default function NetworkMap({
  line,
  region,
  selectedCode,
  onSelect,
  lang,
  track,
  trains = [],
  incidents = [],
  selectedTrainKey = null,
  selectedIncidentId = null,
  onSelectTrain,
  onSelectIncident,
}: NetworkMapProps) {
  const { colors, scheme } = useTheme();
  return (
    <MapContainer bounds={boundsOf(region)} zoomControl={false} style={{ height: '100%', width: '100%', backgroundColor: colors.canvas }}>
      <TileLayer url={tiles.url} attribution={tiles.attribution} />
      {/* Top right: the selected-station panel sits at the top left on wide web. */}
      <ZoomControl position="topright" />
      <TileTone dark={scheme === 'dark'} />
      <ControlTone />
      <FitRegion region={region} />
      <MapClick onClick={() => onSelect(null)} />
      <Polyline positions={trackCoordinates(track, line).map(([lng, lat]): [number, number] => [lat, lng])} pathOptions={{ color: colors.go, weight: 4 }} />
      {line.map((s) => {
        const selected = s.code === selectedCode;
        return (
          <CircleMarker
            key={s.code}
            center={[s.lat, s.lng]}
            radius={selected ? 10 : 6}
            bubblingMouseEvents={false}
            pathOptions={{
              color: selected ? colors.surface : colors.go,
              fillColor: selected ? colors.go : colors.surface,
              fillOpacity: 1,
              weight: selected ? 3 : 2,
            }}
            eventHandlers={{ click: () => onSelect(s.code) }}
          >
            <Tooltip>{localName(s, lang)}</Tooltip>
          </CircleMarker>
        );
      })}
      {incidents.map((i) => (
        <CircleMarker
          key={i.id}
          center={[i.lat, i.lng]}
          radius={i.id === selectedIncidentId ? 13 : 10}
          bubblingMouseEvents={false}
          pathOptions={{ color: colors.surface, fillColor: incidentFill(colors), fillOpacity: 1, weight: 3 }}
          eventHandlers={{ click: () => onSelectIncident?.(i.id) }}
        />
      ))}
      {trains.map((r) => {
        const key = runKey(r.trainCode, r.serviceDate);
        return (
          <CircleMarker
            key={key}
            center={[r.lat, r.lng]}
            radius={key === selectedTrainKey ? 11 : 8}
            bubblingMouseEvents={false}
            pathOptions={{ color: colors.surface, fillColor: toneFill(statusTone(r.status, r.basis), colors), fillOpacity: 1, weight: 3 }}
            eventHandlers={{ click: () => onSelectTrain?.(key) }}
          />
        );
      })}
    </MapContainer>
  );
}
