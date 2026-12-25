import { normalizeVnPhone } from '@vr/core';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { AuthShell, FormError } from '../../src/components/auth/AuthShell';
import { Button } from '../../src/components/ui/button';
import { Input } from '../../src/components/ui/input';
import { Text } from '../../src/components/ui/text';
import { useBusy } from '../../src/hooks/useBusy';
import { authErrorInfo } from '../../src/lib/auth-errors';
import { useAuth } from '../../src/state/auth';

/** Phone sign-in: a +84 mobile number, then a code by SMS. There is no password. */
export default function Phone() {
  const { t } = useTranslation();
  const { client } = useAuth();
  const [value, setValue] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const { busy, run } = useBusy();

  const submit = () =>
    run(async () => {
      setFormError(null);
      // The field shows +84, so a typed leading 0 is dropped by normalizeVnPhone; "912345678" works too.
      const e164 = normalizeVnPhone(value);
      if (!e164) {
        setFieldError(t('auth.errors.badPhone'));
        return;
      }
      setFieldError(undefined);
      const { error } = await client.phoneNumber.sendOtp({ phoneNumber: e164 });
      if (error) {
        const info = authErrorInfo(error, 'send-code');
        if (info.key === 'auth.errors.badPhone') setFieldError(t(info.key));
        else setFormError(t(info.key, info.params));
        return;
      }
      router.push({ pathname: '/auth/verify', params: { purpose: 'phone', to: e164 } });
    });

  return (
    <AuthShell title={t('auth.phone.title')}>
      <Text variant="title" accessibilityRole="header">
        {t('auth.phone.heading')}
      </Text>
      <View className="gap-1.5">
        <Input
          label={t('auth.phone.label')}
          prefix="+84"
          value={value}
          onChangeText={(v) => {
            setValue(v);
            setFieldError(undefined);
          }}
          placeholder={t('auth.phone.placeholder')}
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
          autoFocus
          editable={!busy}
          error={fieldError}
          returnKeyType="go"
          onSubmitEditing={() => void submit()}
        />
        {fieldError ? null : (
          <Text variant="footnote" className="px-1 text-ink-2">
            {t('auth.phone.help')}
          </Text>
        )}
      </View>
      <FormError message={formError} />
      <Button size="lg" label={t('auth.phone.send')} loading={busy} onPress={() => void submit()} />
    </AuthShell>
  );
}
