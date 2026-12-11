import Constants from 'expo-constants';
import { router, Stack } from 'expo-router';
import { Database, Info, RotateCcw, Server } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { InsetGroup, ListRow } from '../../src/components/ui/list';
import { contentClassName, Screen } from '../../src/components/ui/screen';
import { ScreenHeader } from '../../src/components/ui/screen-header';
import { Segmented } from '../../src/components/ui/segmented';
import type { ThemePref } from '../../src/design/scheme';
import { DARK_ENABLED, useTheme } from '../../src/design/theme';
import type { Lang } from '../../src/lib/i18n';
import { useSettings } from '../../src/state/settings';

/** The official timetable the data is scraped from. */
const DATA_SOURCE = 'giotaugiave.dsvn.vn';

export default function SettingsScreen() {
  const { t } = useTranslation();
  const { lang, setLang, setOnboarded } = useSettings();
  const { pref, setPref } = useTheme();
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
          </InsetGroup>

          <InsetGroup title={t('settings.advanced')}>
            <ListRow icon={Server} title={t('settings.server')} onPress={() => router.push('/settings/server')} />
          </InsetGroup>
        </View>
      </ScrollView>
    </Screen>
  );
}
