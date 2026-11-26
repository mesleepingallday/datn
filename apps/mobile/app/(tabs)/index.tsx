import { vnToday } from '@vr/core';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { StationPicker } from '../../src/components/StationPicker';
import { formatDate } from '../../src/lib/format';
import { dateChoices, searchProblem } from '../../src/lib/search-form';
import { colors, space, TOUCH } from '../../src/theme';

export default function SearchScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ side?: string; station?: string; k?: string }>();
  const dates = dateChoices(vnToday());
  const [from, setFrom] = useState<string | null>(params.side === 'from' ? (params.station ?? null) : null);
  const [to, setTo] = useState<string | null>(params.side === 'to' ? (params.station ?? null) : null);
  const [date, setDate] = useState(dates[0]!);

  // Each navigation from a station screen carries a fresh `k`, a side and a station:
  // apply only that side so the other field stays as the user left it.
  useEffect(() => {
    if (!params.k || !params.station) return;
    if (params.side === 'from') setFrom(params.station);
    if (params.side === 'to') setTo(params.station);
  }, [params.k]);

  const problem = searchProblem(from, to);
  const chipLabel = (d: string, i: number) =>
    i === 0 ? t('search.today') : i === 1 ? t('search.tomorrow') : formatDate(d);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <StationPicker label={t('search.from')} value={from} onChange={setFrom} />
      <Pressable
        style={styles.swap}
        onPress={() => {
          setFrom(to);
          setTo(from);
        }}
        accessibilityRole="button"
      >
        <Text style={styles.swapText}>⇅ {t('search.swap')}</Text>
      </Pressable>
      <StationPicker label={t('search.to')} value={to} onChange={setTo} />

      <View style={styles.dates}>
        <Text style={styles.label}>{t('search.date')}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {dates.map((d, i) => (
            <Pressable
              key={d}
              style={[styles.chip, d === date && styles.chipActive]}
              onPress={() => setDate(d)}
              accessibilityRole="button"
              accessibilityState={{ selected: d === date }}
            >
              <Text style={[styles.chipText, d === date && styles.chipTextActive]}>{chipLabel(d, i)}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {problem === 'same' ? <Text style={styles.problem}>{t('search.problems.same')}</Text> : null}
      {problem === 'missing' ? <Text style={styles.problem}>{t('search.problems.missing')}</Text> : null}

      <Pressable
        style={[styles.submit, problem !== null && styles.submitDisabled]}
        disabled={problem !== null}
        onPress={() => router.push({ pathname: '/results', params: { from: from!, to: to!, date } })}
        accessibilityRole="button"
        accessibilityState={{ disabled: problem !== null }}
      >
        <Text style={styles.submitText}>{t('search.submit')}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.md },
  swap: { minHeight: TOUCH, alignSelf: 'flex-start', justifyContent: 'center', paddingHorizontal: space.sm },
  swapText: { color: colors.primary, fontSize: 16, fontWeight: '600' },
  dates: { gap: space.xs },
  label: { fontSize: 14, color: colors.muted, fontWeight: '600' },
  chips: { gap: space.sm },
  chip: {
    minHeight: TOUCH,
    paddingHorizontal: space.lg,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    justifyContent: 'center',
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 15, color: colors.text },
  chipTextActive: { color: colors.onPrimary, fontWeight: '600' },
  problem: { color: colors.danger, fontSize: 14 },
  submit: {
    minHeight: TOUCH,
    borderRadius: 8,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.sm,
  },
  submitDisabled: { backgroundColor: colors.disabled },
  submitText: { color: colors.onPrimary, fontSize: 17, fontWeight: '600' },
});
