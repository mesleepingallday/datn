import { Stack } from 'expo-router';
import { CircleCheck, CircleX } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../../src/components/ui/button';
import { Icon } from '../../src/components/ui/icon';
import { Input } from '../../src/components/ui/input';
import { contentClassName, Screen } from '../../src/components/ui/screen';
import { ScreenHeader } from '../../src/components/ui/screen-header';
import { Text } from '../../src/components/ui/text';
import { createApi } from '../../src/lib/api';
import { isValidApiUrl, planConnectionTest } from '../../src/lib/config';
import { useSettings } from '../../src/state/settings';

type Check = 'idle' | 'checking' | 'ok' | 'failed';

export default function ServerSettingsScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { apiUrl, apiUrlOverride, setApiUrlOverride } = useSettings();
  const [draft, setDraft] = useState(apiUrlOverride ?? '');
  const [invalid, setInvalid] = useState(false);
  const [check, setCheck] = useState<Check>('idle');
  const [saved, setSaved] = useState(false);
  // Bumped on every edit/save/reset/test so a late health result for an older draft is ignored.
  const run = useRef(0);

  const save = () => {
    run.current += 1;
    const value = draft.trim();
    if (value === '') {
      setApiUrlOverride(null);
      setInvalid(false);
      setSaved(true);
    } else if (isValidApiUrl(value)) {
      setApiUrlOverride(value);
      setInvalid(false);
      setSaved(true);
    } else {
      setInvalid(true);
      setSaved(false);
    }
    setCheck('idle');
  };

  const reset = () => {
    run.current += 1;
    setSaved(false);
    setApiUrlOverride(null);
    setDraft('');
    setInvalid(false);
    setCheck('idle');
  };

  const test = async () => {
    const id = ++run.current;
    const plan = planConnectionTest(draft, process.env.EXPO_PUBLIC_API_URL);
    setSaved(false);
    if (!plan.valid) {
      setInvalid(true);
      setCheck('idle');
      return;
    }
    setInvalid(false);
    setApiUrlOverride(plan.override);
    setCheck('checking');
    const ok = await createApi(plan.url).health();
    if (id === run.current) setCheck(ok ? 'ok' : 'failed');
  };

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: false }} />
      <ScrollView
        contentContainerClassName={contentClassName()}
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
        keyboardShouldPersistTaps="handled"
      >
        <ScreenHeader variant="back" title={t('settings.server')} />
        <View className="gap-5 pt-2">
          <View className="gap-2">
            <Input
              label={t('settings.apiUrl')}
              value={draft}
              onChangeText={(v) => {
                run.current += 1;
                setDraft(v);
                setInvalid(false);
                setSaved(false);
                setCheck('idle');
              }}
              placeholder={apiUrl}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              error={invalid ? t('settings.apiUrlInvalid') : undefined}
            />
            <Text variant="footnote" className="px-1 text-ink-2">
              {t('settings.apiUrlHint')}
            </Text>
            <Text variant="footnote" className="px-1 text-ink-2">
              {t('settings.serverNote')}
            </Text>
            {saved ? (
              <View className="flex-row items-center gap-1.5 px-1" accessibilityLiveRegion="polite">
                <Icon as={CircleCheck} size={16} className="text-go" />
                <Text variant="footnote" className="text-go">
                  {t('settings.saved')}
                </Text>
              </View>
            ) : null}
          </View>

          <View className="flex-row gap-3">
            <Button className="flex-1" label={t('settings.save')} onPress={save} />
            <Button className="flex-1" variant="secondary" label={t('settings.reset')} onPress={reset} />
          </View>

          <View className="gap-2">
            <Button
              variant="secondary"
              label={t('settings.testConnection')}
              loading={check === 'checking'}
              onPress={() => void test()}
            />
            {check === 'ok' || check === 'failed' ? (
              <View className="flex-row items-center justify-center gap-1.5" accessibilityLiveRegion="polite">
                <Icon
                  as={check === 'ok' ? CircleCheck : CircleX}
                  size={16}
                  className={check === 'ok' ? 'text-go' : 'text-danger'}
                />
                <Text variant="footnote" className={check === 'ok' ? 'text-go' : 'text-danger'}>
                  {check === 'ok' ? t('settings.connected') : t('settings.notConnected')}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      </ScrollView>
    </Screen>
  );
}
