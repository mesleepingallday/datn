import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ErrorView, LoadingView } from '../../src/components/StateViews';
import { formatMinutes } from '../../src/lib/format';
import { localName } from '../../src/lib/i18n';
import { useStation, useStationIndex, useStationTrains } from '../../src/state/queries';
import { useSearchDraft } from '../../src/state/search-draft';
import { useSettings } from '../../src/state/settings';
import { colors, space, TOUCH } from '../../src/theme';

export default function StationScreen() {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const { setStation } = useSearchDraft();
  const { code = '' } = useLocalSearchParams<{ code?: string }>();
  const station = useStation(code);
  const calls = useStationTrains(code);
  const index = useStationIndex();

  const nameOf = (stationCode: string) => {
    const s = index.get(stationCode);
    return s ? localName(s, lang) : stationCode;
  };

  const title = station.data ? localName(station.data, lang) : code;
  const header = <Stack.Screen options={{ headerShown: true, title, headerBackTitle: t('common.back') }} />;

  const failed = station.isError ? station : calls.isError ? calls : null;
  if (failed)
    return (
      <>
        {header}
        <ErrorView
          error={failed.error}
          onRetry={() => {
            void station.refetch();
            void calls.refetch();
          }}
        />
      </>
    );
  const s = station.data;
  if (!s || !calls.data)
    return (
      <>
        {header}
        <LoadingView />
      </>
    );
  const trains = calls.data;
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {header}
      <View style={styles.card}>
        <Text style={styles.name}>{localName(s, lang)}</Text>
        <Text style={styles.muted}>
          {s.code} · {s.province}
        </Text>
        {s.facilities.length > 0 ? (
          <Text style={styles.muted}>
            {t('station.facilities')}: {s.facilities.join(', ')}
          </Text>
        ) : null}
      </View>

      <View style={styles.actions}>
        <ActionButton
          label={t('station.departFromHere')}
          onPress={() => {
            setStation('from', s.code);
            router.dismissTo('/');
          }}
        />
        <ActionButton
          label={t('station.arriveHere')}
          onPress={() => {
            setStation('to', s.code);
            router.dismissTo('/');
          }}
        />
        <ActionButton
          label={t('station.showOnMap')}
          onPress={() => router.navigate({ pathname: '/map', params: { focus: s.code, k: String(Date.now()) } })}
        />
      </View>

      <Text style={styles.section}>{t('station.trains')}</Text>
      {trains.length === 0 ? <Text style={styles.muted}>{t('station.noTrains')}</Text> : null}
      {trains.map((c) => (
        <Pressable
          key={c.trainCode}
          style={styles.call}
          onPress={() => router.push({ pathname: '/train/[code]', params: { code: c.trainCode } })}
          accessibilityRole="button"
        >
          <Text style={styles.code}>{c.trainCode}</Text>
          <Text style={styles.route}>
            {nameOf(c.originCode)} → {nameOf(c.terminusCode)}
          </Text>
          <Text style={styles.time}>{formatMinutes(c.depMin ?? c.arrMin)}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function ActionButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable style={styles.action} onPress={onPress} accessibilityRole="button">
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.md },
  card: {
    backgroundColor: colors.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.lg,
    gap: space.xs,
  },
  name: { fontSize: 22, fontWeight: '700', color: colors.text },
  muted: { fontSize: 14, color: colors.muted },
  actions: { gap: space.sm },
  action: {
    minHeight: TOUCH,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: { color: colors.primary, fontSize: 16, fontWeight: '600' },
  section: { fontSize: 16, fontWeight: '700', color: colors.text, marginTop: space.sm },
  call: {
    minHeight: TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.card,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
  },
  code: { fontSize: 16, fontWeight: '700', color: colors.primary, minWidth: 48 },
  route: { flex: 1, fontSize: 14, color: colors.text },
  time: { fontSize: 16, fontWeight: '600', color: colors.text },
});
