import type { RailLine } from '@vr/core';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { shortLineName } from '../../lib/network-lines';
import { useSettings } from '../../state/settings';
import { Chip } from '../ui/chip';

type LineChipsProps = {
  lines: readonly RailLine[];
  /** The chosen line's id. */
  value: string;
  onChange(id: string): void;
  className?: string;
};

/**
 * One chip per rail line, to choose whose stations are shown. A row that scrolls sideways on
 * phones and wraps on wider screens, where a mouse cannot swipe. Nothing when there is no choice.
 */
function LineChips({ lines, value, onChange, className }: LineChipsProps) {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const compact = useBreakpoint() === 'compact';
  if (lines.length < 2) return null;
  const chips = lines.map((line) => (
    <Chip
      key={line.id}
      label={shortLineName(line, lang)}
      selected={line.id === value}
      onPress={() => onChange(line.id)}
      accessibilityRole="tab"
      // react-native-web reads this one, not `accessibilityState`.
      aria-selected={line.id === value}
    />
  ));
  return (
    <View className={className} accessibilityRole="tablist" accessibilityLabel={t('common.pickLine')}>
      {compact ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 py-1">
          {chips}
        </ScrollView>
      ) : (
        <View className="flex-row flex-wrap gap-2 py-1">{chips}</View>
      )}
    </View>
  );
}

export { LineChips };
export type { LineChipsProps };
