import type { LayoutChangeEvent } from 'react-native';

/** Passes on a measured height, whole, so that a fraction of a pixel does not count as a change. */
export const heightOf = (use: (px: number) => void) => (e: LayoutChangeEvent) => use(Math.round(e.nativeEvent.layout.height));
