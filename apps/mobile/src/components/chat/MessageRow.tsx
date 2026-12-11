import { router } from 'expo-router';
import { AlertCircle } from 'lucide-react-native';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { splitTrainCodes, type ChatUiMessage } from '../../lib/chat';
import { Mascot } from '../mascot/Mascot';
import { Button } from '../ui/button';
import { Icon } from '../ui/icon';
import { Text } from '../ui/text';
import { TrainStub } from '../ui/train-stub';
import { ToolTrack } from './ToolTrack';

function AssistantText({ text, codes, onNavigate }: { text: string; codes: string[]; onNavigate?: () => void }) {
  const { t } = useTranslation();
  const segments = useMemo(() => splitTrainCodes(text, codes), [text, codes]);
  return (
    <Text variant="body">
      {segments.map((seg, i) =>
        seg.kind === 'train' ? (
          <TrainStub
            key={i}
            code={seg.text}
            className="mx-0.5"
            accessibilityLabel={`${seg.text}, ${t('assistant.openTrain')}`}
            onPress={() => {
              onNavigate?.();
              router.push({ pathname: '/train/[code]', params: { code: seg.code } });
            }}
          />
        ) : (
          seg.text
        ),
      )}
    </Text>
  );
}

export function MessageRow({
  item,
  isLast,
  codes,
  onNavigate,
  onRetry,
}: {
  item: ChatUiMessage;
  isLast: boolean;
  codes: string[];
  onNavigate?: () => void;
  onRetry: () => void;
}) {
  const { t } = useTranslation();

  if (item.role === 'user') {
    return (
      <View className="items-end">
        <View className="bg-go px-4 py-2.5" style={{ maxWidth: '82%', borderRadius: 20, borderBottomRightRadius: 6 }}>
          <Text variant="body" className="text-on-go">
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
    <View className="flex-row items-start gap-3" style={{ maxWidth: '94%' }}>
      <Mascot pose="avatar" size={32} />
      <View className="shrink gap-2 pt-1">
        {item.text !== '' ? <AssistantText text={item.text} codes={codes} onNavigate={onNavigate} /> : null}
        {waiting ? <ToolTrack /> : null}
        {streaming && item.tool ? (
          <View className="gap-1">
            <ToolTrack />
            <Text variant="footnote" className="text-ink-2">
              {t(`assistant.tool.${item.tool}`, { defaultValue: t('assistant.tool.generic') })}
            </Text>
          </View>
        ) : null}
        {item.status === 'error' ? (
          <View className="gap-1">
            <View className="flex-row items-start gap-2">
              <Icon as={AlertCircle} size={18} className="mt-0.5 text-danger" />
              <Text variant="footnote" className="shrink text-danger">
                {t(`assistant.error.${item.errorCode ?? 'generic'}`, { defaultValue: t('assistant.error.generic') })}
              </Text>
            </View>
            {isLast ? (
              <Button variant="ghost" className="self-start px-3" onPress={onRetry} accessibilityRole="button">
                <Text>{t('assistant.retry')}</Text>
              </Button>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}
