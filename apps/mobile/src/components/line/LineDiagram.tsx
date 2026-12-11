import type { NetworkStation } from '@vr/core';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { localName } from '../../lib/i18n';
import { diagramRows, formatKm } from '../../lib/line-diagram';
import { cn } from '../../lib/utils';
import { useSettings } from '../../state/settings';
import { Tap } from '../ui/tap';
import { Text } from '../ui/text';
import { RailCell } from './TimelineRail';

type LineDiagramProps = {
  /** From `useNetwork()`; any order, sorted by km here. */
  stations: readonly NetworkStation[];
  /** Makes each row a button. */
  onPick?(code: string): void;
  /** Highlighted (a go ring, go name). */
  selected?: string;
  /** Shown dimmed and not pressable (e.g. the other side of the search). */
  disabled?: readonly string[];
  className?: string;
};

/**
 * The whole network as one vertical line ordered by km: a rail on the left, the station name
 * (major stations in semibold, with a bigger dot) and the km aligned right. Renders every row
 * (≈150), so put it in a ScrollView, not a FlatList.
 */
function LineDiagram({ stations, onPick, selected, disabled = [], className }: LineDiagramProps) {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const rows = useMemo(() => diagramRows(stations), [stations]);
  return (
    <View className={className}>
      {rows.map((r) => {
        const name = localName(r, lang);
        const km = t('common.km', { km: formatKm(r.km, lang) });
        const off = disabled.includes(r.code);
        const isSelected = r.code === selected;
        const body = (
          <>
            <RailCell
              above={r.first ? 'none' : 'idle'}
              below={r.last ? 'none' : 'idle'}
              dot={isSelected ? 'start' : r.major ? 'major' : 'outside'}
            />
            <View className="flex-1 flex-row items-center gap-3 py-2.5 pl-2 pr-1">
              <Text
                variant={r.major ? 'headline' : 'body'}
                className={cn('flex-1', isSelected && 'text-go')}
              >
                {name}
              </Text>
              <Text variant="footnote" className="text-right text-ink-2">
                {km}
              </Text>
            </View>
          </>
        );
        const rowClass = cn('min-h-12 flex-row', off && 'opacity-40');
        if (!onPick) {
          return (
            <View key={r.code} className={rowClass} accessible accessibilityLabel={`${name}, ${km}`}>
              {body}
            </View>
          );
        }
        return (
          <Tap
            key={r.code}
            ring="inside"
            className={cn(rowClass, 'rounded-control', !off && 'web:hover:bg-surface-2 active:bg-surface-2')}
            onPress={() => onPick(r.code)}
            disabled={off}
            accessibilityRole="button"
            accessibilityLabel={`${name}, ${km}`}
            accessibilityState={{ selected: isSelected }}
          >
            {body}
          </Tap>
        );
      })}
    </View>
  );
}

export { LineDiagram };
export type { LineDiagramProps };
