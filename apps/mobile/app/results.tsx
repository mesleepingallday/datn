import { router, useLocalSearchParams, type Href } from 'expo-router';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { JourneyCard } from '../src/components/JourneyCard';
import { EmptyView, ErrorView, LoadingView } from '../src/components/StateViews';
import { formatDate } from '../src/lib/format';
import { localName } from '../src/lib/i18n';
import { useSearch, useStationIndex } from '../src/state/queries';
import { useSettings } from '../src/state/settings';
import { colors, space } from '../src/theme';

export default function ResultsScreen() {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const { from = '', to = '', date } = useLocalSearchParams<{ from?: string; to?: string; date?: string }>();
  const index = useStationIndex();
  const search = useSearch({ from, to, date });

  const nameOf = (code: string) => {
    const s = index.get(code);
    return s ? localName(s, lang) : code;
  };
  const fromName = nameOf(from);
  const toName = nameOf(to);
  const header = `${fromName} → ${toName}${date ? ` · ${formatDate(date)}` : ''}`;

  if (search.isPending) return <LoadingView />;
  if (search.isError) return <ErrorView error={search.error} onRetry={() => void search.refetch()} />;

  const journeys = search.data;
  return (
    <View style={styles.screen}>
      <Text style={styles.header}>{header}</Text>
      {journeys.length === 0 ? (
        <EmptyView message={t('results.empty')} />
      ) : (
        <FlatList
          data={journeys}
          keyExtractor={(j) => `${j.trainCode}-${j.serviceDate}`}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <JourneyCard
              journey={item}
              fromName={fromName}
              toName={toName}
              onPress={() =>
                router.push(
                  `/train/${encodeURIComponent(item.trainCode)}?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}` as Href,
                )
              }
            />
          )}
          ListFooterComponent={
            journeys.some((j) => j.arrivalIsEstimate) ? (
              <Text style={styles.note}>~ {t('results.estimateNote')}</Text>
            ) : undefined
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { fontSize: 17, fontWeight: '600', color: colors.text, padding: space.lg, paddingBottom: space.sm },
  list: { padding: space.lg, gap: space.md },
  note: { fontSize: 13, color: colors.muted, paddingTop: space.sm },
});
