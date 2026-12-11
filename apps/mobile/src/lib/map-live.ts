import type { Palette } from '../design/tokens';
import type { Tone } from './live-format';

/** The palette colour for a status tone, for map layers that cannot take className. */
export function toneFill(tone: Tone, colors: Palette): string {
  switch (tone) {
    case 'ok':
      return colors.go;
    case 'warn':
      return colors.warn;
    case 'danger':
      return colors.danger;
    case 'muted':
      return colors.ink2;
  }
}

export function incidentFill(colors: Palette): string {
  return colors.danger;
}

/** [lng, lat] pairs for the `track` source: the OSM track when usable, else straight lines between stations. */
export function trackCoordinates(
  osm: [number, number][] | undefined,
  line: { lat: number; lng: number }[],
): [number, number][] {
  if (osm && osm.length >= 2) return osm;
  return line.map((s): [number, number] => [s.lng, s.lat]);
}
