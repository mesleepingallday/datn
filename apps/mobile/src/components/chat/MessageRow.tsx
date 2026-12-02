import { router } from 'expo-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, View } from 'react-native';
import { splitTrainCodes, type ChatUiMessage } from '../../lib/chat';
import { Button } from '../ui/button';
import { Text } from '../ui/text';
import { ToolTrack } from './ToolTrack';

const avatar = require('../../../assets/images/assistant/avatar.png');

function AssistantText({ text, codes, onNavigate }: { text: string; codes: string[]; onNavigate?: () => void }) {
  const segments = useMemo(() => splitTrainCodes(text, codes), [text, codes]);
  return (
    <Text className="text-base text-ink" style={{ lineHeight: 24 }}>
      {segments.map((seg, i) =>
        seg.kind === 'train' ? (
          <Text
            key={i}
            className="bg-livery font-bold text-base text-navy"
            style={{ lineHeight: 24 }}
            accessibilityRole="link"
            onPress={() => {
              onNavigate?.();
              router.push({ pathname: '/train/[code]', params: { code: seg.code } });
            }}
          >
            {` ${seg.text} `}
          </Text>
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
        <View
          className="bg-navy px-4 py-3"
          style={{ maxWidth: '80%', borderRadius: 18, borderBottomRightRadius: 4 }}
        >
          <Text className="text-base text-sleeper" style={{ lineHeight: 24 }}>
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
    <View className="flex-row items-start gap-2" style={{ maxWidth: '92%' }}>
      <Image
        source={avatar}
        style={{ width: 28, height: 28, borderRadius: 14 }}
        accessibilityIgnoresInvertColors
      />
      <View className="shrink gap-2 border-livery border-l-2 pl-3">
        {item.text !== '' ? <AssistantText text={item.text} codes={codes} onNavigate={onNavigate} /> : null}
        {waiting ? <Text className="text-platform text-sm">{t('assistant.typing')}</Text> : null}
        {streaming && item.tool ? (
          <View className="gap-1">
            <ToolTrack />
            <Text className="text-platform text-sm">
              {t(`assistant.tool.${item.tool}`, { defaultValue: t('assistant.typing') })}
            </Text>
          </View>
        ) : null}
        {item.status === 'error' ? (
          <View className="gap-1">
            <Text className="text-signal text-sm">
              {t(`assistant.error.${item.errorCode ?? 'generic'}`, { defaultValue: t('assistant.error.generic') })}
            </Text>
            {isLast ? (
              <Button variant="ghost" className="self-start" onPress={onRetry} accessibilityRole="button">
                <Text>{t('assistant.retry')}</Text>
              </Button>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}
