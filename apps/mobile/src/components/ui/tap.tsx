import * as React from 'react';
import { Pressable, type PressableProps } from 'react-native';
import { cn } from '../../lib/utils';

/**
 * Where the web keyboard-focus ring sits: around the element, or just inside its edge for rows
 * in a clipped (`overflow-hidden`) group, where an outer ring would be cut off.
 */
type FocusRing = 'outside' | 'inside';

// The style is an arbitrary property because `cn()` (tailwind-merge v3) reads a bare `outline`
// as a width and drops it next to `outline-2`.
const RING: Record<FocusRing, string> = {
  outside:
    'web:focus-visible:[outline-style:solid] web:focus-visible:outline-2 web:focus-visible:outline-offset-2 web:focus-visible:outline-go',
  inside:
    'web:focus-visible:[outline-style:solid] web:focus-visible:outline-2 web:focus-visible:-outline-offset-2 web:focus-visible:outline-go',
};

type TapProps = PressableProps & {
  className?: string;
  /** Web focus ring placement; default `outside`. */
  ring?: FocusRing;
};

/**
 * The one pressable everything interactive is built on. Adds, on web, a pointer cursor, a `go`
 * focus ring on keyboard focus (`:focus-visible`) and a short colour transition for hover
 * states; callers add the hover and pressed looks (`web:hover:bg-…`, `active:…`).
 * Give it an `accessibilityRole` and a label when it has no text of its own, and keep the target
 * at least 48 dp (min-h-12, or `hitSlop` around a smaller visual).
 */
function Tap({ className, ring = 'outside', disabled, accessibilityState, ...props }: TapProps) {
  return (
    <Pressable
      className={cn(
        'web:transition-colors web:duration-150 web:motion-reduce:transition-none',
        disabled ? 'web:cursor-default' : 'web:cursor-pointer',
        RING[ring],
        className,
      )}
      disabled={disabled}
      accessibilityState={{ ...accessibilityState, disabled: disabled ?? accessibilityState?.disabled }}
      {...props}
    />
  );
}

export { Tap };
export type { FocusRing, TapProps };
