import { ArrowUp, Square } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { Icon } from '../ui/icon';
import { chat } from '../../theme';
import { Textarea } from '../ui/textarea';

export function Composer({
  draft,
  onChangeDraft,
  onSend,
  onStop,
  pending,
}: {
  draft: string;
  onChangeDraft: (v: string) => void;
  onSend: () => void;
  onStop: () => void;
  pending: boolean;
}) {
  const { t } = useTranslation();
  const canSend = draft.trim().length > 0;
  return (
    <View className="px-3 pt-2 pb-3">
      <View
        className="flex-row items-end gap-2 rounded-3xl border border-border bg-sleeper py-1 pr-1 pl-4"
        style={{
          elevation: 3,
          shadowColor: chat.ink,
          shadowOpacity: 0.08,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 2 },
        }}
      >
        <Textarea
          className="min-h-11 flex-1 rounded-none border-0 bg-transparent px-0 py-2.5 text-base"
          style={{ maxHeight: 5 * 24 + 20, lineHeight: 24 }}
          value={draft}
          onChangeText={onChangeDraft}
          placeholder={t('assistant.placeholder')}
          maxLength={1000}
          textAlignVertical="center"
        />
        {pending ? (
          <Pressable
            className="h-11 w-11 items-center justify-center rounded-full bg-navy active:opacity-80"
            hitSlop={2}
            onPress={onStop}
            accessibilityRole="button"
            accessibilityLabel={t('assistant.stop')}
          >
            <Icon as={Square} size={16} className="text-sleeper" fill="#FFFFFF" />
          </Pressable>
        ) : (
          <Pressable
            className={`h-11 w-11 items-center justify-center rounded-full active:opacity-80 ${canSend ? 'bg-navy' : 'bg-platform/30'}`}
            hitSlop={2}
            onPress={onSend}
            disabled={!canSend}
            accessibilityRole="button"
            accessibilityLabel={t('assistant.send')}
            accessibilityState={{ disabled: !canSend }}
          >
            <Icon as={ArrowUp} size={22} className="text-sleeper" />
          </Pressable>
        )}
      </View>
    </View>
  );
}
