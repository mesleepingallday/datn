import { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import { chat } from '../../theme';

const TRACK_W = 120;
const DOT = 6;

/** A hairline track with a navy dot sliding along it: the one ambient motion, shown while a tool runs. */
export function ToolTrack() {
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
        duration: 1200,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [reduce, x]);
  return (
    <View className="justify-center bg-border" style={{ width: TRACK_W, height: 2, marginVertical: 3 }}>
      <Animated.View
        style={{
          position: 'absolute',
          width: DOT,
          height: DOT,
          borderRadius: DOT / 2,
          backgroundColor: chat.railNavy,
          transform: [{ translateX: x }],
        }}
      />
    </View>
  );
}
