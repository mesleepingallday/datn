import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { splitTrainCodes, type ChatUiMessage } from '../lib/chat';
import { useChat } from '../state/chat';
import { useTrainCodes } from '../state/queries';
import { chat, colors, space, TOUCH } from '../theme';

const avatar = require('../../assets/images/assistant/avatar.png');
const emptyArt = require('../../assets/images/assistant/empty.png');

const SUGGESTIONS = ['route', 'stops', 'station'] as const;
const TRACK_W = 120;
const DOT = 6;

/** True when the OS asks for less motion. */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => alive && setReduce(v))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

/** A hairline track with a navy dot sliding along it: the one ambient motion, shown while a tool runs. */
function ToolTrack() {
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
    <View style={styles.track}>
      <Animated.View style={[styles.trackDot, { transform: [{ translateX: x }] }]} />
    </View>
  );
}

function AssistantText({ text, codes, onNavigate }: { text: string; codes: string[]; onNavigate?: () => void }) {
  const segments = useMemo(() => splitTrainCodes(text, codes), [text, codes]);
  return (
    <Text style={styles.assistantText}>
      {segments.map((seg, i) =>
        seg.kind === 'train' ? (
          <Text
            key={i}
            style={styles.stub}
            accessibilityRole="link"
            onPress={() => {
              onNavigate?.();
              router.push({ pathname: '/train/[code]', params: { code: seg.code } });
            }}
          >
            {` ${seg.text} `}
          </Text>
        ) : (
          seg.text
        ),
      )}
    </Text>
  );
}

