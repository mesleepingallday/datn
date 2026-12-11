import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useTheme } from '../../design/theme';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import { coverScale } from '../../lib/gate';
import { useGate } from '../../state/gate';
import { useSettings } from '../../state/settings';
import { ArchShape } from '../brand/ArchShape';
import { sceneSources } from '../mascot/sources';

const GROW_MS = 700;
const FADE_MS = 320;

/**
 * "Through the gate", the app's one orchestrated moment. The onboarding arch scales up until it
 * covers the screen, onboarding is marked done underneath (the route guard swaps in Home), and
 * two frames later the overlay fades out to reveal Home. Touches are blocked until it is gone.
 * With reduce motion it is a plain crossfade. Mounted once, in the root layout.
 */
export function GateOverlay() {
  const { run, clear } = useGate();
  const { setOnboarded } = useSettings();
  const { colors, scheme } = useTheme();
  const reduce = useReduceMotion();
  const win = useWindowDimensions();
  const scale = useSharedValue(1);
  const opacity = useSharedValue(0);

  useEffect(() => {
    if (!run) return;
    const fadeOut = () => {
      opacity.value = withTiming(0, { duration: FADE_MS }, (done) => {
        if (done) scheduleOnRN(clear);
      });
    };
    const finish = () => {
      setOnboarded(true);
      // Two frames so Home has painted under the overlay before it fades.
      requestAnimationFrame(() => requestAnimationFrame(fadeOut));
    };
    scale.value = 1;
    if (reduce) {
      opacity.value = withTiming(1, { duration: FADE_MS }, (done) => {
        if (done) scheduleOnRN(finish);
      });
    } else {
      opacity.value = 1;
      const to = coverScale(run.rect, win, run.rise);
      scale.value = withTiming(to, { duration: GROW_MS, easing: Easing.in(Easing.cubic) }, (done) => {
        if (done) scheduleOnRN(finish);
      });
    }
    // One run per start; the window size is read when it begins.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);

  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }));
  const grow = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  if (!run) return null;
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { zIndex: 1000 }, reduce ? { backgroundColor: colors.bolSoft } : null, fade]}
      pointerEvents="auto"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {reduce ? null : (
        <Animated.View
          style={[{ position: 'absolute', left: run.rect.x, top: run.rect.y, width: run.rect.width, height: run.rect.height }, grow]}
        >
          <ArchShape
            width={run.rect.width}
            height={run.rect.height}
            rise={run.rise}
            baseRadius={run.baseRadius}
            source={sceneSources[scheme === 'dark' ? 'night' : 'day']}
          />
        </Animated.View>
      )}
      {/* Catches every touch while the gate plays. */}
      <View style={StyleSheet.absoluteFill} />
    </Animated.View>
  );
}
