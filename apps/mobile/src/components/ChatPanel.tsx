import { SquarePen } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState, type ComponentRef, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, ScrollView, TextInput, View } from 'react-native';
import { KeyboardAvoidingView, KeyboardEvents } from 'react-native-keyboard-controller';
import { useTheme } from '../design/theme';
import { CONTENT_MAX_WIDTH } from '../lib/breakpoints';
import { type ChatUiMessage } from '../lib/chat';
import { useChat } from '../state/chat';
import { useTrainCodes } from '../state/queries';
import { AssistantEmpty } from './chat/AssistantEmpty';
import { AssistantHeader } from './chat/AssistantHeader';
import { Composer } from './chat/Composer';
import { MessageRow } from './chat/MessageRow';
import { Icon } from './ui/icon';
import { Tap } from './ui/tap';

/** On wide windows the conversation stays a readable column. */
const COLUMN = { width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' } as const;

export { useReduceMotion } from '../hooks/useReduceMotion';

export function ChatPanel({
  onNavigate,
  showNewConversation = true,
  compact = false,
  composerRef,
}: {
  onNavigate?: () => void;
  /** The floating window puts this action in its own header. */
  showNewConversation?: boolean;
  /** Less room (the floating window): no header, a smaller empty state. */
  compact?: boolean;
  /** The composer's text field, so the screen can focus it. */
  composerRef?: Ref<ComponentRef<typeof TextInput>>;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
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

  // Keep the latest message visible when the keyboard opens and shrinks the list.
  useEffect(() => {
    const sub = KeyboardEvents.addListener('keyboardDidShow', () => {
      listRef.current?.scrollToEnd({ animated: true });
    });
    return () => sub.remove();
  }, []);

  const submit = (text: string) => {
    if (!text.trim() || state.pending) return;
    send(text);
    setDraft('');
  };

  const hasMessages = state.messages.length > 0;

  return (
    <KeyboardAvoidingView
      behavior="padding"
      enabled={!compact}
      automaticOffset
      style={{ flex: 1, backgroundColor: compact ? colors.surface : colors.canvas }}
    >
      {compact ? null : (
        <AssistantHeader
          actions={
            showNewConversation && hasMessages ? (
              <Tap
                className="h-12 w-12 items-center justify-center rounded-full web:hover:bg-surface-2 active:opacity-70"
                onPress={reset}
                accessibilityRole="button"
                accessibilityLabel={t('assistant.newConversation')}
              >
                <Icon as={SquarePen} size={22} className="text-go" />
              </Tap>
            ) : null
          }
        />
      )}

      {!hasMessages ? (
        <ScrollView className="flex-1" contentContainerClassName="flex-grow" keyboardShouldPersistTaps="handled">
          <AssistantEmpty compact={compact} onPick={submit} />
        </ScrollView>
      ) : (
        <FlatList
          ref={listRef}
          className="flex-1"
          contentContainerClassName="gap-6 px-4 py-5"
          contentContainerStyle={COLUMN}
          data={state.messages}
          keyExtractor={(m) => m.id}
          renderItem={({ item }) => (
            <MessageRow
              item={item}
              isLast={item.id === last?.id}
              codes={codes}
              onNavigate={onNavigate}
              onRetry={retry}
            />
          )}
          keyboardShouldPersistTaps="handled"
        />
      )}

      <View style={COLUMN}>
      <Composer
        draft={draft}
        onChangeDraft={setDraft}
        onSend={() => submit(draft)}
        onStop={stop}
        pending={state.pending}
        inputRef={composerRef}
      />
      </View>
    </KeyboardAvoidingView>
  );
}
