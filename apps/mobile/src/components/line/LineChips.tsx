import type { RailLine } from '@vr/core';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { shadow } from '../../design/tokens';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { shortLineName } from '../../lib/network-lines';
import { cn } from '../../lib/utils';
import { useSettings } from '../../state/settings';
import { Chip } from '../ui/chip';

type LineChipsProps = {
  lines: readonly RailLine[];
  /** The chosen line's id; null for all of them. */
  value: string | null;
  onChange(id: string): void;
  /** Adds a first chip "Tất cả" / All. */
  onAll?(): void;
  /** Over a map: solid chips with a shadow. */
  floating?: boolean;
  className?: string;
};

/**
 * One chip per rail line, to choose whose stations are shown. A row that scrolls sideways on
 * phones and wraps on wider screens, where a mouse cannot swipe. Nothing when there is no choice.
 */
function LineChips({ lines, value, onChange, onAll, floating = false, className }: LineChipsProps) {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const compact = useBreakpoint() === 'compact';
  if (lines.length < 2) return null;
  const chip = (key: string, label: string, selected: boolean, onPress: () => void) => (
    <Chip
      key={key}
      label={label}
      selected={selected}
      onPress={onPress}
      className={floating ? cn('web:hover:opacity-100', !selected && 'bg-surface') : undefined}
      style={floating ? shadow : undefined}
      accessibilityRole="tab"
      // react-native-web reads this one, not `accessibilityState`.
      aria-selected={selected}
    />
  );
  const row = cn('gap-2', floating ? 'px-3 py-2' : 'py-1');
  const chips = [
    onAll && chip('all', t('common.allLines'), value === null, onAll),
    ...lines.map((line) => chip(line.id, shortLineName(line, lang), line.id === value, () => onChange(line.id))),
  ];
  return (
    <View pointerEvents="box-none" className={className} accessibilityRole="tablist" accessibilityLabel={t('common.pickLine')}>
      {compact ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName={row}>
          {chips}
        </ScrollView>
      ) : (
        <View pointerEvents="box-none" className={cn('flex-row flex-wrap', row)}>{chips}</View>
      )}
    </View>
  );
}

export { LineChips };
export type { LineChipsProps };
