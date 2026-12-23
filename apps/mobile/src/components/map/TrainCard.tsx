import type { NetworkLineDto, RunSummaryDto } from '@vr/core';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { localName } from '../../lib/i18n';
import { statusTone, vnDayMonth, vnTime } from '../../lib/live-format';
import { betweenText, legSpeed, minutesText, runStatusText, whereNow } from '../../lib/map/train-list';
import { cn } from '../../lib/utils';
import { useSettings } from '../../state/settings';
import { Frame, type Placement } from '../live/MapLiveSheet';
import { StatusPill } from '../live/StatusPill';
import { Button } from '../ui/button';
import { Text } from '../ui/text';
import { StaleNote, type Stale } from './StaleNote';

type TrainCardProps = {
  run: RunSummaryDto;
  /** The moment shown, and the one `run` was read at. */
  at: Date;
  readAt: Date;
  line: NetworkLineDto | undefined;
  nameOf(code: string): string;
  stale: Stale | null;
  following: boolean;
  /** Left out where there is no map to follow it on. */
  onFollow?(on: boolean): void;
  placement: Placement;
  onClose(): void;
};

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <Text variant="footnote" className="text-ink-2">
      {label}: <Text variant="footnote" className="font-medium">{value}</Text>
    </Text>
  );
}

/** The selected train: its line, where it is, its next stop, its speed, and what to do with it. */
export function TrainCard({ run, at, readAt, line, nameOf, stale, following, onFollow, placement, onClose }: TrainCardProps) {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const where = whereNow(run, at);
  const standing = where?.kind === 'at';
  const due = where?.kind === 'due';
  const place = standing
    ? t('map.standingAt', { station: nameOf(where.code) })
    : due
      ? t('map.dueAt', { station: nameOf(where.code) })
      : betweenText(t, run, nameOf);
  // The km is that of the last reading, which is not where a train is that has got to its stop since.
  const km = (standing && !run.atStationCode) || due ? undefined : run.kmLabel?.replace(' ', '\u00a0');
  // While it stands, `nextStop` is the station it is at: its time there is the departure.
  const leaves = standing && where.code !== run.terminusCode && run.nextStop?.expectedAt ? vnTime(run.nextStop.expectedAt) : null;
  const speed = standing || due ? null : legSpeed(run, readAt);
  const status = runStatusText(t, run);
  return (
    <Frame
      placement={placement}
      label={`${run.trainCode}, ${status}`}
      onClose={onClose}
      footer={
        <View className="flex-row gap-2">
          {onFollow ? (
            <Button
              variant="secondary"
              className="flex-1 px-2"
              label={t(following ? 'map.followStop' : 'map.follow')}
              onPress={() => onFollow(!following)}
            />
          ) : null}
          <Button
            className="flex-1 px-2"
            label={t('map.trainDetails')}
            onPress={() => router.push({ pathname: '/train/[code]', params: { code: run.trainCode, service: run.serviceDate } })}
          />
        </View>
      }
    >
      <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
        <Text variant="title" accessibilityRole="header">
          {run.trainCode}
        </Text>
        <StatusPill status={run.status} delayMin={run.delayMin} label={status} />
      </View>
      <Text variant="footnote" className="text-ink-2">
        {[line ? t('map.lineName', { line: localName(line, lang) }) : null, t('live.runDate', { date: vnDayMonth(run.serviceDate) })]
          .filter(Boolean)
          .join(' · ')}
      </Text>
      {stale ? <StaleNote stale={stale} /> : null}
      <View className="gap-0.5">
        {place || km ? (
          <Text variant="footnote" className={cn('font-medium', statusTone(run.status) === 'danger' && 'text-danger')}>
            {[place, km].filter(Boolean).join(', ')}
          </Text>
        ) : null}
        {where?.kind === 'ahead' ? (
          <Fact
            label={t('map.nextStop')}
            value={
              where.minutes === null || where.time === null
                ? t('map.nextStopUnknown', { station: nameOf(where.code) })
                : t('map.nextStopAt', { station: nameOf(where.code), time: where.time, duration: minutesText(t, where.minutes) })
            }
          />
        ) : null}
        {leaves ? <Fact label={t('map.leaves')} value={leaves} /> : null}
        {speed !== null ? <Fact label={t('map.speed')} value={t('map.kmh', { speed })} /> : null}
      </View>
    </Frame>
  );
}
