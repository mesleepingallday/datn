import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../lib/api';
import { useSettings } from '../state/settings';
import { colors, space, TOUCH } from '../theme';

const KNOWN_CODES = ['NETWORK', 'BAD_RESPONSE', 'STATION_NOT_FOUND', 'TRAIN_NOT_FOUND', 'AMBIGUOUS_STATION'];

export function LoadingView() {
  const { t } = useTranslation();
  return (
    <View style={styles.center} accessibilityRole="progressbar">
      <ActivityIndicator color={colors.primary} />
      <Text style={styles.muted}>{t('common.loading')}</Text>
    </View>
  );
}

export function EmptyView({ message }: { message: string }) {
  return (
    <View style={styles.center}>
      <Text style={styles.muted}>{message}</Text>
    </View>
  );
}

export function ErrorView({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useTranslation();
  const { apiUrl } = useSettings();
  const code = error instanceof ApiError ? error.code : null;
  const message = code !== null && KNOWN_CODES.includes(code) ? t(`errors.${code}`) : t('errors.fallback');
  const showUrl = code === 'NETWORK' || code === 'BAD_RESPONSE';
  return (
    <View style={styles.center}>
      <Text style={styles.error}>{message}</Text>
      {showUrl ? <Text style={styles.url}>{apiUrl}</Text> : null}
      <Pressable style={styles.button} onPress={onRetry} accessibilityRole="button">
        <Text style={styles.buttonText}>{t('common.retry')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.md },
  muted: { color: colors.muted, fontSize: 15, textAlign: 'center' },
  error: { color: colors.danger, fontSize: 16, textAlign: 'center' },
  url: { color: colors.muted, fontSize: 14, textAlign: 'center' },
  button: {
    minHeight: TOUCH,
    paddingHorizontal: space.xl,
    borderRadius: 8,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { color: colors.onPrimary, fontSize: 16, fontWeight: '600' },
});
