import { kmLabel, type IncidentDetailDto } from '@vr/core';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Check, Map as MapIcon } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DemoClockBadge } from '../../src/components/live/DemoClockBadge';
import { StatusPill } from '../../src/components/live/StatusPill';
import { CachedDataNote } from '../../src/components/CachedDataNote';
import { ErrorView, LoadingView } from '../../src/components/StateViews';
import { Button } from '../../src/components/ui/button';
import { Icon } from '../../src/components/ui/icon';
import { InsetGroup, ListRow } from '../../src/components/ui/list';
import { contentClassName, Screen } from '../../src/components/ui/screen';
import { ScreenHeader } from '../../src/components/ui/screen-header';
import { Text } from '../../src/components/ui/text';
import { Time } from '../../src/components/ui/time';
import { cn } from '../../src/lib/utils';
import { localName } from '../../src/lib/i18n';
import { incidentSteps, sortAffectedRuns } from '../../src/lib/incident';
import { vnDayMonth, vnTime } from '../../src/lib/live-format';
import { useFollows } from '../../src/state/follows';
import { useIncident, useStationIndex } from '../../src/state/queries';
import { useSettings } from '../../src/state/settings';

function Stepper({ stage }: { stage: IncidentDetailDto['stage'] }) {
  const { t } = useTranslation();
  const steps = incidentSteps(stage);
  return (
    <View className="gap-1 rounded-card bg-surface p-4" accessibilityLabel={`${t('incident.stageLabel')}: ${t(`incident.stage.${stage}`)}`}>
      <Text variant="footnote" className="pb-1 text-ink-2">
        {t('incident.stageLabel')}
      </Text>
      {steps.map((s) => (
        <View key={s.stage} className="min-h-10 flex-row items-center gap-3" accessible accessibilityLabel={`${s.n}. ${t(`incident.stage.${s.stage}`)}`} accessibilityState={{ selected: s.state === 'current' }}>
          <View
            className={cn(
              'h-8 w-8 items-center justify-center rounded-full',
              s.state === 'current' ? 'bg-go' : s.state === 'done' ? 'bg-go-soft' : 'bg-surface-2',
            )}
          >
            {s.state === 'done' ? (
              <Icon as={Check} size={16} className="text-go" />
            ) : (
              <Text variant="footnote" className={cn('font-semibold', s.state === 'current' ? 'text-on-go' : 'text-ink-2')}>
                {s.n}
              </Text>
            )}
          </View>
          <Text className={cn('flex-1', s.state === 'current' ? 'font-semibold text-ink' : s.state === 'done' ? 'text-ink' : 'text-ink-2')}>
            {t(`incident.stage.${s.stage}`)}
          </Text>
        </View>
      ))}
    </View>
  );
}

export default function IncidentScreen() {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const insets = useSafeAreaInsets();
  const { id = '' } = useLocalSearchParams<{ id?: string }>();
  const query = useIncident(id);
  const index = useStationIndex();
  const { isFollowing } = useFollows();
  const nameOf = (code: string) => {
    const s = index.get(code);
    return s ? localName(s, lang) : code;
  };

  const header = (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View className={contentClassName()}>
        <ScreenHeader variant="back" title={t('incident.title')} />
        <DemoClockBadge className="mb-2" />
      </View>
    </>
  );

  const data = query.data && query.data.id === id ? query.data : undefined;
  if (query.isError && !data)
    return (
      <Screen>
        {header}
        <ErrorView error={query.error} onRetry={() => void query.refetch()} />
      </Screen>
    );
  if (!data)
    return (
      <Screen>
        {header}
        <LoadingView />
      </Screen>
    );

  const title = lang === 'vi' ? data.titleVi : data.titleEn;
  const between = t('live.between', { a: nameOf(data.prevStationCode), b: nameOf(data.nextStationCode) });
  const reopening = data.expectedClearAt ? vnTime(data.expectedClearAt) : '';
  const runs = sortAffectedRuns(data.affectedRuns);

  return (
    <Screen>
      {header}
      <ScrollView contentContainerClassName={contentClassName()} contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}>
        <View className="gap-5 pt-2">
          <CachedDataNote query={query} live />
          <View className="gap-1">
            <Text variant="title" accessibilityRole="header">
              {title}
            </Text>
            <Text variant="body" className="text-ink-2">
              {t(`incident.kind.${data.kind}`)}
            </Text>
          </View>

          <Stepper stage={data.stage} />

          <View className="gap-3 rounded-card bg-surface p-4">
            <Text variant="title" className="text-2xl">
              {data.kmLabel || kmLabel(data.km)}
            </Text>
            <Text>{t('incident.location', { km: data.kmLabel || kmLabel(data.km), between })}</Text>
            {reopening ? (
              <View className="flex-row flex-wrap items-center gap-x-1">
                <Text className="font-medium">{t('incident.reopening', { time: '' }).trimEnd()}</Text>
                <Time value={reopening} size="body" />
              </View>
            ) : (
              <Text className="text-ink-2">{t('incident.reopeningUnknown')}</Text>
            )}
            <Button
              variant="secondary"
              icon={MapIcon}
              label={t('incident.viewOnMap')}
              onPress={() => router.navigate({ pathname: '/map', params: { incident: data.id, k: String(Date.now()) } })}
            />
          </View>

          <InsetGroup title={`${t('incident.affectedTrains')} (${t('incident.affectedCount', { count: runs.length })})`}>
            {runs.map((r) => (
              <ListRow
                key={`${r.trainCode}@${r.serviceDate}`}
                title={r.trainCode}
                subtitle={[
                  t('live.runDate', { date: vnDayMonth(r.serviceDate) }),
                  isFollowing(r.trainCode, r.serviceDate) ? t('incident.yourTrain') : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
                trailing={<StatusPill status={r.status} delayMin={r.delayMin} />}
                onPress={() => router.push({ pathname: '/train/[code]', params: { code: r.trainCode, service: r.serviceDate } })}
              />
            ))}
          </InsetGroup>

          <View className="gap-2">
            <Text variant="headline" accessibilityRole="header">
              {t('incident.updates')}
            </Text>
            <View className="gap-3 rounded-card bg-surface p-4">
              {data.updates.map((u, i) => (
                <View key={`${u.at}-${i}`} className="gap-0.5">
                  <View className="flex-row flex-wrap items-center gap-x-2">
                    <Time value={vnTime(u.at)} size="footnote" className="text-ink-2" />
                    <Text variant="footnote" className="font-medium text-ink-2">
                      {t(`incident.stage.${u.stage}`)}
                    </Text>
                  </View>
                  <Text>{lang === 'vi' ? u.messageVi : u.messageEn}</Text>
                </View>
              ))}
            </View>
          </View>
        </View>
      </ScrollView>
    </Screen>
  );
}
