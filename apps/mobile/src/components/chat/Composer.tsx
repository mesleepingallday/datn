import { ArrowUp, Square } from 'lucide-react-native';
import type { ComponentRef, Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { TextInput, View } from 'react-native';
import { useTheme } from '../../design/theme';
import { cn } from '../../lib/utils';
import { Icon } from '../ui/icon';
import { Tap } from '../ui/tap';
import { Textarea } from '../ui/textarea';

/** The message field: a pill on the surface with a round go send (or stop) button. */
export function Composer({
  draft,
  onChangeDraft,
  onSend,
  onStop,
  pending,
  inputRef,
}: {
  draft: string;
  onChangeDraft: (v: string) => void;
  onSend: () => void;
  onStop: () => void;
  pending: boolean;
  /** Lets the screen focus the field (the `compose` param). */
  inputRef?: Ref<ComponentRef<typeof TextInput>>;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const canSend = draft.trim().length > 0;
  return (
    <View className="px-3 pt-2 pb-3">
      <View className="flex-row items-end gap-2 rounded-[26px] border border-hairline bg-surface py-1 pr-1 pl-4">
        <Textarea
          ref={inputRef}
          className="min-h-11 flex-1 rounded-none border-0 bg-transparent px-0 py-2.5 text-base"
          style={{ maxHeight: 5 * 24 + 20, lineHeight: 24 }}
          value={draft}
          onChangeText={onChangeDraft}
          placeholder={t('assistant.placeholder')}
          maxLength={1000}
          numberOfLines={1}
          textAlignVertical="center"
        />
        {pending ? (
          <Tap
            className="h-11 w-11 items-center justify-center rounded-full bg-go web:hover:opacity-90 active:opacity-80"
            hitSlop={2}
            onPress={onStop}
            accessibilityRole="button"
            accessibilityLabel={t('assistant.stop')}
          >
            <Icon as={Square} size={16} className="text-on-go" fill={colors.onGo} />
          </Tap>
        ) : (
          <Tap
            className={cn(
              'h-11 w-11 items-center justify-center rounded-full',
              canSend ? 'bg-go web:hover:opacity-90 active:opacity-80' : 'bg-surface-2',
            )}
            hitSlop={2}
            onPress={onSend}
            disabled={!canSend}
            accessibilityRole="button"
            accessibilityLabel={t('assistant.send')}
          >
            <Icon as={ArrowUp} size={22} className={canSend ? 'text-on-go' : 'text-ink-3'} />
          </Tap>
        )}
      </View>
    </View>
  );
}
