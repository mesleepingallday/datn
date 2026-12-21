import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { AuthShell } from '../src/components/auth/AuthShell';
import { Text } from '../src/components/ui/text';

const SECTIONS = ['stored', 'why', 'where', 'howLong', 'rights', 'delete'] as const;

/** What is stored, why, where, how long, the person's rights, and how to delete. Plain text. */
export default function Privacy() {
  const { t } = useTranslation();
  return (
    <AuthShell title={t('auth.privacy.title')}>
      <Text className="text-ink-2">{t('auth.privacy.intro')}</Text>
      {SECTIONS.map((s) => (
        <View key={s} className="gap-1">
          <Text variant="headline" accessibilityRole="header">
            {t(`auth.privacy.${s}Title`)}
          </Text>
          <Text>{t(`auth.privacy.${s}Body`)}</Text>
        </View>
      ))}
    </AuthShell>
  );
}
