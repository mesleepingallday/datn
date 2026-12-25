import { usePathname, useSegments } from 'expo-router';
import { BottomTabBarHeightContext } from 'expo-router/js-tabs';
import { SquarePen, X } from 'lucide-react-native';
import { useContext, useEffect, useLayoutEffect, useSyncExternalStore, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, Platform, StyleSheet, useWindowDimensions as useRNWindowDimensions, View } from 'react-native';
import { useKeyboardState, useReanimatedKeyboardAnimation, useWindowDimensions as useKCWindowDimensions } from 'react-native-keyboard-controller';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { shadow } from '../design/tokens';
import { useTheme } from '../design/theme';
import { useBreakpoint } from '../hooks/useBreakpoint';
import { useReduceMotion } from '../hooks/useReduceMotion';
import { chatWindowFrame, fabBottom, fabVisibleFor, type ChatWindowFrame } from '../lib/chat-fab';
import { useFabLiftValue, useFabShiftValue } from '../state/fab-lift';
import { useChat } from '../state/chat';
import { ArchShape } from './brand/ArchShape';
import { ChatPanel } from './ChatPanel';
import { AssistantHeader } from './chat/AssistantHeader';
import { bolGlyph } from './mascot/sources';
import { Icon } from './ui/icon';
import { Tap } from './ui/tap';

/** The arch button: 56 wide, a little taller, so the parabola reads. */
const BUTTON_W = 56;
const BUTTON_H = 60;
const RIGHT = 16;
const GAP = 8;
const KEYBOARD_GAP = 8;

/**
 * A web box-shadow is a rectangle, wrong under the arch; a drop-shadow filter follows the shape.
 * Native gets none: Android elevation needs a filled rectangular view.
 */
const ARCH_SHADOW =
  Platform.OS === 'web'
    ? ({ filter: `drop-shadow(0px ${shadow.shadowOffset.height}px ${shadow.shadowRadius / 2}px rgba(0,0,0,${shadow.shadowOpacity + 0.06}))` } as object)
    : null;

// The tab bar height React Navigation hands the tab screens, passed on by `TabBarHeightReporter`
// so the button clears the bar without this file knowing which tabs exist.
let tabBarHeight = 0;
const tabBarListeners = new Set<() => void>();
function subscribeTabBarHeight(listener: () => void) {
  tabBarListeners.add(listener);
  return () => {
    tabBarListeners.delete(listener);
  };
}
const readTabBarHeight = () => tabBarHeight;

/**
 * Wraps every tab screen: pass it as the tabs navigator's `screenLayout`. It reads the bar height
 * from `BottomTabBarHeightContext` (0 when the bar is not at the bottom, e.g. a sidebar) and hands
 * it to the floating button.
 */
export function TabBarHeightReporter({ children }: { children: ReactNode }) {
  const height = useContext(BottomTabBarHeightContext) ?? 0;
  useLayoutEffect(() => {
    if (height === tabBarHeight) return;
    tabBarHeight = height;
    for (const listener of tabBarListeners) listener();
  }, [height]);
  return children;
}

