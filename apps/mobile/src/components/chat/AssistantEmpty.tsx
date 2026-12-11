import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Mascot } from '../mascot/Mascot';
import { Chip } from '../ui/chip';
import { Text } from '../ui/text';

const SUGGESTIONS = ['route', 'stops', 'station', 'delay'] as const;

/** Before the first message: Bol waving, a title, and four suggestions that send themselves. */
export function AssistantEmpty({ compact, onPick }: { compact: boolean; onPick: (text: string) => void }) {
  const { t } = useTranslation();
  return (
    <View className="flex-1 items-center justify-center gap-4 px-5 py-6">
      <Mascot pose="wave" size={compact ? 112 : 160} />
      <View className="items-center gap-1" style={{ maxWidth: 420 }}>
        <Text variant={compact ? 'headline' : 'title'} className="text-center">
          {t('assistant.emptyTitle')}
        </Text>
        <Text variant="footnote" className="text-center text-ink-2">
          {t('assistant.emptyBody')}
        </Text>
      </View>
      <View
        className="flex-row flex-wrap justify-center gap-2"
        style={{ maxWidth: 480 }}
        accessibilityRole="list"
        accessibilityLabel={t('assistant.suggestionsLabel')}
      >
        {SUGGESTIONS.map((k) => {
          const text = t(`assistant.suggestions.${k}`);
          return <Chip key={k} label={text} className="self-auto" onPress={() => onPick(text)} />;
        })}
      </View>
    </View>
  );
}
