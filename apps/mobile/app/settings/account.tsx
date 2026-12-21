import { Stack, router } from 'expo-router';
import { LogOut, Trash2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FormError } from '../../src/components/auth/AuthShell';
import { Button } from '../../src/components/ui/button';
import { InsetGroup, ListRow } from '../../src/components/ui/list';
import { contentClassName, Screen } from '../../src/components/ui/screen';
import { ScreenHeader } from '../../src/components/ui/screen-header';
import { Sheet } from '../../src/components/ui/sheet';
import { Text } from '../../src/components/ui/text';
import { useBusy } from '../../src/hooks/useBusy';
import { authErrorInfo } from '../../src/lib/auth-errors';
import { methodFromAccounts } from '../../src/lib/auth-route';
import { useAuth } from '../../src/state/auth';
import { formatVnPhone } from '@vr/core';

/** The signed-in account: what it is, log out, and delete (with a confirmation sheet). */
export default function AccountScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { user, client, signOut, deleteAccount: removeAccount } = useAuth();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const { busy, run } = useBusy();
  const [accounts, setAccounts] = useState<{ providerId: string }[] | null>(null);
  useEffect(() => {
    let live = true;
    void client.listAccounts().then((r) => live && setAccounts(r.data ?? null)).catch(() => {});
    return () => {
      live = false;
    };
  }, [client]);

  if (!user) return null;
  const method = methodFromAccounts(accounts, user);
  const phone = user.phoneNumber ? formatVnPhone(user.phoneNumber) : null;

  const deleteAccount = () =>
    run(async () => {
      setError(null);
      const err = await removeAccount();
      if (err) {
        const info = authErrorInfo(err, 'delete');
        if (info.key === 'auth.errors.sessionNotFresh') setStale(true);
        else setError(t(info.key, info.params));
        return;
      }
      setConfirming(false);
    });

  const methodLabel = t(method === 'google' ? 'settings.methodGoogle' : method === 'phone' ? 'settings.methodPhone' : 'settings.methodEmail');

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: false }} />
      <ScrollView contentContainerClassName={contentClassName()} contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}>
        <ScreenHeader variant="back" title={t('settings.account')} />
        <View className="gap-7 pt-2">
          <InsetGroup>
            <ListRow title={t('settings.accountName')} value={user.name} />
            {phone ? <ListRow title={t('settings.accountPhone')} value={phone} /> : <ListRow title={t('settings.accountEmail')} value={user.email} />}
            <ListRow title={t('settings.signedInWith')} value={methodLabel} />
          </InsetGroup>

          <InsetGroup>
            <ListRow icon={LogOut} tone="go" title={t('settings.logout')} chevron={false} onPress={() => void signOut()} />
          </InsetGroup>

          <InsetGroup>
            <ListRow icon={Trash2} tone="danger" title={t('settings.deleteAccount')} chevron={false} onPress={() => setConfirming(true)} />
          </InsetGroup>
        </View>
      </ScrollView>

      <Sheet
        visible={confirming}
        onClose={() => (busy ? undefined : (setConfirming(false), setStale(false), setError(null)))}
        title={t('settings.deleteTitle')}
      >
        <View className="gap-4 pb-2">
          <Text className="text-ink-2">{stale ? t('auth.errors.sessionNotFresh') : t('settings.deleteBody')}</Text>
          <FormError message={error} />
          {stale ? (
            <Button size="lg" label={t('settings.loginAgain')} onPress={() => void signOut()} />
          ) : (
            <>
              <Button size="lg" variant="destructive" label={t('settings.deleteConfirm')} loading={busy} onPress={() => void deleteAccount()} />
              <Button variant="ghost" label={t('settings.deleteKeep')} disabled={busy} onPress={() => setConfirming(false)} />
            </>
          )}
        </View>
      </Sheet>
    </Screen>
  );
}
