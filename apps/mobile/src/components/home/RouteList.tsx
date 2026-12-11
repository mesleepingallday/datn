import type { LocalDate } from '@vr/core';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { localName } from '../../lib/i18n';
import { homeRoutes } from '../../lib/popular-routes';
import { effectiveDate } from '../../lib/search-draft';
import { useStationIndex } from '../../state/queries';
import { useRecents, useSearchDraft } from '../../state/search-draft';
import { useSettings } from '../../state/settings';
import { InsetGroup } from '../ui/list';
import { HAIRLINE } from '../ui/divider';
import { Tap } from '../ui/tap';
import { Text } from '../ui/text';

/** A short go segment between two dots, the line grammar without times. */
function MiniLine() {
  return (
    <View className="w-12 flex-row items-center" accessibilityElementsHidden importantForAccessibility="no">
      <View className="rounded-full bg-go" style={{ width: 7, height: 7 }} />
      <View className="flex-1 bg-go" style={{ height: 2 }} />
      <View className="rounded-full bg-go" style={{ width: 7, height: 7 }} />
    </View>
  );
}

/** Recent searches, or popular routes before the first one. A tap fills the search and opens Results. */
export function RouteList({ today }: { today: LocalDate }) {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const index = useStationIndex();
  const { draft, applyRoute } = useSearchDraft();
  const { recents, addRecent } = useRecents();
  const { kind, routes } = homeRoutes(recents);
  const name = (code: string) => {
    const s = index.get(code);
    return s ? localName(s, lang) : code;
  };

  return (
    <InsetGroup title={t(kind === 'recent' ? 'home.recent' : 'home.popular')}>
      {routes.map((r, i) => {
        const from = name(r.from);
        const to = name(r.to);
        return (
          <Tap
            key={`${r.from}-${r.to}`}
            ring="inside"
            className="min-h-14 flex-row items-center gap-3 px-4 py-3 web:hover:bg-surface-2 active:bg-surface-2"
            onPress={() => {
              const date = effectiveDate(draft, today);
              applyRoute(r.from, r.to);
              addRecent(r);
              router.push({ pathname: '/results', params: { from: r.from, to: r.to, date } });
            }}
            accessibilityRole="button"
            accessibilityLabel={t('home.routeLabel', { from, to })}
          >
            {i > 0 ? (
              <View className="absolute left-4 right-0 top-0 bg-hairline" style={{ height: HAIRLINE }} />
            ) : null}
            <Text variant="headline" className="shrink" numberOfLines={2}>
              {from}
            </Text>
            <MiniLine />
            <Text variant="headline" className="shrink" numberOfLines={2}>
              {to}
            </Text>
          </Tap>
        );
      })}
    </InsetGroup>
  );
}
