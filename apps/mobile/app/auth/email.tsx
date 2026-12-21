import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AuthShell, FooterLink, FormError } from '../../src/components/auth/AuthShell';
import { PasswordInput } from '../../src/components/auth/PasswordInput';
import { Button } from '../../src/components/ui/button';
import { Input } from '../../src/components/ui/input';
import { Tap } from '../../src/components/ui/tap';
import { Text } from '../../src/components/ui/text';
import { useBusy } from '../../src/hooks/useBusy';
import { cleanEmail, isEmail } from '../../src/lib/auth-format';
import { authErrorInfo } from '../../src/lib/auth-errors';
import { useAuth } from '../../src/state/auth';

/** Log in with email and password. An unverified email gets a fresh code and goes to the code screen. */
export default function EmailLogin() {
  const { t } = useTranslation();
  const { client, refresh } = useAuth();
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? '');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState<string | undefined>();
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const { busy, run } = useBusy();

  const submit = () =>
    run(async () => {
      setFormError(null);
      const address = cleanEmail(email);
      const eErr = !isEmail(address) ? t(address ? 'auth.errors.badEmail' : 'auth.email.emailRequired') : undefined;
      const pErr = password ? undefined : t('auth.email.passwordRequired');
      setEmailError(eErr);
      setPasswordError(pErr);
      if (eErr || pErr) return;

      const { error } = await client.signIn.email({ email: address, password });
      if (!error) {
        await refresh();
        return;
      }
      const info = authErrorInfo(error, 'sign-in');
      if (info.unverified) {
        // The server sent a new code with the refusal.
        router.push({ pathname: '/auth/verify', params: { purpose: 'email-verification', to: address, notice: 'unverified' } });
        return;
      }
      setFormError(t(info.key, info.params));
    });

  return (
    <AuthShell title={t('auth.email.title')}>
      <Input
        label={t('auth.email.emailLabel')}
        value={email}
        onChangeText={(v) => {
          setEmail(v);
          setEmailError(undefined);
        }}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="username"
        autoFocus
        editable={!busy}
        error={emailError}
        returnKeyType="next"
      />
      <PasswordInput
        label={t('auth.email.passwordLabel')}
        value={password}
        onChangeText={(v) => {
          setPassword(v);
          setPasswordError(undefined);
        }}
        autoComplete="current-password"
        textContentType="password"
        editable={!busy}
        error={passwordError}
        returnKeyType="go"
        onSubmitEditing={() => void submit()}
      />
      <Tap
        className="-mt-3 min-h-12 justify-center self-start px-1"
        disabled={busy}
        onPress={() => router.push({ pathname: '/auth/forgot', params: { email: email.trim() } })}
        accessibilityRole="link"
        accessibilityLabel={t('auth.email.forgot')}
      >
        <Text className="font-semibold text-go">{t('auth.email.forgot')}</Text>
      </Tap>
      <FormError message={formError} />
      <Button size="lg" label={t('auth.email.submit')} loading={busy} onPress={() => void submit()} />
      <FooterLink
        prompt={t('auth.email.noAccount')}
        action={t('auth.email.createAccount')}
        disabled={busy}
        onPress={() => router.replace({ pathname: '/auth/register', params: { email: email.trim() } })}
      />
    </AuthShell>
  );
}
