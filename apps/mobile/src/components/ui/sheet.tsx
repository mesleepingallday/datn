import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { SchemeScope, useTheme } from '../../design/theme';
import { radius, shadow } from '../../design/tokens';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import { Text } from './text';

type SheetProps = {
  visible: boolean;
  /** Back button, backdrop tap. */
  onClose(): void;
  /** A headline at the top of the sheet. */
  title?: string;
  /** Widest the sheet gets (centred on wide web). Default 560. */
  maxWidth?: number;
  children: ReactNode;
};

const DURATION = 240;
const OFFSCREEN = 600;
/** Backdrop: the shadow colour (black) at this opacity. */
const SCRIM = 0.4;

/**
 * A bottom sheet: an RN Modal (transparent) with a dimmed backdrop and a surface panel that slides
 * up (sheet radius 28, the floating shadow, the bottom safe-area inset as padding). With reduce
 * motion it fades instead of sliding. Back (Android) and a backdrop tap call `onClose`; the Modal
 * stays mounted until the exit finishes.
 *
 * Theme: a Modal renders outside the screen's tree (a portal on web, a window natively), so the
 * panel re-applies the current scheme's token variables itself (works inside a SchemeScope too).
 */
function Sheet({ visible, onClose, title, maxWidth = 560, children }: SheetProps) {
  const { t } = useTranslation();
  const { scheme, colors } = useTheme();
  const reduce = useReduceMotion();
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(0);

  useEffect(() => {
    if (visible) setMounted(true);
  }, [visible]);

  useEffect(() => {
    if (!mounted) return;
    const config = { duration: reduce ? 160 : DURATION, easing: Easing.out(Easing.cubic) };
    if (visible) {
      progress.value = withTiming(1, config);
    } else {
      progress.value = withTiming(0, config, (done) => {
        if (done) scheduleOnRN(setMounted, false);
      });
    }
  }, [visible, mounted, reduce, progress]);

  const backdrop = useAnimatedStyle(() => ({ opacity: progress.value * SCRIM }));
  const panel = useAnimatedStyle(() =>
    reduce
      ? { opacity: progress.value, transform: [{ translateY: 0 }] }
      : { opacity: 1, transform: [{ translateY: (1 - progress.value) * OFFSCREEN }] },
  );

  if (!mounted) return null;

  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <SchemeScope scheme={scheme} style={styles.fill}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: shadow.shadowColor }, backdrop]}>
          <Pressable
            style={styles.fill}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
          />
        </Animated.View>
        <View style={styles.bottom} pointerEvents="box-none">
          <Animated.View
            style={[
              styles.panel,
              shadow,
              { maxWidth, backgroundColor: colors.surface, paddingBottom: Math.max(insets.bottom, 16) + 8 },
              panel,
            ]}
            accessibilityViewIsModal
          >
            <View className="items-center pb-2 pt-3" accessibilityElementsHidden importantForAccessibility="no">
              <View className="h-1 w-10 rounded-full bg-hairline" />
            </View>
            {title ? (
              <Text variant="headline" className="px-5 pb-2" accessibilityRole="header">
                {title}
              </Text>
            ) : null}
            <View className="px-5">{children}</View>
          </Animated.View>
        </View>
      </SchemeScope>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  bottom: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end', alignItems: 'center' },
  panel: { width: '100%', borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, overflow: 'visible' },
});

export { Sheet };
export type { SheetProps };
