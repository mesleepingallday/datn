import { Moon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import type { JourneyDto } from '../../lib/api';
import { durationParts, splitLocal } from '../../lib/format';
import { dayDelta, rowSentence, type JourneyTag } from '../../lib/journey';
import { RouteLine } from '../line/RouteLine';
import { Card } from '../ui/card';
import { Tag } from '../ui/chip';
import { Text } from '../ui/text';
import { TrainStub } from '../ui/train-stub';

type JourneyRowProps = {
  journey: JourneyDto;
  fromName: string;
  toName: string;
  tags: readonly JourneyTag[];
  /** A live-status chip (M4), shown next to the tags. */
  status?: ReactNode;
  /** The chip's words, read with the rest of the row (the row is one control). */
  statusLabel?: string | undefined;
  onPress(): void;
};

/**
 * One result: the train stub and tags, the route line (19:20 ●── 12h 25 ──● ~07:45), the two
 * station names with "+1 ngày" under the arrival, then stops and distance. One control, read
 * as full sentences.
 */
function JourneyRow({ journey, fromName, toName, tags, status, statusLabel, onPress }: JourneyRowProps) {
  const { t } = useTranslation();
  const dep = splitLocal(journey.departLocal).time;
  const arr = splitLocal(journey.arriveLocal).time;
  const days = dayDelta(journey);
  const { hours, minutes } = durationParts(journey.durationMin);
  const short = t('results.durationShort', { hours, minutes: String(minutes).padStart(2, '0') });
  const stops = t('results.stops', { count: journey.intermediateStops });
  const tagLabel = (tag: JourneyTag) => t(`results.tag.${tag}`);

  const label = rowSentence([
    t('results.a11y.row', {
      train: journey.trainCode,
      from: fromName,
      to: toName,
      dep,
      arr: journey.arrivalIsEstimate ? t('results.a11y.approxArr', { time: arr }) : arr,
      day: days > 0 ? t('results.a11y.nextDay', { count: days }) : '',
      duration: t('results.duration', { hours, minutes }),
    }),
    t('results.a11y.facts', { stops, km: journey.distanceKm }),
    ...tags.map(tagLabel),
    ...(statusLabel ? [statusLabel] : []),
  ]);

  return (
    <Card onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={t('results.a11y.open')} className="gap-3">
      <View className="flex-row flex-wrap items-center gap-2">
        <TrainStub code={journey.trainCode} />
        <View className="flex-1" />
        {tags.map((tag) => (
          <Tag key={tag} label={tagLabel(tag)} tone={tag === 'fastest' ? 'go' : 'neutral'} icon={tag === 'overnight' ? Moon : undefined} />
        ))}
        {status}
      </View>
      <RouteLine dep={dep} arr={arr} arrApprox={journey.arrivalIsEstimate} duration={short} />
      <View className="flex-row items-start justify-between gap-3">
        <Text variant="footnote" className="shrink text-ink-2">
          {fromName}
        </Text>
        <View className="shrink flex-row flex-wrap items-center justify-end gap-1.5">
          <Text variant="footnote" className="text-right text-ink-2">
            {toName}
          </Text>
          {days > 0 ? (
            <Text variant="caption" className="text-ink">
              {t('results.dayBadge', { count: days })}
            </Text>
          ) : null}
        </View>
      </View>
      <Text variant="footnote" className="text-ink-2">
        {stops}
        {' · '}
        {t('results.distance', { km: journey.distanceKm })}
      </Text>
    </Card>
  );
}

export { JourneyRow };
export type { JourneyRowProps };
