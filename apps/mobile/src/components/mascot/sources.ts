import type { ImageSourcePropType } from 'react-native';

/**
 * Bol's art (assets/brand/bol). The six poses are 720² and share one frame, so Bol stands in the
 * same place in each and a pose change can crossfade. `avatar` (240²) is a crop of the head and
 * cap for small sizes.
 */
export const BOL_POSES = ['base', 'wave', 'present', 'search', 'oops', 'ticket', 'avatar'] as const;

export type MascotPose = (typeof BOL_POSES)[number];

export const bolSources: Record<MascotPose, ImageSourcePropType> = {
  base: require('../../../assets/brand/bol/base.png'),
  wave: require('../../../assets/brand/bol/wave.png'),
  present: require('../../../assets/brand/bol/present.png'),
  search: require('../../../assets/brand/bol/search.png'),
  oops: require('../../../assets/brand/bol/oops.png'),
  ticket: require('../../../assets/brand/bol/ticket.png'),
  avatar: require('../../../assets/brand/bol/avatar.png'),
};

/**
 * Bol as a plain white silhouette (256²), not a pose: for one-colour uses such as the chat
 * button, tinted with `tintColor` (e.g. `colors.onGo`).
 */
export const bolGlyph: ImageSourcePropType = require('../../../assets/brand/bol/glyph.png');

/** The onboarding arch scenes (1200×1500, 4:5): day for light, night for dark. */
export const sceneSources: Record<'day' | 'night', ImageSourcePropType> = {
  day: require('../../../assets/brand/scene/day.jpg'),
  night: require('../../../assets/brand/scene/night.jpg'),
};
