import { Image, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeIn, FadeOut, LayoutAnimationConfig } from 'react-native-reanimated';
import { cn } from '../../lib/utils';
import { bolSources, type MascotPose } from './sources';

/** Below this size a full-body pose is too small to read, so Bol shows the avatar (head and cap). */
const AVATAR_BELOW = 64;
/** The crossfade between poses (the spec's onboarding wave → present). */
const FADE_MS = 240;

type MascotProps = {
  /** Default `base`. `avatar` is the round head-and-cap crop, also used at small sizes. */
  pose?: MascotPose;
  /** The square box in dp; Bol is drawn inside it with the art's own padding. Default 160. */
  size?: number;
  /** Makes Bol an image for screen readers; without it Bol is decorative and hidden from them. */
  label?: string;
  className?: string;
  style?: StyleProp<ViewStyle>;
};

/**
 * Bol, the mascot. Poses share one frame, so when `pose` changes Bol stays put and the new pose
 * crossfades in (skipped when the OS asks for reduced motion). The first render does not fade.
 * Use Bol only where the spec places it: onboarding, Home's ask pill, the assistant, empty and
 * error states, and the booking sheet; never on dense data screens.
 */
function Mascot({ pose = 'base', size = 160, label, className, style }: MascotProps) {
  const shown: MascotPose = pose === 'avatar' || size < AVATAR_BELOW ? 'avatar' : pose;
  const a11y = label
    ? { accessible: true, accessibilityRole: 'image' as const, accessibilityLabel: label }
    : {
        accessible: false,
        'aria-hidden': true,
        accessibilityElementsHidden: true,
        importantForAccessibility: 'no-hide-descendants' as const,
      };

  if (shown === 'avatar') {
    return (
      <View
        className={cn('overflow-hidden rounded-full bg-bol-soft', className)}
        style={[{ width: size, height: size }, style]}
        {...a11y}
      >
        <Image source={bolSources.avatar} style={{ width: size, height: size }} resizeMode="cover" />
      </View>
    );
  }

  return (
    <View className={className} style={[{ width: size, height: size }, style]} {...a11y}>
      <LayoutAnimationConfig skipEntering>
        <Animated.Image
          key={shown}
          source={bolSources[shown]}
          entering={FadeIn.duration(FADE_MS)}
          exiting={FadeOut.duration(FADE_MS)}
          style={{ position: 'absolute', top: 0, left: 0, width: size, height: size }}
          resizeMode="contain"
        />
      </LayoutAnimationConfig>
    </View>
  );
}

export { AVATAR_BELOW, Mascot };
export type { MascotProps };
export type { MascotPose } from './sources';
