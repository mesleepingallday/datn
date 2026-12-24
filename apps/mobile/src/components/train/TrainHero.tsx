import { Ticket } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { durationParts } from '../../lib/format';
import type { SegmentSummary } from '../../lib/timeline';
import { Button } from '../ui/button';
import { Text } from '../ui/text';
import { Time } from '../ui/time';
import { TrainStub } from '../ui/train-stub';

type TrainHeroProps = {
  code: string;
  name: string;
  /** The rail line's full name; absent until the network is loaded. */
  lineName?: string | undefined;
  /** The weekdays it runs (`trainDays`); null when daily. */
  days: string | null;
  summary: SegmentSummary | null;
  fromName: string;
  toName: string;
  onBook(): void;
  /** M4 slot: the live status card, between the segment and the booking button. */
  status?: ReactNode;
};

/** Train detail's top: the code stub, name, rail line and days, your segment in one block, and the booking button. */
export function TrainHero({ code, name, lineName, days, summary, fromName, toName, onBook, status }: TrainHeroProps) {
  const { t } = useTranslation();
  const duration = summary ? t('results.duration', durationParts(summary.durationMin)) : '';
  return (
    <View className="gap-4 pb-2 pt-1">
      <View className="flex-row flex-wrap items-center gap-3">
        <TrainStub code={code} size="md" />
        <Text variant="title" className="shrink" accessibilityRole="header">
          {name}
        </Text>
        {lineName || days ? (
          <View className="w-full gap-0.5">
            {lineName ? (
              <Text variant="footnote" className="text-ink-2">
                {t('train.line', { name: lineName })}
              </Text>
            ) : null}
            {days ? (
              <Text variant="footnote" className="text-ink-2">
                {`${t('train.operatingDays')}: ${days}`}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
      {summary ? (
        <View
          className="gap-2 rounded-card bg-surface p-4"
          accessible
          accessibilityLabel={t('train.segmentLabel', {
            from: fromName,
            to: toName,
            dep: summary.dep,
            arr: summary.arrApprox ? t('common.approxTime', { time: summary.arr }) : summary.arr,
            duration,
            km: summary.km,
          })}
        >
          <View className="flex-row flex-wrap items-baseline gap-x-2 gap-y-1">
            <Text variant="headline" className="shrink">
              {fromName}
            </Text>
            <Time value={summary.dep} size="timeline" />
            <Text variant="headline" className="text-ink-2">
              →
            </Text>
            <Text variant="headline" className="shrink">
              {toName}
            </Text>
            <Time value={summary.arr} approx={summary.arrApprox} size="timeline" />
          </View>
          <Text variant="footnote" className="text-ink-2">
            {t('train.segmentFacts', { duration, km: summary.km })}
          </Text>
        </View>
      ) : null}
      {status}
      <Button size="lg" icon={Ticket} label={t('train.book')} onPress={onBook} />
    </View>
  );
}
