import { DELAYED_FROM_MIN, kmLabel, type RunDetailDto } from '@vr/core';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { arrivalStop } from '../../lib/live-join';
import { statusLabel, statusTone, vnTime } from '../../lib/live-format';
import { Text } from '../ui/text';
import { AlertLink } from './AlertLink';
import { LiveLocator } from './LiveLocator';
import { StatusPill } from './StatusPill';

type LiveStatusCardProps = {
  run: RunDetailDto;
  /** The passenger's alighting station, for the arrival line (default: the terminus). */
  to?: string | undefined;
  lang: string;
  nameOf(code: string): string;
  /** `HH:mm` of the reading the card shows. */
  updatedAt: string;
};

/**
 * The train detail's live card: status pill, the locator with the km as its headline, the
 * expected arrival, links to the incident holding the train and to news incidents on its route, and an honest "estimated" note.
 */
function LiveStatusCard({ run, to, lang, nameOf, updatedAt }: LiveStatusCardProps) {
  const { t } = useTranslation();
  const tone = statusTone(run.status, run.basis);
  const onLine = run.phase === 'running' || run.phase === 'stopped';
  const arrival = arrivalStop(run.stops, to);
  const incident = run.incidents.find((i) => run.incidentIds.includes(i.id));
  // Absent from an old server or a cached response. The run may have passed them since the news came out.
  const onRoute = run.incidents.filter((i) => (run.routeIncidentIds ?? []).includes(i.id));
  const stoppedLate = run.status === 'stopped' && run.delayMin >= DELAYED_FROM_MIN;

  let arrivalText: string | null = null;
  if (arrival && run.phase !== 'arrived') {
    const scheduled = vnTime(arrival.scheduledAt);
    const when = arrival.expectedAt ? vnTime(arrival.expectedAt) : '';
    const station = nameOf(arrival.stationCode);
    arrivalText = when ? t('live.arriveAt', { station, time: when, scheduled }) : t('live.arriveAtUnknown', { station, scheduled });
  }

  return (
    <View className="gap-4 rounded-card bg-surface p-4">
      <View className="flex-row flex-wrap items-center gap-x-3 gap-y-2">
        <StatusPill status={run.status} basis={run.basis} delayMin={run.delayMin} />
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
          incidentKm={incident ? incident.km : null}
          tone={tone}
        />
      ) : onLine ? (
        <Text variant="title" className="text-2xl">
          {kmLabel(run.km)}
        </Text>
      ) : null}
      {arrivalText ? <Text variant="body">{arrivalText}</Text> : null}
      {incident ? <AlertLink text={lang === 'vi' ? incident.titleVi : incident.titleEn} incidentId={incident.id} /> : null}
      {onRoute.map((i) => (
        <AlertLink key={i.id} text={t('live.incidentOnRoute', { title: lang === 'vi' ? i.titleVi : i.titleEn })} incidentId={i.id} />
      ))}
      <Text variant="caption" className="text-ink-2">
        {t('live.estimate', { time: updatedAt })}
      </Text>
    </View>
  );
}

export { LiveStatusCard };
export type { LiveStatusCardProps };
