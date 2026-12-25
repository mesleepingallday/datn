import Constants from 'expo-constants';
import { router, Stack } from 'expo-router';
import { Bell, Database, Info, RotateCcw, Server, Settings2, ShieldCheck } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, ScrollView, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '../../src/components/auth/Avatar';
import { InsetGroup, ListRow } from '../../src/components/ui/list';
import { contentClassName, Screen } from '../../src/components/ui/screen';
import { ScreenHeader } from '../../src/components/ui/screen-header';
import { Segmented } from '../../src/components/ui/segmented';
import type { ThemePref } from '../../src/design/scheme';
import { DARK_ENABLED, useTheme } from '../../src/design/theme';
import type { Lang } from '../../src/lib/i18n';
import {
  getNotifyPermission,
  openNotificationSettings,
  requestNotifyPermission,
  SYSTEM_NOTIFICATIONS,
  type NotifyPermission,
} from '../../src/state/notifications';
import { formatVnPhone } from '@vr/core';
import { useAuth } from '../../src/state/auth';
import { useSettings } from '../../src/state/settings';

/** The official timetable the data is scraped from. */
const DATA_SOURCE = 'giotaugiave.dsvn.vn';

export default function SettingsScreen() {
  const { t } = useTranslation();
  const { lang, setLang, setOnboarded, notifyEnabled, setNotifyEnabled } = useSettings();
  const { pref, setPref, colors } = useTheme();
  const [permission, setPermission] = useState<NotifyPermission>('unsupported');
  const refreshPermission = useCallback(() => {
    void getNotifyPermission().then(setPermission);
  }, []);
  // Re-read on return from the phone's settings.
  useEffect(() => {
    refreshPermission();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refreshPermission());
    return () => sub.remove();
  }, [refreshPermission]);
  const onNotifyChange = (on: boolean) => {
    setNotifyEnabled(on);
    if (on && permission === 'undetermined') void requestNotifyPermission(t).then(setPermission);
  };
  const blocked = SYSTEM_NOTIFICATIONS && notifyEnabled && permission === 'denied';
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const version = Constants.expoConfig?.version ?? '-';

  const langs: { code: Lang; label: string }[] = [
    { code: 'vi', label: t('settings.vietnamese') },
    { code: 'en', label: t('settings.english') },
  ];
  const themes: { value: ThemePref; label: string }[] = [
    { value: 'system', label: t('settings.themeSystem') },
    { value: 'light', label: t('settings.themeLight') },
    { value: 'dark', label: t('settings.themeDark') },
  ];

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: false }} />
      <ScrollView
        contentContainerClassName={contentClassName()}
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
      >
        <ScreenHeader variant="back" title={t('settings.title')} />
        <View className="gap-7 pt-2">
          {user ? (
            <InsetGroup title={t('settings.account')}>
              <ListRow
                leading={<Avatar name={user.name} image={user.image} />}
                title={user.name}
                subtitle={user.phoneNumber ? formatVnPhone(user.phoneNumber) : user.email}
                onPress={() => router.push('/settings/account')}
              />
            </InsetGroup>
          ) : null}

          <InsetGroup title={t('settings.language')}>
            {langs.map((l) => (
              <ListRow key={l.code} title={l.label} selected={lang === l.code} onPress={() => setLang(l.code)} />
            ))}
          </InsetGroup>

          {DARK_ENABLED ? (
            <InsetGroup title={t('settings.appearance')}>
              <View className="p-2">
                <Segmented options={themes} value={pref} onChange={setPref} accessibilityLabel={t('settings.appearance')} />
              </View>
            </InsetGroup>
          ) : null}

          <InsetGroup title={t('notify.title')} footer={blocked ? t('notify.disabled') : undefined}>
            <ListRow
              icon={Bell}
              title={t('notify.toggle')}
              trailing={
                <Switch
                  value={notifyEnabled}
                  onValueChange={onNotifyChange}
                  accessibilityLabel={t('notify.toggle')}
                  trackColor={{ true: colors.go, false: colors.hairline }}
                />
              }
            />
            {blocked ? (
              <ListRow icon={Settings2} title={t('notify.openSettings')} onPress={openNotificationSettings} />
            ) : null}
          </InsetGroup>

          <InsetGroup>
            {/* The guard in the root layout swaps the app for onboarding as soon as this flips. */}
            <ListRow
              icon={RotateCcw}
              tone="go"
              title={t('settings.replayIntro')}
              chevron={false}
              onPress={() => setOnboarded(false)}
            />
          </InsetGroup>

          <InsetGroup title={t('settings.about')} footer={t('settings.dataSourceNote')}>
            <ListRow icon={Info} title={t('settings.version')} value={version} />
            <ListRow icon={Database} title={t('settings.dataSource')} value={DATA_SOURCE} />
            <ListRow icon={ShieldCheck} title={t('settings.privacy')} onPress={() => router.push('/privacy')} />
          </InsetGroup>

          <InsetGroup title={t('settings.advanced')}>
            <ListRow icon={Server} title={t('settings.server')} onPress={() => router.push('/settings/server')} />
          </InsetGroup>
        </View>
      </ScrollView>
    </Screen>
  );
}
