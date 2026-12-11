import { usePathname, useSegments } from 'expo-router';
import { BottomTabBarHeightContext } from 'expo-router/js-tabs';
import { RotateCcw, X } from 'lucide-react-native';
import { useContext, useEffect, useLayoutEffect, useSyncExternalStore, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, Platform, Pressable, StyleSheet, useWindowDimensions as useRNWindowDimensions, View } from 'react-native';
import { useKeyboardState, useReanimatedKeyboardAnimation, useWindowDimensions as useKCWindowDimensions } from 'react-native-keyboard-controller';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReduceMotion } from '../hooks/useReduceMotion';
import { fabBottom, fabVisibleFor } from '../lib/chat-fab';
import { useFabLiftValue } from '../state/fab-lift';
import { useChat } from '../state/chat';
import { space, TOUCH } from '../theme';
import { ChatPanel } from './ChatPanel';
import { Icon } from './ui/icon';
import { Text } from './ui/text';

const bubbleIcon = require('../../assets/images/assistant/bubble.png');

const BUTTON = 56;
const HEADER = 52;
const KEYBOARD_GAP = 8;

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
  height,
  screenHeight,
  topInset,
}: {
  bottom: number;
  height: number;
  screenHeight: number;
  topInset: number;
}) {
  const { t } = useTranslation();
  const { state, reset, setWindowOpen } = useChat();
  const reduce = useReduceMotion();
  const open = useSharedValue(0);
  // `height` is negative while the keyboard is open (it is the translateY that lifts a view).
  const { height: kbHeight, progress } = useReanimatedKeyboardAnimation();

  useEffect(() => {
    open.value = reduce ? 1 : withTiming(1, { duration: 160 });
  }, [reduce, open]);

  const frameStyle = useAnimatedStyle(() => {
    const kb = Math.max(0, -kbHeight.value);
    const p = progress.value;
    const b = bottom * (1 - p) + (kb + KEYBOARD_GAP) * p;
    return {
      bottom: b,
      height: Math.max(0, Math.min(height, screenHeight - b - topInset - space.sm)),
      opacity: open.value,
      transform: [{ translateY: (1 - open.value) * 12 }],
    };
  });

  return (
    <Animated.View style={[styles.window, frameStyle]}>
      <View style={styles.fill}>
        <View className="flex-row items-center bg-navy pl-4" style={{ height: HEADER }}>
          <Text className="flex-1 font-semibold text-base text-sleeper" accessibilityRole="header">
            {t('assistant.title')}
          </Text>
          {state.messages.length > 0 ? (
            <Pressable
              className="h-12 w-12 items-center justify-center active:opacity-70"
              onPress={reset}
              accessibilityRole="button"
              accessibilityLabel={t('assistant.newConversation')}
            >
              <Icon as={RotateCcw} size={20} className="text-sleeper" />
            </Pressable>
          ) : null}
          <Pressable
            className="h-12 w-12 items-center justify-center active:opacity-70"
            onPress={() => setWindowOpen(false)}
            accessibilityRole="button"
            accessibilityLabel={t('assistant.closeChat')}
          >
            <Icon as={X} size={22} className="text-sleeper" />
          </Pressable>
        </View>
        <View className="h-[3px] bg-livery" />
        <ChatPanel compact showNewConversation={false} onNavigate={() => setWindowOpen(false)} />
      </View>
    </Animated.View>
  );
}

const useWindowDims = Platform.OS === 'web' ? useRNWindowDimensions : useKCWindowDimensions;

export function ChatBubble() {
  const { t } = useTranslation();
  const { windowOpen, setWindowOpen } = useChat();
  const pathname = usePathname();
  const segments = useSegments();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDims();
  const keyboardVisible = useKeyboardState((s) => s.isVisible);
  const lift = useFabLiftValue();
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
  const windowBottom = bottom + BUTTON + space.sm;
  const windowHeight = Math.min(height * 0.75, height - windowBottom - insets.top - space.sm);

  return (
    <>
      {windowOpen ? (
        <ChatWindow bottom={windowBottom} height={windowHeight} screenHeight={height} topInset={insets.top} />
      ) : null}
      {keyboardVisible ? null : (
        <Pressable
          className="absolute items-center justify-center rounded-full bg-navy"
          style={[styles.fab, { bottom }]}
          onPress={() => setWindowOpen(!windowOpen)}
          accessibilityRole="button"
          accessibilityLabel={windowOpen ? t('assistant.closeChat') : t('assistant.openChat')}
        >
          {windowOpen ? (
            <Icon as={X} size={24} className="text-sleeper" />
          ) : (
            <Image source={bubbleIcon} style={styles.fabIcon} accessibilityIgnoresInvertColors />
          )}
        </Pressable>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  fab: {
    right: space.lg,
    width: BUTTON,
    height: BUTTON,
    minHeight: TOUCH,
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  fabIcon: { width: 30, height: 30 },
  window: {
    position: 'absolute',
    left: 12,
    right: 12,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  fill: { flex: 1 },
});
