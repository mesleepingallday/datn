import type { IncidentSummaryDto } from '@vr/core';
import { router } from 'expo-router';
import { X } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { useTheme } from '../../design/theme';
import { shadow } from '../../design/tokens';
import { sectionLabel } from '../../lib/live-format';
import { momentText } from '../../lib/map/time-slider';
import { cn } from '../../lib/utils';
import { useFabLift } from '../../state/fab-lift';
import { useSettings } from '../../state/settings';
import { Button } from '../ui/button';
import { Text } from '../ui/text';

/** Docked at the bottom of a phone, or a card in the column of a wide window. */
type Placement = 'sheet' | 'panel';

/** Space between the sheet's top and the chat button. */
const FAB_GAP = 12;

/** The surface of what is selected on the map, with its close button. Where it may not be as high as its text, that scrolls. */
function Frame({
  placement,
  label,
  onClose,
  footer,
  children,
}: {
  placement: Placement;
  label: string;
  onClose(): void;
  /** Under the rest, as wide as the card. */
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [height, setHeight] = useState(0);
  useFabLift(placement === 'sheet' && height > 0 ? height + FAB_GAP : 0);
  return (
    <View
      onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
      className={cn('shrink gap-4 bg-surface p-5', placement === 'sheet' ? 'rounded-t-sheet' : 'rounded-card')}
      style={[shadow, { backgroundColor: colors.surface, zIndex: 1000 }]}
      accessibilityLabel={label}
    >
      <View className="shrink flex-row gap-2">
        <ScrollView className="flex-1" contentContainerClassName="gap-2" alwaysBounceVertical={false}>
          {children}
        </ScrollView>
        <Button
          variant="ghost"
          size="icon"
          icon={X}
          className="-mr-2 -mt-2 self-start"
          onPress={onClose}
          accessibilityLabel={t('map.clearSelection')}
        />
      </View>
      {footer}
    </View>
  );
}

/** The selected incident on the map: title, km, link to its page. */
function IncidentSheet({
  incident,
  forecast,
  placement,
  onClose,
}: {
  incident: IncidentSummaryDto;
  /** The map shows a moment to come, maybe after the line is expected to reopen: nobody knows more yet. */
  forecast: boolean;
  placement: Placement;
  onClose(): void;
}) {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const title = lang === 'vi' ? incident.titleVi : incident.titleEn;
  return (
    <Frame placement={placement} label={title} onClose={onClose}>
      <Text variant="title" accessibilityRole="header">
        {title}
      </Text>
      <Text variant="footnote" className="text-ink-2">
        {[t(`incident.kind.${incident.kind}`), sectionLabel(incident.km, incident.kmEnd)].filter(Boolean).join(', ')}
      </Text>
      {forecast ? (
        <Text variant="footnote">
          {incident.expectedClearAt
            ? t('map.forecastReopening', { time: momentText(new Date(incident.expectedClearAt)) })
            : t('map.forecastReopeningUnknown')}
        </Text>
      ) : null}
      <Button
        label={t('map.incidentDetails')}
        onPress={() => router.push({ pathname: '/incident/[id]', params: { id: incident.id } })}
      />
    </Frame>
  );
}

export { Frame, IncidentSheet };
export type { Placement };
