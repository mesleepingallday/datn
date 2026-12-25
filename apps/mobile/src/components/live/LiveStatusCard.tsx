import { DELAYED_FROM_MIN, type RunDetailDto } from '@vr/core';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { arrivalText } from '../../lib/live-join';
import { capitalize, placeLabel, runPlace, statusLabel, statusTone } from '../../lib/live-format';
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
  /** When the reading the card shows is from: `HH:mm`, with `dd/MM` when that is not today. */
  updatedAt: string;
  /** `28/12`: the run's date, when it is not the one a reader would assume. */
  runDate?: string | null;
};

/**
 * The train detail's live card: status pill, the locator headed by the km (or the section, on a
 * line without km markers), the expected arrival, links to the incident holding the train and to
 * news incidents on its route, and an honest "estimated" note.
 */
function LiveStatusCard({ run, to, lang, nameOf, updatedAt, runDate = null }: LiveStatusCardProps) {
  const { t } = useTranslation();
  const tone = statusTone(run.status, run.basis);
  const onLine = run.phase === 'running' || run.phase === 'stopped';
  const place = runPlace(run);
  const heading = place ? capitalize(placeLabel(t, place, nameOf)) : null;
  const arrival = arrivalText(t, run, to, nameOf);
  const incident = run.incidents.find((i) => run.incidentIds.includes(i.id));
  // Absent from an old server or a cached response. The run may have passed them since the news came out.
  const onRoute = run.incidents.filter((i) => (run.routeIncidentIds ?? []).includes(i.id));
  const stoppedLate = run.status === 'stopped' && run.delayMin >= DELAYED_FROM_MIN;

  return (
    <View className="gap-4 rounded-card bg-surface p-4">
      {runDate ? <Text variant="headline">{t('live.runDate', { date: runDate })}</Text> : null}
      <View className="flex-row flex-wrap items-center gap-x-3 gap-y-2">
        <StatusPill status={run.status} basis={run.basis} delayMin={run.delayMin} />
        {stoppedLate ? (
          <Text variant="footnote" className="text-ink-2">
            {statusLabel(t, 'delayed', run.delayMin, run.basis)}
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
