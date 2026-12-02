import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import NetworkMap from '../../src/components/NetworkMap';
import { ErrorView, LoadingView } from '../../src/components/StateViews';
import { localName } from '../../src/lib/i18n';
import { regionFor } from '../../src/lib/map-geometry';
import { useNetwork } from '../../src/state/queries';
import { useSettings } from '../../src/state/settings';
import { colors, space, TOUCH } from '../../src/theme';

export default function MapScreen() {
  const { t } = useTranslation();
  const { lang } = useSettings();
  // `k` is fresh on every "Show on map", so pressing it again for the same station recenters and reselects.
  const { focus, k } = useLocalSearchParams<{ focus?: string; k?: string }>();
  const network = useNetwork();
  const [selectedCode, setSelectedCode] = useState<string | null>(focus ?? null);

  useEffect(() => {
    setSelectedCode(focus ?? null);
  }, [focus, k]);

  const line = network.data;
  const focusStation = line?.find((s) => s.code === focus);
  // k is a dependency on purpose: a new region object makes the map move again.
  const region = useMemo(() => regionFor(line ?? [], focusStation), [line, focusStation, k]);

  if (network.isError) return <ErrorView error={network.error} onRetry={() => void network.refetch()} />;
  if (!line) return <LoadingView />;

  const selected = line.find((s) => s.code === selectedCode);
  return (
    <View style={styles.screen}>
      <NetworkMap line={line} region={region} selectedCode={selectedCode} onSelect={setSelectedCode} lang={lang} />
      {selected ? (
        <View style={styles.card}>
          <View style={styles.info}>
            <Text style={styles.name}>{localName(selected, lang)}</Text>
            <Text style={styles.muted}>
              {selected.code} · {selected.province} · {t('map.km', { km: selected.km })}
            </Text>
          </View>
          <Pressable
            style={styles.button}
            onPress={() => router.push({ pathname: '/station/[code]', params: { code: selected.code } })}
            accessibilityRole="button"
          >
            <Text style={styles.buttonText}>{t('map.details')}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  card: {
    position: 'absolute',
    left: space.lg,
    right: space.lg + 56 + space.md, // leaves room for the floating chat button
    // Clear of the map's attribution (OpenStreetMap on web, the Google logo on Android).
    bottom: space.xl * 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.lg,
    // Above the leaflet panes and controls on web.
    zIndex: 1000,
  },
  info: { flex: 1, gap: space.xs },
  name: { fontSize: 18, fontWeight: '700', color: colors.text },
  muted: { fontSize: 14, color: colors.muted },
  button: {
    minHeight: TOUCH,
    paddingHorizontal: space.lg,
    borderRadius: 8,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { color: colors.onPrimary, fontSize: 16, fontWeight: '600' },
});
