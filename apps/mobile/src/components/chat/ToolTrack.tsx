import { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import { useTheme } from '../../design/theme';
import { useReduceMotion } from '../../hooks/useReduceMotion';

const TRACK_W = 120;
const DOT = 8;

/**
 * A hairline track with a go dot travelling along it, between two small stations: shown while
 * Bol runs a tool. With reduced motion the dot rests at the start.
 */
export function ToolTrack() {
  const { colors } = useTheme();
  const reduce = useReduceMotion();
  const x = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce) {
      x.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(x, {
        toValue: TRACK_W - DOT,
        duration: 1400,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [reduce, x]);
  const end = { position: 'absolute' as const, top: -2, width: 2, height: 6, backgroundColor: colors.hairline };
  return (
    <View style={{ width: TRACK_W, height: 2, marginVertical: 4, justifyContent: 'center', backgroundColor: colors.hairline }}>
      <View style={[end, { left: 0 }]} />
      <View style={[end, { right: 0 }]} />
      <Animated.View
        style={{
          position: 'absolute',
          width: DOT,
          height: DOT,
          borderRadius: DOT / 2,
          backgroundColor: colors.go,
          transform: [{ translateX: x }],
        }}
      />
    </View>
  );
}
