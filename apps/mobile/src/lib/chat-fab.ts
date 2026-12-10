/** Space between the floating chat button and whatever it sits on (tab bar or safe area). */
export const FAB_GAP = 16;

/**
 * Routes without the floating chat button: Home has its own way to ask, the Assistant tab is the
 * chat itself, and onboarding and the station picker are focused tasks.
 */
const HIDDEN = new Set(['/', '/assistant', '/pick-station']);
const HIDDEN_SECTIONS = ['/onboarding'];

/** Whether the floating chat button shows on `pathname` (from `usePathname()`). */
export function fabVisibleFor(pathname: string): boolean {
  const path = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  if (HIDDEN.has(path)) return false;
  return !HIDDEN_SECTIONS.some((section) => path === section || path.startsWith(`${section}/`));
}

/**
 * The button's distance from the bottom of the window.
 * - `onTabRoute`: the focused route is inside the tab navigator.
 * - `tabBarHeight`: what React Navigation gives tab screens; it includes the bottom inset, and
 *   it is 0 when the bar is not at the bottom (a sidebar).
 */
export function fabBottom(o: { onTabRoute: boolean; tabBarHeight: number; insetBottom: number }): number {
  const below = o.onTabRoute ? Math.max(o.tabBarHeight, o.insetBottom) : o.insetBottom;
  return below + FAB_GAP;
}
