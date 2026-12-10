import { vnToday } from '@vr/core';
import { router } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { Settings } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { StationField } from '../../src/components/StationPicker';
import { useTheme } from '../../src/design/theme';
import { formatDate } from '../../src/lib/format';
import { effectiveDate, type Side } from '../../src/lib/search-draft';
import { dateChoices, searchProblem } from '../../src/lib/search-form';
import { useRecents, useSearchDraft } from '../../src/state/search-draft';
import { colors, space, TOUCH } from '../../src/theme';

export default function HomeScreen() {
  const { t } = useTranslation();
  const { draft, swap, setDate } = useSearchDraft();
  const { addRecent } = useRecents();
  const today = vnToday();
  const dates = dateChoices(today);
  const date = effectiveDate(draft, today);
  const { from, to } = draft;

  const problem = searchProblem(from, to);
  const chipLabel = (d: string, i: number) =>
    i === 0 ? t('search.today') : i === 1 ? t('search.tomorrow') : formatDate(d);
  const pick = (side: Side) => router.push({ pathname: '/pick-station', params: { side } });

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Tabs.Screen options={HEADER} />
      <StationField label={t('search.from')} value={from} onPress={() => pick('from')} />
      <Pressable style={styles.swap} onPress={swap} accessibilityRole="button">
        <Text style={styles.swapText}>⇅ {t('search.swap')}</Text>
      </Pressable>
      <StationField label={t('search.to')} value={to} onPress={() => pick('to')} />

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
        onPress={() => {
          if (!from || !to) return;
          addRecent({ from, to });
          router.push({ pathname: '/results', params: { from, to, date } });
        }}
        accessibilityRole="button"
        accessibilityState={{ disabled: problem !== null }}
      >
        <Text style={styles.submitText}>{t('search.submit')}</Text>
      </Pressable>
    </ScrollView>
  );
}

/** The way into Settings until Home gets its own header. */
const HEADER = { headerRight: () => <SettingsButton /> };

function SettingsButton() {
  const { t } = useTranslation();
  const { colors: tokens } = useTheme();
  return (
    <Pressable
      style={styles.settings}
      onPress={() => router.push('/settings')}
      accessibilityRole="button"
      accessibilityLabel={t('settings.title')}
    >
      <Settings size={22} color={tokens.ink} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.md },
  settings: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center', marginRight: space.xs },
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
