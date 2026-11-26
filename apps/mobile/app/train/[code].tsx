import { router, Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ErrorView, LoadingView } from '../../src/components/StateViews';
import { StopList } from '../../src/components/StopList';
import { localName } from '../../src/lib/i18n';
import { useStationIndex, useTrain } from '../../src/state/queries';
import { useSettings } from '../../src/state/settings';
import { colors, space } from '../../src/theme';

export default function TrainScreen() {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const { code = '', from, to } = useLocalSearchParams<{ code?: string; from?: string; to?: string }>();
  const train = useTrain(code);
  const index = useStationIndex();

  const nameOf = (stationCode: string) => {
    const s = index.get(stationCode);
    return s ? localName(s, lang) : stationCode;
  };

  const title = train.data ? `${train.data.code} · ${localName(train.data, lang)}` : code;
  const header = <Stack.Screen options={{ headerShown: true, title, headerBackTitle: t('common.back') }} />;

  if (train.isPending)
    return (
      <>
        {header}
        <LoadingView />
      </>
    );
  if (train.isError)
    return (
      <>
        {header}
        <ErrorView error={train.error} onRetry={() => void train.refetch()} />
      </>
    );

  const { stops } = train.data;
  const first = stops[0];
  const last = stops[stops.length - 1];
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {header}
      {first && last ? (
        <Text style={styles.route}>
          {nameOf(first.stationCode)} → {nameOf(last.stationCode)}
        </Text>
      ) : null}
      <Text style={styles.note}>{t('train.noArrivalNote')}</Text>
      <StopList
          stops={stops}
          stationIndex={index}
          lang={lang}
          fromCode={from}
          toCode={to}
          onPressStation={(stationCode) => router.push({ pathname: '/station/[code]', params: { code: stationCode } })}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.md },
  route: { fontSize: 18, fontWeight: '600', color: colors.text },
  note: { fontSize: 13, color: colors.muted },
});
