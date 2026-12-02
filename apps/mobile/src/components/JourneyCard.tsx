import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { JourneyDto } from '../lib/api';
import { dayDiff, durationParts, splitLocal } from '../lib/format';
import { colors, space } from '../theme';

type Props = { journey: JourneyDto; fromName: string; toName: string; onPress: () => void };

export function JourneyCard({ journey, fromName, toName, onPress }: Props) {
  const { t } = useTranslation();
  const dep = splitLocal(journey.departLocal);
  const arr = splitLocal(journey.arriveLocal);
  const days = dayDiff(dep.date, arr.date);
  const { hours, minutes } = durationParts(journey.durationMin);
  return (
    <Pressable
      style={styles.card}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${journey.trainCode}, ${fromName} → ${toName}`}
    >
      <View style={styles.row}>
        <Text style={styles.code}>{journey.trainCode}</Text>
        <Text style={styles.muted}>{t('results.duration', { hours, minutes })}</Text>
      </View>
      <View style={styles.row}>
        <Text style={styles.time}>{dep.time}</Text>
        <Text style={styles.arrow}>→</Text>
        <Text style={styles.time}>
          {journey.arrivalIsEstimate ? '~' : ''}
          {arr.time}
        </Text>
        {days > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{t('results.dayBadge', { count: days })}</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.muted}>{t('results.stops', { count: journey.intermediateStops })}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.lg,
    gap: space.sm,
    minHeight: 48,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  code: { fontSize: 18, fontWeight: '700', color: colors.primary, flexGrow: 1 },
  time: { fontSize: 22, fontWeight: '600', color: colors.text },
  arrow: { fontSize: 18, color: colors.muted },
  muted: { fontSize: 14, color: colors.muted },
  badge: { backgroundColor: colors.badge, borderRadius: 6, paddingHorizontal: space.sm, paddingVertical: 2 },
  badgeText: { color: colors.badgeText, fontSize: 13, fontWeight: '600' },
});
