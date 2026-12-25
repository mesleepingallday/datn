import type { IncidentSummaryDto, NetworkLineDto } from '@vr/core';
import type { Lang } from '../lib/i18n';
import type { MapRoom, MapView } from '../lib/map/camera';
import type { MapSelection } from '../lib/map/map-state';
import type { PlacedTrain } from '../lib/map/positions';

/**
 * Props shared by NetworkMap.native.tsx (MapLibre React Native) and NetworkMap.web.tsx (MapLibre
 * GL JS). What they draw comes from lib/map; colours come from the theme, not from props.
 *
 * `trains` changes every second. The others must keep their identity, or their sources are sent again.
 */
export type NetworkMapProps = {
  lines: readonly NetworkLineDto[];
  /** The chosen line: drawn strong, and only its stations. Null for every line alike. */
  lineId: string | null;
  /** The `track` of `/network`, see `tracksGeoJson`. */
  mainTrack?: [number, number][];
  /** What to show; the map moves when this changes. */
  view: MapView;
  /** What of the map is not covered. */
  room: MapRoom;
  /** The train to keep in the middle, where it is now; null for none. */
  follow: PlacedTrain | null;
  /** The user has dragged the map away from the followed train. */
  onPan(): void;
  lang: Lang;
  /** The trains to draw, as dots coloured by status with their codes. */
  trains: readonly PlacedTrain[];
  /** Active incidents, drawn as pins. */
  incidents?: readonly IncidentSummaryDto[];
  selected: MapSelection | null;
  /** What was pressed; null when the map itself is. */
  onSelect(selected: MapSelection | null): void;
};
