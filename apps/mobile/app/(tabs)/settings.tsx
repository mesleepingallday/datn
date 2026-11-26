import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { isValidApiUrl } from '../../src/lib/config';
import type { Lang } from '../../src/lib/i18n';
import { useApi } from '../../src/state/queries';
import { useSettings } from '../../src/state/settings';
import { colors, space, TOUCH } from '../../src/theme';

type Check = 'idle' | 'checking' | 'ok' | 'failed';

export default function SettingsScreen() {
  const { t } = useTranslation();
  const { lang, setLang, apiUrl, apiUrlOverride, setApiUrlOverride } = useSettings();
  const api = useApi();
  const [draft, setDraft] = useState(apiUrlOverride ?? '');
  const [invalid, setInvalid] = useState(false);
  const [check, setCheck] = useState<Check>('idle');

  const save = () => {
    const value = draft.trim();
    if (value === '') {
      setApiUrlOverride(null);
      setInvalid(false);
    } else if (isValidApiUrl(value)) {
      setApiUrlOverride(value);
      setInvalid(false);
    } else {
      setInvalid(true);
    }
    setCheck('idle');
  };

  const reset = () => {
    setApiUrlOverride(null);
    setDraft('');
    setInvalid(false);
    setCheck('idle');
  };

  const test = async () => {
    setCheck('checking');
    setCheck((await api.health()) ? 'ok' : 'failed');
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
          setDraft(v);
          setInvalid(false);
        }}
        placeholder={apiUrl}
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
      />
      <Text style={styles.hint}>{t('settings.apiUrlHint')}</Text>
      {invalid ? <Text style={styles.error}>{t('settings.apiUrlInvalid')}</Text> : null}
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
