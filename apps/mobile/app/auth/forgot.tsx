import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AuthShell, FormError } from '../../src/components/auth/AuthShell';
import { Button } from '../../src/components/ui/button';
import { Input } from '../../src/components/ui/input';
import { Text } from '../../src/components/ui/text';
import { useBusy } from '../../src/hooks/useBusy';
import { authErrorInfo } from '../../src/lib/auth-errors';
import { cleanEmail, isEmail } from '../../src/lib/auth-format';
import { useAuth } from '../../src/state/auth';

/** Ask for a reset code. The answer never says whether the address has an account. */
export default function Forgot() {
  const { t } = useTranslation();
  const { client } = useAuth();
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? '');
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const { busy, run } = useBusy();

  const submit = () =>
    run(async () => {
      setFormError(null);
      const address = cleanEmail(email);
      if (!isEmail(address)) {
        setFieldError(t('auth.errors.badEmail'));
        return;
      }
      const { error } = await client.emailOtp.requestPasswordReset({ email: address });
      if (error) {
        setFormError(t(authErrorInfo(error, 'send-code').key, authErrorInfo(error, 'send-code').params));
        return;
      }
      router.push({ pathname: '/auth/verify', params: { purpose: 'reset', to: address } });
    });

  return (
    <AuthShell title={t('auth.forgot.title')}>
      <Text className="text-ink-2">{t('auth.forgot.body')}</Text>
      <Input
        label={t('auth.email.emailLabel')}
        value={email}
        onChangeText={(v) => {
          setEmail(v);
          setFieldError(undefined);
        }}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="username"
        autoFocus
        editable={!busy}
        error={fieldError}
        returnKeyType="go"
        onSubmitEditing={() => void submit()}
      />
      <FormError message={formError} />
      <Button size="lg" label={t('auth.forgot.send')} loading={busy} onPress={() => void submit()} />
    </AuthShell>
  );
}
