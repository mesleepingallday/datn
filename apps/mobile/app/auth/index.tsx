import { router } from 'expo-router';
import { Mail, Phone, ServerOff } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { ArchShape } from '../../src/components/brand/ArchShape';
import { AuthShell, FormError, Notice } from '../../src/components/auth/AuthShell';
import { GoogleButton } from '../../src/components/auth/GoogleButton';
import { sceneSources } from '../../src/components/mascot/sources';
import { Button } from '../../src/components/ui/button';
import { Icon } from '../../src/components/ui/icon';
import { Tap } from '../../src/components/ui/tap';
import { Text } from '../../src/components/ui/text';
import { useTheme } from '../../src/design/theme';
import { isPhoneSignInEnabled } from '../../src/lib/config';
import { useAuth } from '../../src/state/auth';

const PHONE_SIGNIN = isPhoneSignInEnabled(process.env.EXPO_PUBLIC_PHONE_SIGNIN);

const ARCH_W = 96;
const ARCH_H = 120;

/** The welcome screen: the ways in (phone only when EXPO_PUBLIC_PHONE_SIGNIN=on), and the privacy and server links. */
export default function Welcome() {
  const { t } = useTranslation();
  const { scheme } = useTheme();
  const { notice, accountsDisabled } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <AuthShell header={false}>
      <View className="items-center pt-2">
        <ArchShape width={ARCH_W} height={ARCH_H} rise={0.62} baseRadius={12} source={sceneSources[scheme === 'dark' ? 'night' : 'day']} />
      </View>

      <View className="gap-2">
        <Text variant="largeTitle" accessibilityRole="header">
          {t('auth.welcome.title')}
        </Text>
        <Text className="text-ink-2">{t('auth.welcome.body')}</Text>
      </View>

      {notice === 'expired' ? <Notice message={t('auth.welcome.expired')} /> : null}

      {accountsDisabled ? (
        <View className="gap-2 rounded-card bg-surface-2 p-4" accessibilityRole="alert">
          <View className="flex-row items-center gap-2">
            <Icon as={ServerOff} size={20} className="text-danger" />
            <Text variant="headline" className="shrink">
              {t('auth.welcome.disabledTitle')}
            </Text>
          </View>
          <Text variant="footnote" className="text-ink-2">
            {t('auth.welcome.disabledBody')}
          </Text>
        </View>
      ) : (
        <View className="gap-3">
          <GoogleButton disabled={busy} onBusy={setBusy} onError={setError} />
          {PHONE_SIGNIN ? (
            <Button size="lg" variant="secondary" icon={Phone} label={t('auth.welcome.phone')} disabled={busy} onPress={() => router.push('/auth/phone')} />
          ) : null}
          <Button size="lg" variant="secondary" icon={Mail} label={t('auth.welcome.email')} disabled={busy} onPress={() => router.push('/auth/email')} />
          <FormError message={error} />
        </View>
      )}

      <View className="flex-1 justify-end gap-2">
        <Text variant="footnote" className="text-ink-2">
          {t('auth.welcome.consent')}{' '}
          <Text variant="footnote" className="font-semibold text-go underline" accessibilityRole="link" onPress={() => router.push('/privacy')}>
            {t('auth.welcome.privacy')}
          </Text>
        </Text>
        <Tap
          className="min-h-12 items-end justify-center self-end px-2"
          onPress={() => router.push('/settings/server')}
          accessibilityRole="button"
          accessibilityLabel={t('auth.welcome.changeServer')}
        >
          <Text className="font-semibold text-go">{t('auth.welcome.changeServer')}</Text>
        </Tap>
      </View>
    </AuthShell>
  );
}
