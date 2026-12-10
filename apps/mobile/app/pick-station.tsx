import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StationSearch } from '../src/components/StationPicker';
import { parseSide } from '../src/lib/search-draft';
import { useSearchDraft } from '../src/state/search-draft';

/** Picks one end of the trip (`?side=from|to`, default from) into the search draft, then goes back. */
export default function PickStationScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ side?: string }>();
  const side = parseSide(params.side) ?? 'from';
  const { setStation } = useSearchDraft();

  return (
    <>
      <Stack.Screen options={{ title: side === 'from' ? t('picker.titleFrom') : t('picker.titleTo') }} />
      <StationSearch
        onPick={(code) => {
          setStation(side, code);
          if (router.canGoBack()) router.back();
          else router.replace('/');
        }}
      />
    </>
  );
}
