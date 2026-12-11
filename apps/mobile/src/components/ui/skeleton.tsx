import { useEffect } from 'react';
import { type DimensionValue } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useTheme } from '../../design/theme';
import { useReduceMotion } from '../../hooks/useReduceMotion';

type SkeletonProps = {
  width?: DimensionValue;
  /** A placeholder for content, so a fixed height is fine here. */
  height?: number;
  /** `control` 14, `card` 20, `full` pill, or a number. */
  radius?: 'control' | 'card' | 'full' | number;
};

const RADIUS = { control: 14, card: 20, full: 999 } as const;

/**
 * A surface-2 placeholder block while content loads. It pulses gently (opacity 1 ↔ 0.55, 0.9 s)
 * unless the OS asks for less motion, then it is static. Decorative: put the loading label on
 * the container (e.g. `accessibilityLabel={t('common.loading')}`).
 */
function Skeleton({ width = '100%', height = 16, radius = 'control' }: SkeletonProps) {
  const { colors } = useTheme();
  const reduce = useReduceMotion();
  const pulse = useSharedValue(1);

  useEffect(() => {
    if (reduce) {
      cancelAnimation(pulse);
      pulse.value = 1;
      return;
    }
    pulse.value = withRepeat(withTiming(0.55, { duration: 900 }), -1, true);
    return () => cancelAnimation(pulse);
  }, [reduce, pulse]);

  const style = useAnimatedStyle(() => ({ opacity: pulse.value }));
  return (
    <Animated.View
      style={[
        { width, height, borderRadius: typeof radius === 'number' ? radius : RADIUS[radius], backgroundColor: colors.surface2 },
        style,
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}

export { Skeleton };
export type { SkeletonProps };
