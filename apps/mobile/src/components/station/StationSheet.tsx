import type { NetworkStation } from '@vr/core';
import { router } from 'expo-router';
import { X } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { useTheme } from '../../design/theme';
import { shadow } from '../../design/tokens';
import { localName } from '../../lib/i18n';
import { formatKm } from '../../lib/line-diagram';
import { cn } from '../../lib/utils';
import { useFabLift } from '../../state/fab-lift';
import { useSettings } from '../../state/settings';
import { Button } from '../ui/button';
import { Text } from '../ui/text';

type StationSheetProps = {
  station: NetworkStation;
  /** Whether its km is a marker passengers can be shown (`RailLine.kmMarkers`). */
  showKm: boolean;
  onClose(): void;
  /**
   * `sheet`: docked at the bottom of its parent (phones), raising the floating chat button.
   * `panel`: a card at the top of the column beside the map or the diagram (wide web).
   */
  placement: 'sheet' | 'panel';
};

/** Space between the sheet's top and the chat button. */
const FAB_GAP = 12;

/**
 * The selected station on the Map tab: name, province, km and a link to its detail. It is not a
 * Modal and owns no global slot: the parent positions it, and other sheets (M4's train and
 * incident sheets) can sit beside it. The chat button lift is registered per instance.
 */
function StationSheet({ station, showKm, onClose, placement }: StationSheetProps) {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const { colors } = useTheme();
  const [height, setHeight] = useState(0);
  useFabLift(placement === 'sheet' && height > 0 ? height + FAB_GAP : 0);
  const name = localName(station, lang);
  return (
    <View
      onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
      className={cn('shrink gap-4 bg-surface p-5', placement === 'sheet' ? 'rounded-t-sheet' : 'rounded-card')}
      // Shadows are style-only; zIndex keeps it above the map on web.
      style={[shadow, { backgroundColor: colors.surface, zIndex: 1000 }]}
      accessibilityLabel={name}
    >
      <View className="shrink flex-row items-start gap-2">
        <ScrollView className="flex-1" contentContainerClassName="gap-0.5" alwaysBounceVertical={false}>
          <Text variant="title" accessibilityRole="header">
            {name}
          </Text>
          <Text variant="footnote" className="text-ink-2">
            {[station.province, station.code, showKm ? t('common.km', { km: formatKm(station.km, lang) }) : null]
              .filter(Boolean)
              .join(', ')}
          </Text>
        </ScrollView>
        <Button
          variant="ghost"
          size="icon"
          icon={X}
          className="-mr-2 -mt-2"
          onPress={onClose}
          accessibilityLabel={t('map.closeStation')}
        />
      </View>
      <Button
        label={t('map.stationDetails')}
        onPress={() => router.push({ pathname: '/station/[code]', params: { code: station.code } })}
      />
    </View>
  );
}

export { StationSheet };
export type { StationSheetProps };
