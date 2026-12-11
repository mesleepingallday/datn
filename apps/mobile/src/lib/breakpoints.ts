/**
 * Window-size classes for the responsive layout. Pure: no react-native import (the hook is
 * `src/hooks/useBreakpoint.ts`).
 * - compact (< 768): phones; bottom tabs, one column.
 * - medium (768–1023): tablets and narrow web windows; bottom tabs, content capped at 720.
 * - expanded (≥ 1024): wide web; a left sidebar instead of the tab bar, Home in two columns.
 */
export type Breakpoint = 'compact' | 'medium' | 'expanded';

/** The narrowest window width (dp / CSS px) of each size class above compact. */
export const MEDIUM_MIN_WIDTH = 768;
export const EXPANDED_MIN_WIDTH = 1024;

/**
 * The widest a screen's content gets, padding included: lists and details, then wide layouts
 * (Home's two columns). `Content` in `components/ui/screen.tsx` uses the same numbers as classes.
 */
export const CONTENT_MAX_WIDTH = 720;
export const WIDE_CONTENT_MAX_WIDTH = 1040;

const ORDER: Record<Breakpoint, number> = { compact: 0, medium: 1, expanded: 2 };

/** The size class of a window `width` wide. Anything unusable (NaN, negative) counts as compact. */
export function breakpointFor(width: number): Breakpoint {
  if (!(width >= MEDIUM_MIN_WIDTH)) return 'compact';
  return width < EXPANDED_MIN_WIDTH ? 'medium' : 'expanded';
}

/** True when `bp` is `min` or wider: `atLeast(bp, 'medium')` is "not a phone". */
export function atLeast(bp: Breakpoint, min: Breakpoint): boolean {
  return ORDER[bp] >= ORDER[min];
}
