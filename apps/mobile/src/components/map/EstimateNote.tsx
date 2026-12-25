import type { LocalDate } from '@vr/core';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { formatDate } from '../../lib/format';
import { cn } from '../../lib/utils';
import { Text } from '../ui/text';

type EstimateNoteProps = {
  /** The date of the timetable the positions are worked out from; null when it is not known. */
  timetableDate: LocalDate | null;
  className?: string;
};

/** Always on the map: where its trains come from. */
export function EstimateNote({ timetableDate, className }: EstimateNoteProps) {
  const { t } = useTranslation();
  return (
    <View className={cn('flex-row flex-wrap gap-x-2', className)}>
      <Text variant="footnote" className="text-ink-2">
        {t('map.estimate')}
      </Text>
      {timetableDate ? (
        <Text variant="footnote" className="text-ink-2">
          {t('map.timetableOf', { date: formatDate(timetableDate) })}
        </Text>
      ) : null}
    </View>
  );
}
