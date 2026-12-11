import type { NetworkStation } from '@vr/core';
import type { Lang } from '../lib/i18n';
import type { Region } from '../lib/map-geometry';

/**
 * Props shared by NetworkMap.native.tsx (MapLibre) and NetworkMap.web.tsx (leaflet). Colours come
 * from the theme inside each implementation, not from props.
 *
 * Extensible: later layers (M4's `track`, `trains`, `incidents`) are added as optional props
 * here, so the existing callers keep compiling.
 */
export type NetworkMapProps = {
  /** Stations in north-to-south line order; the line is drawn through them in this order. */
  line: NetworkStation[];
  /** The area to show; the map moves when this changes. */
  region: Region;
  selectedCode: string | null;
  /** A station code when its marker is pressed, null when the map itself is pressed. */
  onSelect(code: string | null): void;
  lang: Lang;
};
