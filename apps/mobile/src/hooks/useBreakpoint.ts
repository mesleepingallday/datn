import { useWindowDimensions } from 'react-native';
import { breakpointFor, type Breakpoint } from '../lib/breakpoints';

/** The window's size class; updates as the window (or the web browser) is resized. */
export function useBreakpoint(): Breakpoint {
  const { width } = useWindowDimensions();
  return breakpointFor(width);
}
