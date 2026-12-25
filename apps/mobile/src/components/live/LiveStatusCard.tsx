import { DELAYED_FROM_MIN, type RunDetailDto } from '@vr/core';
import { router } from 'expo-router';
import { ChevronRight, TriangleAlert } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { arrivalText } from '../../lib/live-join';
import { capitalize, placeLabel, runPlace, statusLabel, statusTone } from '../../lib/live-format';
import { Icon } from '../ui/icon';
import { Tap } from '../ui/tap';
import { Text } from '../ui/text';
import { LiveLocator } from './LiveLocator';
import { StatusPill } from './StatusPill';

type LiveStatusCardProps = {
  run: RunDetailDto;
  /** The passenger's alighting station, for the arrival line (default: the terminus). */
  to?: string | undefined;
  lang: string;
  nameOf(code: string): string;
  /** When the reading the card shows is from: `HH:mm`, with `dd/MM` when that is not today. */
  updatedAt: string;
  /** `28/12`: the run's date, when it is not the one a reader would assume. */
  runDate?: string | null;
};

/**
 * The train detail's live card: status pill, the locator headed by the km (or the section, on a
 * line without km markers), the expected arrival, a link to the incident holding the train, and
 * an honest "estimated" note.
 */
function LiveStatusCard({ run, to, lang, nameOf, updatedAt, runDate = null }: LiveStatusCardProps) {
  const { t } = useTranslation();
  const tone = statusTone(run.status);
  const onLine = run.phase === 'running' || run.phase === 'stopped';
  const place = runPlace(run);
  const heading = place ? capitalize(placeLabel(t, place, nameOf)) : null;
  const arrival = arrivalText(t, run, to, nameOf);
  const incident = run.incidents.find((i) => run.incidentIds.includes(i.id));
  const stoppedLate = run.status === 'stopped' && run.delayMin >= DELAYED_FROM_MIN;

  return (
    <View className="gap-4 rounded-card bg-surface p-4">
      {runDate ? <Text variant="headline">{t('live.runDate', { date: runDate })}</Text> : null}
      <View className="flex-row flex-wrap items-center gap-x-3 gap-y-2">
        <StatusPill status={run.status} delayMin={run.delayMin} />
        {stoppedLate ? (
          <Text variant="footnote" className="text-ink-2">
            {statusLabel(t, 'delayed', run.delayMin)}
          </Text>
        ) : null}
      </View>
      {onLine && run.prev && run.next ? (
        <LiveLocator
          prev={{ name: nameOf(run.prev.code), km: run.prev.km }}
          next={{ name: nameOf(run.next.code), km: run.next.km }}
          trainKm={run.km}
          kmLabel={run.kmLabel}
          heading={heading}
          incident={incident ?? null}
          tone={tone}
        />
      ) : onLine && heading ? (
        <Text variant="title" className="text-2xl">
          {heading}
        </Text>
      ) : null}
      {arrival ? <Text variant="body">{arrival}</Text> : null}
      {incident ? (
        <Tap
          className="min-h-12 flex-row items-center gap-2 rounded-control bg-danger-soft px-3 py-2"
          onPress={() => router.push({ pathname: '/incident/[id]', params: { id: incident.id } })}
          accessibilityRole="link"
          accessibilityLabel={lang === 'vi' ? incident.titleVi : incident.titleEn}
        >
          <Icon as={TriangleAlert} size={20} className="text-danger" />
          <Text variant="footnote" className="flex-1 font-medium text-danger">
            {lang === 'vi' ? incident.titleVi : incident.titleEn}
          </Text>
          <Icon as={ChevronRight} size={18} className="text-danger" />
        </Tap>
      ) : null}
      <Text variant="caption" className="text-ink-2">
        {t('live.estimate', { time: updatedAt })}
      </Text>
    </View>
  );
}

export { LiveStatusCard };
export type { LiveStatusCardProps };
