import type { IncidentDetailDto } from '@vr/core';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Check, ExternalLink, Map as MapIcon } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Linking, ScrollView, View } from 'react-native';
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
import { Tap } from '../../src/components/ui/tap';
import { Text } from '../../src/components/ui/text';
import { Time } from '../../src/components/ui/time';
import { ApiError } from '../../src/lib/api';
import { cn } from '../../src/lib/utils';
import { localName } from '../../src/lib/i18n';
import { incidentSteps, sortAffectedRuns } from '../../src/lib/incident';
import { newsSource, sectionLabel, vnDayMonth, vnStamp, vnTime } from '../../src/lib/live-format';
import { useFollows } from '../../src/state/follows';
import { useIncident, useStationIndex } from '../../src/state/queries';
import { useSettings } from '../../src/state/settings';

/** `stale`: the news went quiet, so the last stage heard of is not shown as the current one. */
function Stepper({ stage, stale }: { stage: IncidentDetailDto['stage']; stale: boolean }) {
  const { t } = useTranslation();
  const steps = incidentSteps(stage).map((s) => (stale && s.state === 'current' ? { ...s, state: 'last' as const } : s));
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
              s.state === 'last' && 'border-2 border-ink-3',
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

function SourceLine({ source }: { source: IncidentDetailDto['updates'][number]['source'] | undefined }) {
  const { t } = useTranslation();
  const line = newsSource(t, source);
  if (!line) return null;
  const { label, url } = line;
  if (!url)
    return (
      <Text variant="footnote" className="text-ink-2">
        {label}
      </Text>
    );
  return (
    <Tap
      className="min-h-12 flex-row items-center gap-2 self-start"
      onPress={() => void Linking.openURL(url).catch(() => {})}
      accessibilityRole="link"
      accessibilityLabel={label}
    >
      <Text variant="footnote" className="shrink text-go underline">
        {label}
      </Text>
      <Icon as={ExternalLink} size={16} className="text-go" />
    </Tap>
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
  // Withdrawn: what was shown or saved of it is not true any more.
  const gone = query.error instanceof ApiError && query.error.status === 404;
  if (query.isError && (!data || gone))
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
  const place = sectionLabel(data.km, data.kmEnd);
  // Both absent from an old server or a cached response.
  const stale = data.stale ?? false;
  const news = data.origin === 'news';
  const isOpen = data.stage === 'reopened' || data.stage === 'normal';
  const reopening = data.expectedClearAt ? vnTime(data.expectedClearAt) : '';
  const runs = sortAffectedRuns(data.affectedRuns);

  return (
    <Screen>
      {header}
      <ScrollView contentContainerClassName={contentClassName()} contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}>
        <View className="gap-5 pt-2">
          <CachedDataNote query={query} />
          <View className="gap-1">
            <Text variant="title" accessibilityRole="header">
              {title}
            </Text>
            <Text variant="body" className="text-ink-2">
              {t(`incident.kind.${data.kind}`)}
            </Text>
          </View>

          {stale ? (
            <View className="rounded-control bg-warn-soft px-3 py-2">
              <Text className="font-medium text-warn">{t('incident.noNews', { time: vnStamp(data.updatedAt) })}</Text>
            </View>
          ) : null}

          <Stepper stage={data.stage} stale={stale} />

          <View className="gap-3 rounded-card bg-surface p-4">
            <Text variant="title" className="text-2xl">
              {place}
            </Text>
            <Text>{t('incident.location', { km: place, between })}</Text>
            {stale || isOpen ? null : reopening ? (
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

          {/* The news does not say which trains it holds up: these only have to pass the place. An empty list
              (no fresh news, or the line is open again) does not mean that no train is late, so it is not shown. */}
          {news && runs.length === 0 ? null : (
            <InsetGroup
              title={
                news
                  ? `${t('incident.possibleTrains')} (${t('incident.possibleCount', { count: runs.length })})`
                  : `${t('incident.affectedTrains')} (${t('incident.affectedCount', { count: runs.length })})`
              }
            >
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
                  trailing={<StatusPill status={r.status} basis={r.basis} delayMin={r.delayMin} />}
                  onPress={() => router.push({ pathname: '/train/[code]', params: { code: r.trainCode, service: r.serviceDate } })}
                />
              ))}
            </InsetGroup>
          )}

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
                  <SourceLine source={u.source} />
                </View>
              ))}
            </View>
          </View>
        </View>
      </ScrollView>
    </Screen>
  );
}
