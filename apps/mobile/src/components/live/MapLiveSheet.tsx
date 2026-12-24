import type { IncidentSummaryDto, RunSummaryDto } from '@vr/core';
import { router } from 'expo-router';
import { X } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useTheme } from '../../design/theme';
import { shadow } from '../../design/tokens';
import { localName } from '../../lib/i18n';
import { capitalize, placeLabel, runPlace, sectionLabel } from '../../lib/live-format';
import { cn } from '../../lib/utils';
import { useFabLift } from '../../state/fab-lift';
import { useStationIndex } from '../../state/queries';
import { useSettings } from '../../state/settings';
import { Button } from '../ui/button';
import { Text } from '../ui/text';
import { StatusPill } from './StatusPill';

type Placement = 'sheet' | 'panel';

/** Space between the sheet's top and the chat button. */
const FAB_GAP = 12;

function Frame({
  placement,
  label,
  onClose,
  children,
}: {
  placement: Placement;
  label: string;
  onClose(): void;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [height, setHeight] = useState(0);
  useFabLift(placement === 'sheet' && height > 0 ? height + FAB_GAP : 0);
  return (
    <View
      onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
      className={cn('gap-4 bg-surface p-5', placement === 'sheet' ? 'rounded-t-sheet' : 'rounded-card')}
      style={[shadow, { backgroundColor: colors.surface, zIndex: 1000 }]}
      accessibilityLabel={label}
    >
      <View className="flex-row items-start gap-2">
        <View className="flex-1 gap-2">{children}</View>
        <Button
          variant="ghost"
          size="icon"
          icon={X}
          className="-mr-2 -mt-2"
          onPress={onClose}
          accessibilityLabel={t('map.clearSelection')}
        />
      </View>
    </View>
  );
}

/** The selected train on the map: code, live status, km or section, link to its detail. */
function TrainSheet({ run, placement, onClose }: { run: RunSummaryDto; placement: Placement; onClose(): void }) {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const index = useStationIndex();
  const place = runPlace(run);
  const nameOf = (code: string) => {
    const s = index.get(code);
    return s ? localName(s, lang) : code;
  };
  return (
    <Frame placement={placement} label={run.trainCode} onClose={onClose}>
      <Text variant="title" accessibilityRole="header">
        {run.trainCode}
      </Text>
      <StatusPill status={run.status} basis={run.basis} delayMin={run.delayMin} />
      {place ? (
        <Text variant="footnote" className="text-ink-2">
          {capitalize(placeLabel(t, place, nameOf))}
        </Text>
      ) : null}
      <Button
        label={t('map.trainDetails')}
        onPress={() =>
          router.push({ pathname: '/train/[code]', params: { code: run.trainCode, service: run.serviceDate } })
        }
      />
    </Frame>
  );
}

/** The selected incident on the map: title, km, link to its page. */
function IncidentSheet({
  incident,
  placement,
  onClose,
}: {
  incident: IncidentSummaryDto;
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
      <Button
        label={t('map.incidentDetails')}
        onPress={() => router.push({ pathname: '/incident/[id]', params: { id: incident.id } })}
      />
    </Frame>
  );
}

export { IncidentSheet, TrainSheet };
