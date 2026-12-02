import type { Station, Stop } from '@vr/core';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { stopTimes } from '../lib/format';
import { localName, type Lang } from '../lib/i18n';
import { colors, space, TOUCH } from '../theme';

type Props = {
  stops: Stop[];
  stationIndex: Map<string, Station>;
  lang: Lang;
  fromCode?: string;
  toCode?: string;
  onPressStation: (code: string) => void;
};

/** Index range [from, to] of the searched segment, or null when it is not on this train. */
function segment(stops: Stop[], fromCode?: string, toCode?: string): [number, number] | null {
  if (!fromCode || !toCode) return null;
  const a = stops.findIndex((s) => s.stationCode === fromCode);
  const b = stops.findIndex((s) => s.stationCode === toCode);
  return a >= 0 && b > a ? [a, b] : null;
}

export function StopList({ stops, stationIndex, lang, fromCode, toCode, onPressStation }: Props) {
  const { t } = useTranslation();
  const seg = segment(stops, fromCode, toCode);
  return (
    <View style={styles.list}>
      {stops.map((stop, i) => {
        const station = stationIndex.get(stop.stationCode);
        const name = station ? localName(station, lang) : stop.stationCode;
        const { arr, dep } = stopTimes(stop);
        const inSegment = seg !== null && i >= seg[0] && i <= seg[1];
        const dimmed = seg !== null && !inSegment;
        return (
          <Pressable
            key={`${stop.seq}-${stop.stationCode}`}
            style={[styles.row, inSegment && styles.rowActive, dimmed && styles.rowDimmed]}
            onPress={() => onPressStation(stop.stationCode)}
            accessibilityRole="button"
            accessibilityLabel={`${name}, ${t('train.arrive')} ${arr}, ${t('train.depart')} ${dep}`}
            accessibilityState={{ selected: inSegment }}
          >
            <View style={styles.main}>
              <Text style={styles.name}>{name}</Text>
              <Text style={styles.muted}>
                {stop.stationCode} · {t('results.distance', { km: stop.km })}
              </Text>
            </View>
            <View style={styles.times}>
              <Text style={styles.time}>
                {t('train.arrive')} {arr}
              </Text>
              <View style={styles.depRow}>
                <Text style={styles.time}>
                  {t('train.depart')} {dep}
                </Text>
                {stop.dayOffset > 0 ? (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>+{stop.dayOffset}</Text>
                  </View>
                ) : null}
              </View>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.xs },
  row: {
    minHeight: TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.card,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    borderLeftWidth: 4,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
  },
  rowActive: { borderColor: colors.primary, backgroundColor: '#E8F1FB' },
  rowDimmed: { opacity: 0.5 },
  main: { flex: 1, gap: 2 },
  name: { fontSize: 16, fontWeight: '600', color: colors.text },
  muted: { fontSize: 13, color: colors.muted },
  times: { alignItems: 'flex-end', gap: 2 },
  depRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  time: { fontSize: 14, color: colors.text, fontVariant: ['tabular-nums'] },
  badge: { backgroundColor: colors.badge, borderRadius: 6, paddingHorizontal: space.xs },
  badgeText: { color: colors.badgeText, fontSize: 12, fontWeight: '600' },
});
