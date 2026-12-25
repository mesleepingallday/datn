import { isValidLocalDate, type IncidentSummaryDto } from '@vr/core';
import { router, Tabs } from 'expo-router';
import { ChevronRight, Search, TriangleAlert } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CachedDataNote } from '../../src/components/CachedDataNote';
import { DemoClockBadge } from '../../src/components/live/DemoClockBadge';
import { StatusPill } from '../../src/components/live/StatusPill';
import { Button } from '../../src/components/ui/button';
import { Chip } from '../../src/components/ui/chip';
import { Icon } from '../../src/components/ui/icon';
import { Input } from '../../src/components/ui/input';
import { InsetGroup, ListRow } from '../../src/components/ui/list';
import { contentClassName, Screen } from '../../src/components/ui/screen';
import { ScreenHeader } from '../../src/components/ui/screen-header';
import { Text } from '../../src/components/ui/text';
import { useBreakpoint } from '../../src/hooks/useBreakpoint';
import { localName } from '../../src/lib/i18n';
import { arrivalText } from '../../src/lib/live-join';
import { sectionLabel, vnDayMonth } from '../../src/lib/live-format';
import { normalizeTrainCode, QUICK_TRAINS } from '../../src/lib/incident';
import type { Follow } from '../../src/lib/follows';
import { isUnconfirmed, momentLabel } from '../../src/lib/offline-cache';
import { useFollows } from '../../src/state/follows';
import { useIncidents, useStationIndex, useTrainLive } from '../../src/state/queries';
import { useSettings } from '../../src/state/settings';

function openTrain(code: string) {
  router.push({ pathname: '/train/[code]', params: { code } });
}

function openFollow({ trainCode, serviceDate, fromCode, toCode }: Follow) {
  const params = { code: trainCode, service: serviceDate, ...(fromCode ? { from: fromCode } : {}), ...(toCode ? { to: toCode } : {}) };
  router.push({ pathname: '/train/[code]', params });
}

function FollowRow({ follow }: { follow: Follow }) {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const index = useStationIndex();
  const query = useTrainLive(follow.trainCode, follow.serviceDate);
  const run = query.data && query.data.trainCode === follow.trainCode && query.data.serviceDate === follow.serviceDate ? query.data : undefined;
  const nameOf = (code: string) => {
    const station = index.get(code);
    return station ? localName(station, lang) : code;
  };
  const now = Date.now();
  const asOf = run && isUnconfirmed(query, now) ? t('live.updatedAt', { time: momentLabel(query.dataUpdatedAt, now) }) : null;
  const arrival = run ? arrivalText(t, run, follow.toCode, nameOf) : null;
  return (
    <ListRow
      title={follow.trainCode}
      subtitle={[t('live.runDate', { date: vnDayMonth(follow.serviceDate) }), arrival, asOf].filter(Boolean).join('\n')}
      trailing={
        <View className="flex-row items-center gap-1">
          {run ? <StatusPill status={run.status} basis={run.basis} delayMin={run.delayMin} /> : null}
          <Icon as={ChevronRight} size={18} className="text-ink-3" />
        </View>
      }
      onPress={() => openFollow(follow)}
    />
  );
}

function IncidentRow({ incident, lang }: { incident: IncidentSummaryDto; lang: string }) {
  const { t } = useTranslation();
  const title = lang === 'vi' ? incident.titleVi : incident.titleEn;
  return (
    <ListRow
      icon={TriangleAlert}
      tone="danger"
      title={title}
      subtitle={`${t(`incident.stage.${incident.stage}`)} · ${sectionLabel(incident.km, incident.kmEnd)}`}
      onPress={() => router.push({ pathname: '/incident/[id]', params: { id: incident.id } })}
    />
  );
}

export default function TrackScreen() {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const insets = useSafeAreaInsets();
  const wide = useBreakpoint() === 'expanded';
  const { follows, ready } = useFollows();
  const incidents = useIncidents(true);
  /** Saved, and the server has not answered: that there were none then says nothing about now. */
  const waiting = !incidents.isError && isUnconfirmed(incidents, Date.now());
  const [text, setText] = useState('');
  const code = normalizeTrainCode(text);
  const go = () => {
    if (code) openTrain(code);
  };
  const valid = follows.filter((f) => isValidLocalDate(f.serviceDate));

  return (
    <Screen>
      <Tabs.Screen options={{ headerShown: false }} />
      <ScrollView
        contentContainerClassName={contentClassName(wide)}
        contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}
        keyboardShouldPersistTaps="handled"
      >
        <ScreenHeader title={t('tabs.track')} />
        <DemoClockBadge className="mb-3" />
        <View className="gap-7 pt-1">
          <View className="gap-3">
            <Input
              label={t('track.lookupLabel')}
              icon={Search}
              value={text}
              onChangeText={setText}
              placeholder={t('track.placeholder')}
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="search"
              onSubmitEditing={go}
              onClear={() => setText('')}
            />
            <Button label={t('track.lookup')} disabled={!code} onPress={go} />
            <Text variant="footnote" className="text-ink-2">
              {t('track.quickPicks')}
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {QUICK_TRAINS.map((c) => (
                <Chip key={c} label={c} onPress={() => openTrain(c)} />
              ))}
            </View>
          </View>

          <View className="gap-2">
            <Text variant="headline" accessibilityRole="header">
              {t('track.followed')}
            </Text>
            {!ready ? null : valid.length === 0 ? (
              <View className="gap-1 rounded-card bg-surface p-4">
                <Text variant="headline">{t('track.emptyTitle')}</Text>
                <Text className="text-ink-2">{t('track.empty')}</Text>
              </View>
            ) : (
              <InsetGroup>
                {valid.map((f) => (
                  <FollowRow key={`${f.trainCode}@${f.serviceDate}`} follow={f} />
                ))}
              </InsetGroup>
            )}
          </View>

          <View className="gap-2">
            <Text variant="headline" accessibilityRole="header">
              {t('track.incidents')}
            </Text>
            <CachedDataNote query={incidents} live />
            {!incidents.data ? null : incidents.data.length === 0 ? waiting ? null : (
              <Text className="text-ink-2">{t('track.noIncidents')}</Text>
            ) : (
              <InsetGroup>
                {incidents.data.map((i) => (
                  <IncidentRow key={i.id} incident={i} lang={lang} />
                ))}
              </InsetGroup>
            )}
          </View>
        </View>
      </ScrollView>
    </Screen>
  );
}
