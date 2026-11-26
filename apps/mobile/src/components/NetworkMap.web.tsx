import 'leaflet/dist/leaflet.css';
import type { LatLngBoundsExpression } from 'leaflet';
import { useEffect } from 'react';
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap, useMapEvent } from 'react-leaflet';
import { localName } from '../lib/i18n';
import type { Region } from '../lib/map-geometry';
import { colors } from '../theme';
import type { NetworkMapProps } from './NetworkMap.types';

function boundsOf(r: Region): LatLngBoundsExpression {
  return [
    [r.latitude - r.latitudeDelta / 2, r.longitude - r.longitudeDelta / 2],
    [r.latitude + r.latitudeDelta / 2, r.longitude + r.longitudeDelta / 2],
  ];
}

/** MapContainer props are fixed after mount, so later region changes are applied here. */
function FitRegion({ region }: { region: Region }) {
  const map = useMap();
  useEffect(() => {
    map.fitBounds(boundsOf(region));
  }, [map, region]);
  return null;
}

function MapClick({ onClick }: { onClick: () => void }) {
  useMapEvent('click', onClick);
  return null;
}

export default function NetworkMap({ line, region, selectedCode, onSelect, lang }: NetworkMapProps) {
  return (
    <MapContainer bounds={boundsOf(region)} style={{ height: '100%', width: '100%' }}>
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      />
      <FitRegion region={region} />
      <MapClick onClick={() => onSelect(null)} />
      <Polyline
        positions={line.map((s): [number, number] => [s.lat, s.lng])}
        pathOptions={{ color: colors.primary, weight: 4 }}
      />
      {line.map((s) => {
        const selected = s.code === selectedCode;
        return (
          <CircleMarker
            key={s.code}
            center={[s.lat, s.lng]}
            radius={selected ? 10 : 6}
            bubblingMouseEvents={false}
            pathOptions={{
              color: selected ? colors.danger : colors.primary,
              fillColor: selected ? colors.danger : colors.card,
              fillOpacity: 1,
              weight: 2,
            }}
            eventHandlers={{ click: () => onSelect(s.code) }}
          >
            <Tooltip>{localName(s, lang)}</Tooltip>
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}
