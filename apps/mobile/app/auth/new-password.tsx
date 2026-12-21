import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { AuthShell, FormError } from '../../src/components/auth/AuthShell';
import { PasswordInput } from '../../src/components/auth/PasswordInput';
import { Button } from '../../src/components/ui/button';
import { Text } from '../../src/components/ui/text';
import { useBusy } from '../../src/hooks/useBusy';
import { authErrorInfo } from '../../src/lib/auth-errors';
import { MIN_PASSWORD } from '../../src/lib/auth-format';
import { clearResetCode, readResetCode } from '../../src/lib/reset-code';
import { useAuth } from '../../src/state/auth';

/** Choose a new password with the code just entered; on success the app signs in with it. */
export default function NewPassword() {
  const { t } = useTranslation();
  const { client, refresh } = useAuth();
  const { email = '' } = useLocalSearchParams<{ email?: string }>();
  const [password, setPassword] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const { busy, run } = useBusy();

  // No code in memory (the app was restarted here): start again.
  useEffect(() => {
    if (!readResetCode(email)) router.replace({ pathname: '/auth/forgot', params: { email } });
  }, [email]);

  const submit = () =>
    run(async () => {
      setFormError(null);
      if (password.length < MIN_PASSWORD) {
        setFieldError(t('auth.errors.shortPassword'));
        return;
      }
      const otp = readResetCode(email);
      if (!otp) {
        router.replace({ pathname: '/auth/forgot', params: { email } });
        return;
      }
      const { error } = await client.emailOtp.resetPassword({ email, otp, password });
      if (error) {
        const info = authErrorInfo(error, 'reset');
        if (info.expired) {
          clearResetCode();
          router.replace({ pathname: '/auth/forgot', params: { email } });
          return;
        }
        if (info.key === 'auth.errors.breached') setFieldError(t(info.key));
        else setFormError(t(info.key, info.params));
        return;
      }
      clearResetCode();
      const signedIn = await client.signIn.email({ email, password });
      if (signedIn.error) {
        // The password is saved; only the automatic log-in failed.
        router.replace({ pathname: '/auth/email', params: { email } });
        return;
      }
      await refresh();
    });

  return (
    <AuthShell title={t('auth.newPassword.title')}>
      <View className="gap-1.5">
        <PasswordInput
          label={t('auth.newPassword.label')}
          value={password}
          onChangeText={(v) => {
            setPassword(v);
            setFieldError(undefined);
          }}
          autoComplete="new-password"
          textContentType="newPassword"
          autoFocus
          editable={!busy}
          error={fieldError}
          returnKeyType="go"
          onSubmitEditing={() => void submit()}
        />
        {fieldError ? null : (
          <Text variant="footnote" className="px-1 text-ink-2">
            {t('auth.register.passwordHelp')}
          </Text>
        )}
      </View>
      <FormError message={formError} />
      <Button size="lg" label={t('auth.newPassword.submit')} loading={busy} onPress={() => void submit()} />
    </AuthShell>
  );
}
