import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { Lang } from '../../src/lib/i18n';
import { useSettings } from '../../src/state/settings';
import { colors, space, TOUCH } from '../../src/theme';

export default function SettingsScreen() {
  const { t } = useTranslation();
  const { lang, setLang, setOnboarded } = useSettings();

  const langs: { code: Lang; label: string }[] = [
    { code: 'vi', label: t('settings.vietnamese') },
    { code: 'en', label: t('settings.english') },
  ];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.label}>{t('settings.language')}</Text>
      <View style={styles.segmented}>
        {langs.map((l) => (
          <Pressable
            key={l.code}
            style={[styles.segment, lang === l.code && styles.segmentActive]}
            onPress={() => setLang(l.code)}
            accessibilityRole="button"
            accessibilityState={{ selected: lang === l.code }}
          >
            <Text style={[styles.segmentText, lang === l.code && styles.segmentTextActive]}>{l.label}</Text>
          </Pressable>
        ))}
      </View>

      <Pressable style={styles.row} onPress={() => router.push('/settings/server')} accessibilityRole="button">
        <Text style={styles.rowText}>{t('settings.server')}</Text>
        <ChevronRight size={20} color={colors.muted} />
      </Pressable>
      {/* The guard in the root layout swaps the app for onboarding as soon as this flips. */}
      <Pressable style={styles.row} onPress={() => setOnboarded(false)} accessibilityRole="button">
        <Text style={styles.rowText}>{t('settings.replayIntro')}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.md },
  label: { fontSize: 14, color: colors.muted, fontWeight: '600' },
  segmented: { flexDirection: 'row', gap: space.sm },
  segment: {
    flex: 1,
    minHeight: TOUCH,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  segmentText: { fontSize: 16, color: colors.text },
  segmentTextActive: { color: colors.onPrimary, fontWeight: '600' },
  row: {
    minHeight: TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  rowText: { flex: 1, fontSize: 16, color: colors.text },
});
