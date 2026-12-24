import { router, usePathname } from 'expo-router';
import { BellRing, X } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { shadow } from '../design/tokens';
import { useReduceMotion } from '../hooks/useReduceMotion';
import { alertHref, queueAlert, type Alert } from '../lib/notify';
import { useFollowedAlerts } from '../state/alerts';
import { useSettings } from '../state/settings';
import { Icon } from './ui/icon';
import { Tap } from './ui/tap';
import { Text } from './ui/text';

/** How long an alert stays up when left alone. */
const SHOW_MS = 8000;
const SLIDE_MS = 220;

// className does not reach an Animated.View.
const styles = StyleSheet.create({
  place: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: 16 },
});

/**
 * The in-app alert for a fresh notice on a followed run or its boarding reminder (native and web):
 * slides in at the top, tap opens the run.
 */
export function LiveBanner() {
  const { t } = useTranslation();
  const { onboarded } = useSettings();
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const pathname = usePathname();
  const [queue, setQueue] = useState<readonly Alert[]>([]);
  const alert = queue[0];
  const offset = useSharedValue(-24);
  const opacity = useSharedValue(0);

  /** Takes the alert down; the next one, if any, follows. */
  const hide = useCallback((a: Alert) => setQueue((q) => q.filter((x) => x !== a)), []);

  useFollowedAlerts(
    (a) => setQueue((q) => queueAlert(q, a)),
    () => setQueue([]),
  );

  useEffect(() => {
    if (!alert) return;
    const timer = setTimeout(() => hide(alert), SHOW_MS);
    return () => clearTimeout(timer);
  }, [alert, hide]);

  useEffect(() => {
    if (!alert) return;
    const duration = reduce ? 0 : SLIDE_MS;
    offset.value = reduce ? 0 : -24;
    opacity.value = reduce ? 1 : 0;
    offset.value = withTiming(0, { duration });
    opacity.value = withTiming(1, { duration });
  }, [alert, reduce, offset, opacity]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ translateY: offset.value }] }));

  if (!alert || !onboarded) return null;
  const href = alertHref(alert);
  // Already on that run's page: the page itself shows the change.
  const here = pathname === `/train/${alert.trainCode}`;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[styles.place, { top: insets.top + 8 }, style]}
      accessibilityLiveRegion="polite"
    >
      <View className="w-full max-w-xl flex-row items-center rounded-card border-hairline bg-surface" style={shadow}>
        <Tap
          className="min-h-12 flex-1 flex-row items-center gap-3 py-3 pl-4"
          ring="inside"
          accessibilityRole="button"
          accessibilityLabel={`${alert.title}. ${alert.body}. ${t('notify.banner', { train: alert.trainCode })}`}
          onPress={() => {
            hide(alert);
            if (!here) router.push(href);
          }}
        >
          <Icon as={BellRing} size={20} className="text-go" />
          <View className="flex-1 gap-0.5">
            <Text variant="headline">{alert.title}</Text>
            {alert.body ? (
              <Text variant="footnote" className="text-ink-2">
                {alert.body}
              </Text>
            ) : null}
          </View>
        </Tap>
        <Tap
          className="min-h-12 min-w-12 items-center justify-center"
          ring="inside"
          accessibilityRole="button"
          accessibilityLabel={t('live.banner.dismiss')}
          onPress={() => hide(alert)}
        >
          <Icon as={X} size={18} className="text-ink-3" />
        </Tap>
      </View>
    </Animated.View>
  );
}
