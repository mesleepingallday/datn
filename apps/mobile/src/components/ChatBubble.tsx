import { usePathname } from 'expo-router';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useChat } from '../state/chat';
import { chat, colors, space, TOUCH } from '../theme';
import { ChatPanel, useReduceMotion } from './ChatPanel';

const bubbleIcon = require('../../assets/images/assistant/bubble.png');

const BUTTON = 56;
const TAB_BAR = 56;
const HEADER = 52;
const TAB_ROUTES = ['/search', '/map', '/settings'];

function ChatWindow({ bottom, height }: { bottom: number; height: number }) {
  const { t } = useTranslation();
  const { state, reset, setWindowOpen } = useChat();
  const reduce = useReduceMotion();
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduce) {
      progress.setValue(1);
      return;
    }
    Animated.timing(progress, { toValue: 1, duration: 160, useNativeDriver: true }).start();
  }, [reduce, progress]);

  return (
    <Animated.View
      style={[
        styles.window,
        {
          bottom,
          height,
          opacity: progress,
          transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }],
        },
      ]}
    >
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          {t('assistant.title')}
        </Text>
        {state.messages.length > 0 ? (
          <Pressable style={styles.headerText} onPress={reset} accessibilityRole="button">
            <Text style={styles.headerTextLabel}>{t('assistant.newConversation')}</Text>
          </Pressable>
        ) : null}
        <Pressable
          style={styles.close}
          onPress={() => setWindowOpen(false)}
          accessibilityRole="button"
          accessibilityLabel={t('assistant.closeChat')}
        >
          <Text style={styles.closeGlyph}>✕</Text>
        </Pressable>
      </View>
      <ChatPanel compact showNewConversation={false} onNavigate={() => setWindowOpen(false)} />
    </Animated.View>
  );
}

export function ChatBubble() {
  const { t } = useTranslation();
  const { windowOpen, setWindowOpen } = useChat();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const onAssistantTab = pathname === '/';

  useEffect(() => {
    if (onAssistantTab) setWindowOpen(false);
  }, [onAssistantTab, setWindowOpen]);

  if (onAssistantTab) return null;

  const bottom = insets.bottom + (TAB_ROUTES.includes(pathname) ? TAB_BAR : 0) + space.lg;
  const windowBottom = bottom + BUTTON + space.sm;
  const windowHeight = Math.min(height * 0.75, height - windowBottom - insets.top - space.sm);

  return (
    <>
      {windowOpen ? <ChatWindow bottom={windowBottom} height={windowHeight} /> : null}
      <Pressable
        style={[styles.fab, { bottom }]}
        onPress={() => setWindowOpen(!windowOpen)}
        accessibilityRole="button"
        accessibilityLabel={windowOpen ? t('assistant.closeChat') : t('assistant.openChat')}
      >
        {windowOpen ? (
          <Text style={styles.fabGlyph}>✕</Text>
        ) : (
          <Image source={bubbleIcon} style={styles.fabIcon} accessibilityIgnoresInvertColors />
        )}
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: space.lg,
    width: BUTTON,
    height: BUTTON,
    borderRadius: BUTTON / 2,
    backgroundColor: chat.railNavy,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  fabIcon: { width: 30, height: 30 },
  fabGlyph: { color: colors.onPrimary, fontSize: 22, fontWeight: '600' },
  window: {
    position: 'absolute',
    left: 12,
    right: 12,
    borderRadius: 20,
    backgroundColor: colors.card,
    overflow: 'hidden',
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  header: {
    height: HEADER,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: space.lg,
    backgroundColor: chat.railNavy,
  },
  title: { flex: 1, fontSize: 17, fontWeight: '600', color: colors.onPrimary },
  headerText: { minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space.sm },
  headerTextLabel: { color: colors.onPrimary, fontSize: 14, fontWeight: '600' },
  close: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  closeGlyph: { color: colors.onPrimary, fontSize: 18 },
});
