import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { AuthShell, FooterLink, FormError } from '../../src/components/auth/AuthShell';
import { PasswordInput } from '../../src/components/auth/PasswordInput';
import { Button } from '../../src/components/ui/button';
import { Input } from '../../src/components/ui/input';
import { Text } from '../../src/components/ui/text';
import { useBusy } from '../../src/hooks/useBusy';
import { authErrorInfo } from '../../src/lib/auth-errors';
import { cleanEmail, isEmail, MIN_PASSWORD } from '../../src/lib/auth-format';
import { useAuth } from '../../src/state/auth';

/** Create an email account. On success a code goes to the address; whether the address was new looks the same. */
export default function Register() {
  const { t } = useTranslation();
  const { client } = useAuth();
  const params = useLocalSearchParams<{ email?: string }>();
  const [name, setName] = useState('');
  const [email, setEmail] = useState(params.email ?? '');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ name?: string; email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const { busy, run } = useBusy();

  const submit = () =>
    run(async () => {
      setFormError(null);
      const address = cleanEmail(email);
      const next = {
        name: name.trim() ? undefined : t('auth.register.nameRequired'),
        email: isEmail(address) ? undefined : t('auth.errors.badEmail'),
        password: password.length >= MIN_PASSWORD ? undefined : t('auth.errors.shortPassword'),
      };
      setErrors(next);
      if (next.name || next.email || next.password) return;

      const { error } = await client.signUp.email({ name: name.trim(), email: address, password });
      if (error) {
        const info = authErrorInfo(error, 'sign-up');
        if (info.key === 'auth.errors.breached' || info.key === 'auth.errors.shortPassword') setErrors({ password: t(info.key) });
        else if (info.key === 'auth.errors.badEmail') setErrors({ email: t(info.key) });
        else setFormError(t(info.key, info.params));
        return;
      }
      router.push({ pathname: '/auth/verify', params: { purpose: 'email-verification', to: address } });
    });

  return (
    <AuthShell title={t('auth.register.title')}>
      <Input
        label={t('auth.register.nameLabel')}
        value={name}
        onChangeText={(v) => {
          setName(v);
          setErrors((e) => ({ ...e, name: undefined }));
        }}
        autoComplete="name"
        textContentType="name"
        autoCapitalize="words"
        autoFocus
        editable={!busy}
        error={errors.name}
        returnKeyType="next"
      />
      <Input
        label={t('auth.register.emailLabel')}
        value={email}
        onChangeText={(v) => {
          setEmail(v);
          setErrors((e) => ({ ...e, email: undefined }));
        }}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        editable={!busy}
        error={errors.email}
        returnKeyType="next"
      />
      <View className="gap-1.5">
        <PasswordInput
          label={t('auth.register.passwordLabel')}
          value={password}
          onChangeText={(v) => {
            setPassword(v);
            setErrors((e) => ({ ...e, password: undefined }));
          }}
          autoComplete="new-password"
          textContentType="newPassword"
          editable={!busy}
          error={errors.password}
          returnKeyType="go"
          onSubmitEditing={() => void submit()}
        />
        {errors.password ? null : (
          <Text variant="footnote" className="px-1 text-ink-2">
            {t('auth.register.passwordHelp')}
          </Text>
        )}
      </View>
      <FormError message={formError} />
      <Button size="lg" label={t('auth.register.submit')} loading={busy} onPress={() => void submit()} />
      <Text variant="footnote" className="text-center text-ink-2">
        {t('auth.welcome.consent')}{' '}
        <Text variant="footnote" className="font-semibold text-go underline" accessibilityRole="link" onPress={() => router.push('/privacy')}>
          {t('auth.welcome.privacy')}
        </Text>
      </Text>
      <FooterLink
        prompt={t('auth.register.haveAccount')}
        action={t('auth.register.login')}
        disabled={busy}
        onPress={() => router.replace({ pathname: '/auth/email', params: { email: email.trim() } })}
      />
    </AuthShell>
  );
}
