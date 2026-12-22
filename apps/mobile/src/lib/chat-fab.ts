/** Space between the floating chat button and whatever it sits on (tab bar or safe area). */
export const FAB_GAP = 16;

/**
 * Routes without the floating chat button: Home has its own way to ask, the Assistant tab is the
 * chat itself, and onboarding, sign-in (`/auth`) and the station picker are focused tasks.
 */
const HIDDEN = new Set(['/', '/assistant', '/pick-station']);
const HIDDEN_SECTIONS = ['/onboarding', '/auth'];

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

/** The floating window's width on an expanded (≥ 1024) window, and its tallest. */
export const CHAT_WINDOW_WIDTH = 400;
export const CHAT_WINDOW_MAX_HEIGHT = 640;
/** The window's distance from the screen edges on a phone, and from the top. */
export const CHAT_WINDOW_MARGIN = 12;

export type ChatWindowFrame = {
  /** Distance from the right edge. */
  right: number;
  /** Distance from the left edge when the window spans the width; absent with a fixed `width`. */
  left?: number;
  width?: number;
  height: number;
};

/**
 * Where the floating chat window sits above the button (`bottom` is the window's own bottom).
 * - Expanded windows: 400 wide, min(640, room) tall, anchored bottom-right in line with the button.
 * - Otherwise: the full width less margins, at most 75% of the height.
 */
export function chatWindowFrame(o: {
  windowWidth: number;
  windowHeight: number;
  bottom: number;
  topInset: number;
  /** The button's distance from the right edge, so the window lines up with it. */
  right: number;
  expanded: boolean;
}): ChatWindowFrame {
  const room = Math.max(0, o.windowHeight - o.bottom - o.topInset - CHAT_WINDOW_MARGIN);
  if (o.expanded) {
    return {
      right: o.right,
      width: Math.min(CHAT_WINDOW_WIDTH, o.windowWidth - o.right - CHAT_WINDOW_MARGIN),
      height: Math.min(CHAT_WINDOW_MAX_HEIGHT, room),
    };
  }
  return { left: CHAT_WINDOW_MARGIN, right: CHAT_WINDOW_MARGIN, height: Math.min(o.windowHeight * 0.75, room) };
}
