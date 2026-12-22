import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AuthShell, FormError } from '../../src/components/auth/AuthShell';
import { Button } from '../../src/components/ui/button';
import { Input } from '../../src/components/ui/input';
import { Text } from '../../src/components/ui/text';
import { useBusy } from '../../src/hooks/useBusy';
import { authErrorInfo } from '../../src/lib/auth-errors';
import { useAuth } from '../../src/state/auth';

/** A new phone account is asked for its name. No Back: the account already exists. */
export default function Name() {
  const { t } = useTranslation();
  const { client, refresh } = useAuth();
  const [name, setName] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const { busy, run } = useBusy();

  const submit = () =>
    run(async () => {
      setFormError(null);
      const value = name.trim();
      if (!value) {
        setFieldError(t('auth.name.required'));
        return;
      }
      const { error } = await client.updateUser({ name: value });
      if (error) {
        setFormError(t(authErrorInfo(error).key));
        return;
      }
      // The guard moves to Home once the session carries the name.
      await refresh();
    });

  return (
    <AuthShell header={false}>
      <Text variant="largeTitle" accessibilityRole="header">
        {t('auth.name.title')}
      </Text>
      <Text className="-mt-3 text-ink-2">{t('auth.name.body')}</Text>
      <Input
        label={t('auth.name.label')}
        value={name}
        onChangeText={(v) => {
          setName(v);
          setFieldError(undefined);
        }}
        autoComplete="name"
        textContentType="name"
        autoCapitalize="words"
        autoFocus
        editable={!busy}
        error={fieldError}
        returnKeyType="go"
        onSubmitEditing={() => void submit()}
      />
      <FormError message={formError} />
      <Button size="lg" label={t('auth.name.submit')} loading={busy} onPress={() => void submit()} />
    </AuthShell>
  );
}
