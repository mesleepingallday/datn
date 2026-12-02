import { RotateCcw } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, ScrollView, View } from 'react-native';
import { KeyboardAvoidingView, KeyboardEvents } from 'react-native-keyboard-controller';
import { type ChatUiMessage } from '../lib/chat';
import { useChat } from '../state/chat';
import { useTrainCodes } from '../state/queries';
import { chat } from '../theme';
import { Composer } from './chat/Composer';
import { DepartureBoard } from './chat/DepartureBoard';
import { MessageRow } from './chat/MessageRow';
import { Button } from './ui/button';
import { Icon } from './ui/icon';
import { Text } from './ui/text';

export { useReduceMotion } from '../hooks/useReduceMotion';

export function ChatPanel({
  onNavigate,
  showNewConversation = true,
  compact = false,
}: {
  onNavigate?: () => void;
  /** The floating window puts this action in its own header. */
  showNewConversation?: boolean;
  /** Less room (the floating window): no header, no clock line on the board. */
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
    <KeyboardAvoidingView behavior="padding" enabled={!compact} automaticOffset style={{ flex: 1, backgroundColor: chat.ballast }}>
      {compact ? null : (
        <View className="border-livery border-b-[3px] bg-sleeper">
          <View className="min-h-14 flex-row items-center justify-between px-4">
            <Text className="font-semibold text-ink" style={{ fontSize: 20, lineHeight: 28 }} accessibilityRole="header">
              {t('assistant.title')}
            </Text>
            {showNewConversation && hasMessages ? (
              <Button variant="ghost" className="gap-2 px-2" onPress={reset} accessibilityRole="button">
                <Icon as={RotateCcw} size={16} />
                <Text className="text-sm">{t('assistant.newConversation')}</Text>
              </Button>
            ) : null}
          </View>
        </View>
      )}

      {!hasMessages ? (
        <ScrollView className="flex-1" contentContainerClassName="gap-5 p-4" keyboardShouldPersistTaps="handled">
          <DepartureBoard compact={compact} onPick={submit} />
          <Text className="font-semibold text-ink" style={{ fontSize: 20, lineHeight: 28 }}>
            {t('assistant.emptyTitle')}
          </Text>
        </ScrollView>
      ) : (
        <FlatList
          ref={listRef}
          className="flex-1"
          contentContainerClassName="gap-6 p-4"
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

      <Composer
        draft={draft}
        onChangeDraft={setDraft}
        onSend={() => submit(draft)}
        onStop={stop}
        pending={state.pending}
      />
    </KeyboardAvoidingView>
  );
}