export function ChatPanel({
  onNavigate,
  showNewConversation = true,
  compact = false,
}: {
  onNavigate?: () => void;
  /** The floating window puts this action in its own header. */
  showNewConversation?: boolean;
  /** Less room (the floating window): drops the illustration. */
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const { state, send, stop, reset, retry } = useChat();
  const trainCodes = useTrainCodes();
  const codes = useMemo(() => [...trainCodes], [trainCodes]);
  const [draft, setDraft] = useState('');
  const listRef = useRef<FlatList<ChatUiMessage>>(null);
  const last = state.messages.at(-1);
  const lastSig = `${state.messages.length}:${last?.text.length ?? 0}:${last?.status ?? ''}:${last?.tool ?? ''}`;

  useEffect(() => {
    if (state.messages.length > 0) listRef.current?.scrollToEnd({ animated: true });
  }, [lastSig, state.messages.length]);

  const submit = (text: string) => {
    if (!text.trim() || state.pending) return;
    send(text);
    setDraft('');
  };

  const renderItem = ({ item }: { item: ChatUiMessage }) => {
    if (item.role === 'user') {
      return (
        <View style={styles.userRow}>
          <View style={styles.userBubble}>
            <Text style={styles.userText}>
              {item.text}
            </Text>
          </View>
        </View>
      );
    }
    // Stop pressed before any text arrived: nothing to show.
    if (item.status === 'done' && item.text === '') return null;
    const streaming = item.status === 'streaming';
    const waiting = streaming && item.text === '' && !item.tool;
    return (
      <View style={styles.assistantRow}>
        <Image source={avatar} style={styles.avatar} accessibilityIgnoresInvertColors />
        <View style={styles.assistantBody}>
          {item.text !== '' ? <AssistantText text={item.text} codes={codes} onNavigate={onNavigate} /> : null}
          {waiting ? <Text style={styles.meta}>{t('assistant.typing')}</Text> : null}
          {streaming && item.tool ? (
            <View style={styles.toolStatus}>
              <ToolTrack />
              <Text style={styles.meta}>
                {t(`assistant.tool.${item.tool}`, { defaultValue: t('assistant.typing') })}
              </Text>
            </View>
          ) : null}
          {item.status === 'error' ? (
            <View style={styles.errorBox}>
              <Text style={styles.meta}>
                {t(`assistant.error.${item.errorCode ?? 'generic'}`, { defaultValue: t('assistant.error.generic') })}
              </Text>
              {item.id === last?.id ? (
                <Pressable style={styles.textButton} onPress={retry} accessibilityRole="button">
                  <Text style={styles.textButtonLabel}>{t('assistant.retry')}</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      </View>
    );
  };

  const canSend = draft.trim().length > 0;

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      {showNewConversation && state.messages.length > 0 ? (
        <View style={styles.topRow}>
          <Pressable style={styles.textButton} onPress={reset} accessibilityRole="button">
            <Text style={styles.textButtonLabel}>{t('assistant.newConversation')}</Text>
          </Pressable>
        </View>
      ) : null}

      {state.messages.length === 0 ? (
        <ScrollView style={styles.list} contentContainerStyle={styles.empty} keyboardShouldPersistTaps="handled">
          {compact ? null : (
            <Image source={emptyArt} style={styles.emptyArt} resizeMode="contain" accessibilityIgnoresInvertColors />
          )}
          <Text style={styles.emptyTitle}>{t('assistant.emptyTitle')}</Text>
          <View style={styles.suggestions}>
            {SUGGESTIONS.map((k) => (
              <Pressable
                key={k}
                style={styles.suggestion}
                onPress={() => submit(t(`assistant.suggestions.${k}`))}
                accessibilityRole="button"
              >
                <Text style={styles.suggestionText}>{t(`assistant.suggestions.${k}`)}</Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>
      ) : (
        <FlatList
          ref={listRef}
          style={styles.list}
          contentContainerStyle={styles.listContent}
          data={state.messages}
          keyExtractor={(m) => m.id}
          renderItem={renderItem}
          keyboardShouldPersistTaps="handled"
        />
      )}

      <View style={styles.footer}>
        <TextInput
          style={styles.input}
          value={draft}
          onChangeText={setDraft}
          placeholder={t('assistant.placeholder')}
          placeholderTextColor={colors.muted}
          multiline
          maxLength={1000}
        />
        {state.pending ? (
          <Pressable
            style={styles.send}
            hitSlop={4}
            onPress={stop}
            accessibilityRole="button"
            accessibilityLabel={t('assistant.stop')}
          >
            <Text style={styles.sendGlyph}>■</Text>
          </Pressable>
        ) : (
          <Pressable
            style={[styles.send, !canSend && styles.sendDisabled]}
            hitSlop={4}
            onPress={() => submit(draft)}
            disabled={!canSend}
            accessibilityRole="button"
            accessibilityLabel={t('assistant.send')}
            accessibilityState={{ disabled: !canSend }}
          >
            <Text style={styles.sendGlyph}>↑</Text>
          </Pressable>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  topRow: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: space.md },
  list: { flex: 1 },
  listContent: { padding: space.lg, gap: space.xl },

  userRow: { alignItems: 'flex-end' },
  userBubble: {
    maxWidth: '80%',
    backgroundColor: chat.railNavy,
    borderRadius: 18,
    borderBottomRightRadius: 4,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  userText: { color: colors.onPrimary, fontSize: 16, lineHeight: 24 },

  assistantRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, maxWidth: '88%' },
  avatar: { width: 28, height: 28, borderRadius: 14 },
  assistantBody: { flexShrink: 1, gap: space.sm },
  assistantText: { color: colors.text, fontSize: 16, lineHeight: 24 },
  stub: {
    backgroundColor: chat.liveryYellow,
    color: chat.stubInk,
    fontWeight: '700',
    textDecorationLine: 'none',
  },
  meta: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  toolStatus: { gap: space.xs },
  track: { width: TRACK_W, height: 2, backgroundColor: colors.border, justifyContent: 'center', marginVertical: 3 },
  trackDot: { width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: chat.railNavy, position: 'absolute' },
  errorBox: { gap: space.xs },
  textButton: { minHeight: TOUCH, justifyContent: 'center', alignSelf: 'flex-start', paddingHorizontal: space.sm },
  textButtonLabel: { color: colors.primary, fontSize: 15, fontWeight: '600' },

  empty: { padding: space.lg, gap: space.lg, alignItems: 'stretch' },
  emptyArt: { width: 213, height: 160, alignSelf: 'flex-start' },
  emptyTitle: { fontSize: 22, lineHeight: 28, fontWeight: '600', color: colors.text },
  suggestions: { gap: space.sm },
  suggestion: {
    minHeight: TOUCH,
    justifyContent: 'center',
    paddingVertical: space.sm,
    paddingHorizontal: space.lg,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderLeftWidth: 3,
    borderLeftColor: chat.railNavy,
    borderRadius: 6,
  },
  suggestionText: { fontSize: 16, lineHeight: 22, color: colors.text },

  footer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.sm,
    padding: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.card,
  },
  input: {
    flex: 1,
    minHeight: TOUCH,
    maxHeight: 5 * 22 + 2 * space.md,
    borderRadius: 24,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    fontSize: 16,
    lineHeight: 22,
    color: colors.text,
    backgroundColor: colors.bg,
  },
  send: {
    width: 44,
    height: 44,
    marginBottom: 2,
    borderRadius: 22,
    backgroundColor: chat.railNavy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendDisabled: { backgroundColor: colors.disabled },
  sendGlyph: { color: colors.onPrimary, fontSize: 20, fontWeight: '700' },
});
