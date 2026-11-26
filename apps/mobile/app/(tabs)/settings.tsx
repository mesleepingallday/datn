import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { createApi } from '../../src/lib/api';
import { isValidApiUrl, planConnectionTest } from '../../src/lib/config';
import type { Lang } from '../../src/lib/i18n';
import { useSettings } from '../../src/state/settings';
import { colors, space, TOUCH } from '../../src/theme';

type Check = 'idle' | 'checking' | 'ok' | 'failed';

export default function SettingsScreen() {
  const { t } = useTranslation();
  const { lang, setLang, apiUrl, apiUrlOverride, setApiUrlOverride } = useSettings();
  const [draft, setDraft] = useState(apiUrlOverride ?? '');
  const [invalid, setInvalid] = useState(false);
  const [check, setCheck] = useState<Check>('idle');
  const [saved, setSaved] = useState(false);
  // Bumped on every edit/save/reset/test so a late health result for an older draft is ignored.
  const run = useRef(0);

  const save = () => {
    run.current += 1;
    const value = draft.trim();
    if (value === '') {
      setApiUrlOverride(null);
      setInvalid(false);
      setSaved(true);
    } else if (isValidApiUrl(value)) {
      setApiUrlOverride(value);
      setInvalid(false);
      setSaved(true);
    } else {
      setInvalid(true);
      setSaved(false);
    }
    setCheck('idle');
  };

  const reset = () => {
    run.current += 1;
    setSaved(false);
    setApiUrlOverride(null);
    setDraft('');
    setInvalid(false);
    setCheck('idle');
  };

  const test = async () => {
    const id = ++run.current;
    const plan = planConnectionTest(draft, process.env.EXPO_PUBLIC_API_URL);
    setSaved(false);
    if (!plan.valid) {
      setInvalid(true);
      setCheck('idle');
      return;
    }
    setInvalid(false);
    setApiUrlOverride(plan.override);
    setCheck('checking');
    const ok = await createApi(plan.url).health();
    if (id === run.current) setCheck(ok ? 'ok' : 'failed');
  };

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

      <Text style={styles.label}>{t('settings.apiUrl')}</Text>
      <TextInput
        style={styles.input}
        value={draft}
        onChangeText={(v) => {
          run.current += 1;
          setDraft(v);
          setInvalid(false);
          setSaved(false);
          setCheck('idle');
        }}
        placeholder={apiUrl}
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
      />
      <Text style={styles.hint}>{t('settings.apiUrlHint')}</Text>
      {invalid ? <Text style={styles.error}>{t('settings.apiUrlInvalid')}</Text> : null}
      {saved ? <Text style={styles.ok}>{t('settings.saved')}</Text> : null}
      <View style={styles.buttons}>
        <Pressable style={styles.primary} onPress={save} accessibilityRole="button">
          <Text style={styles.primaryText}>{t('settings.save')}</Text>
        </Pressable>
        <Pressable style={styles.secondary} onPress={reset} accessibilityRole="button">
          <Text style={styles.secondaryText}>{t('settings.reset')}</Text>
        </Pressable>
      </View>

      <Pressable style={styles.secondary} onPress={() => void test()} accessibilityRole="button">
        <Text style={styles.secondaryText}>{t('settings.testConnection')}</Text>
      </Pressable>
      {check === 'checking' ? <Text style={styles.hint}>{t('common.loading')}</Text> : null}
      {check === 'ok' ? <Text style={styles.ok}>{t('settings.connected')}</Text> : null}
      {check === 'failed' ? <Text style={styles.error}>{t('settings.notConnected')}</Text> : null}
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
  input: {
    minHeight: TOUCH,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.card,
    paddingHorizontal: space.md,
    fontSize: 16,
    color: colors.text,
  },
  hint: { fontSize: 13, color: colors.muted },
  error: { fontSize: 14, color: colors.danger },
  ok: { fontSize: 14, color: colors.success },
  buttons: { flexDirection: 'row', gap: space.sm },
  primary: {
    flex: 1,
    minHeight: TOUCH,
    borderRadius: 8,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { color: colors.onPrimary, fontSize: 16, fontWeight: '600' },
  secondary: {
    flex: 1,
    minHeight: TOUCH,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.md,
  },
  secondaryText: { color: colors.primary, fontSize: 16, fontWeight: '600' },
});
