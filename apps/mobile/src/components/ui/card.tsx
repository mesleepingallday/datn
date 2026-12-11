import { View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import { cn } from '../../lib/utils';
import { hairlineBorder } from './divider';
import { Tap, type TapProps } from './tap';

type CardVariant = 'surface' | 'inset';

const LOOK: Record<CardVariant, { box: string; press: string }> = {
  /** A surface on the canvas, edged by a hairline. */
  surface: { box: 'rounded-card border-hairline bg-surface p-4', press: 'web:hover:bg-surface-2 active:bg-surface-2' },
  /** A surface-2 fill with no edge, for a block inside a surface (a sheet, another card). */
  inset: { box: 'rounded-card bg-surface-2 p-4', press: 'web:hover:bg-hairline active:bg-hairline' },
};

type CardProps = Omit<ViewProps, 'style'> & {
  variant?: CardVariant;
  className?: string;
  style?: StyleProp<ViewStyle>;
  /** Makes the whole card one control (hover, pressed and focus states); give it a label. */
  onPress?: TapProps['onPress'];
  accessibilityRole?: TapProps['accessibilityRole'];
  disabled?: boolean;
};

/**
 * A card: card radius (20), 16 padding (className `p-*` replaces it), flat. Pressable when given
 * `onPress`. The radius is fixed by the hierarchy; don't override it with className.
 */
function Card({ variant = 'surface', className, style, onPress, accessibilityRole, disabled, children, ...props }: CardProps) {
  const look = LOOK[variant];
  const edge = variant === 'surface' ? hairlineBorder : null;
  if (onPress) {
    return (
      <Tap
        className={cn(look.box, look.press, disabled && 'opacity-40', className)}
        style={[edge, style]}
        onPress={onPress}
        disabled={disabled}
        accessibilityRole={accessibilityRole ?? 'button'}
        {...props}
      >
        {children}
      </Tap>
    );
  }
  return (
    <View className={cn(look.box, className)} style={[edge, style]} {...props}>
      {children}
    </View>
  );
}

export { Card };
export type { CardProps, CardVariant };
