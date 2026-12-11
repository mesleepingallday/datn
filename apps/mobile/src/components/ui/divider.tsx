import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { cn } from '../../lib/utils';

/**
 * The hairline: one physical pixel natively, 1 px on web.
 *
 * Hairline borders in the kit: the WIDTH goes in `style` (`hairlineBorder`) and the COLOUR in
 * className (`border-hairline`). `cn()` reads `border-hairline` as a colour, so a caller's
 * `border-go` replaces only the colour and the width survives. (The class alone is not enough on
 * web either: NativeWind emits its width as `hairlineWidth()`, which browsers ignore.)
 */
const HAIRLINE = StyleSheet.hairlineWidth;
const hairlineBorder = { borderWidth: HAIRLINE } as const;

type DividerProps = {
  /** Indent from the start, e.g. to line up with row text after an icon. */
  inset?: number;
  /** A vertical rule between items in a row. */
  vertical?: boolean;
  className?: string;
  style?: StyleProp<ViewStyle>;
};

/** A hairline rule in the hairline colour. Decorative. */
function Divider({ inset = 0, vertical = false, className, style }: DividerProps) {
  return (
    <View
      className={cn('bg-hairline', vertical ? 'self-stretch' : 'w-auto', className)}
      style={[vertical ? { width: HAIRLINE } : { height: HAIRLINE, marginLeft: inset }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}

export { Divider, HAIRLINE, hairlineBorder };
export type { DividerProps };