function ChatWindow({
  bottom,
  frame,
  screenHeight,
  topInset,
}: {
  bottom: number;
  frame: ChatWindowFrame;
  screenHeight: number;
  topInset: number;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { state, reset, setWindowOpen } = useChat();
  const reduce = useReduceMotion();
  const open = useSharedValue(0);
  // `height` is negative while the keyboard is open (it is the translateY that lifts a view).
  const { height: kbHeight, progress } = useReanimatedKeyboardAnimation();
  const height = frame.height;

  useEffect(() => {
    open.value = reduce ? 1 : withTiming(1, { duration: 160 });
  }, [reduce, open]);

  const frameStyle = useAnimatedStyle(() => {
    const kb = Math.max(0, -kbHeight.value);
    const p = progress.value;
    const b = bottom * (1 - p) + (kb + KEYBOARD_GAP) * p;
    return {
      bottom: b,
      height: Math.max(0, Math.min(height, screenHeight - b - topInset - GAP)),
      opacity: open.value,
      transform: [{ translateY: (1 - open.value) * 12 }],
    };
  });

  const iconButton = 'h-12 w-12 items-center justify-center rounded-full web:hover:bg-surface-2 active:opacity-70';

  return (
    <Animated.View
      style={[
        styles.window,
        { left: frame.left, right: frame.right, width: frame.width, backgroundColor: colors.surface, borderColor: colors.hairline },
        shadow,
        frameStyle,
      ]}
    >
      <View style={styles.fill}>
        <AssistantHeader
          actions={
            <>
              {state.messages.length > 0 ? (
                <Tap
                  className={iconButton}
                  onPress={reset}
                  accessibilityRole="button"
                  accessibilityLabel={t('assistant.newConversation')}
                >
                  <Icon as={SquarePen} size={20} className="text-go" />
                </Tap>
              ) : null}
              <Tap
                className={iconButton}
                onPress={() => setWindowOpen(false)}
                accessibilityRole="button"
                accessibilityLabel={t('assistant.closeChat')}
              >
                <Icon as={X} size={22} className="text-ink-2" />
              </Tap>
            </>
          }
        />
        <ChatPanel compact showNewConversation={false} onNavigate={() => setWindowOpen(false)} />
      </View>
    </Animated.View>
  );
}

const useWindowDims = Platform.OS === 'web' ? useRNWindowDimensions : useKCWindowDimensions;

export function ChatBubble() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { windowOpen, setWindowOpen } = useChat();
  const pathname = usePathname();
  const segments = useSegments();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDims();
  const expanded = useBreakpoint() === 'expanded';
  const keyboardVisible = useKeyboardState((s) => s.isVisible);
  const lift = useFabLiftValue();
  const right = RIGHT + useFabShiftValue();
  const barHeight = useSyncExternalStore(subscribeTabBarHeight, readTabBarHeight, readTabBarHeight);
  const visible = fabVisibleFor(pathname);

  // Where the button is hidden, the floating window goes too.
  useEffect(() => {
    if (!visible) setWindowOpen(false);
  }, [visible, setWindowOpen]);

  if (!visible) return null;

  const bottom = fabBottom({
    onTabRoute: segments[0] === '(tabs)',
    tabBarHeight: barHeight,
    insetBottom: insets.bottom,
  }) + lift; // raised by an open bottom sheet (useFabLift)
  const windowBottom = bottom + BUTTON_H + GAP;
  const frame = chatWindowFrame({
    windowWidth: width,
    windowHeight: height,
    bottom: windowBottom,
    topInset: insets.top,
    right,
    expanded,
  });

  return (
    <>
      {windowOpen ? (
        <ChatWindow bottom={windowBottom} frame={frame} screenHeight={height} topInset={insets.top} />
      ) : null}
      {keyboardVisible ? null : (
        <Tap
          className="absolute active:opacity-85"
          style={[styles.fab, { bottom, right }, ARCH_SHADOW]}
          onPress={() => setWindowOpen(!windowOpen)}
          accessibilityRole="button"
          accessibilityLabel={windowOpen ? t('assistant.closeChat') : t('assistant.openChat')}
          accessibilityState={{ expanded: windowOpen }}
        >
          <ArchShape width={BUTTON_W} height={BUTTON_H} rise={0.5} baseRadius={14} color={colors.go} style={styles.arch} />
          <View style={styles.glyphBox} pointerEvents="none">
            {windowOpen ? (
              <Icon as={X} size={24} className="text-on-go" />
            ) : (
              <Image
                source={bolGlyph}
                style={[styles.glyph, { tintColor: colors.onGo }]}
                resizeMode="contain"
                accessibilityIgnoresInvertColors
              />
            )}
          </View>
        </Tap>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  fab: { width: BUTTON_W, height: BUTTON_H },
  arch: { position: 'absolute', left: 0, top: 0 },
  glyphBox: { position: 'absolute', left: 0, right: 0, top: 14, bottom: 6, alignItems: 'center', justifyContent: 'center' },
  glyph: { width: 32, height: 32 },
  window: {
    position: 'absolute',
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  fill: { flex: 1 },
});
