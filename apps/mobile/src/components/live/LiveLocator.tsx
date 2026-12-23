import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, Easing, View } from 'react-native';
import { useTheme } from '../../design/theme';
import type { Palette } from '../../design/tokens';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import { locatorMarks } from '../../lib/live-locator';
import type { Tone } from '../../lib/live-format';
import { cn } from '../../lib/utils';
import { Text } from '../ui/text';

type LocatorStation = { name: string; km: number };

type LiveLocatorProps = {
  prev: LocatorStation;
  next: LocatorStation;
  trainKm: number;
  /** The train's km marker as shown; null on a line without markers. */
  kmLabel: string | null;
  /** Said above the rail: where the train is. */
  heading: string | null;
  /** Where the line is blocked, if it is: drawn as a notch on the rail. */
  incident?: { km: number; kmLabel: string } | null;
  /** The run's status tone (from `statusTone`): colours the marker and the stretch travelled. */
  tone: Tone;
  className?: string;
};

const MARKER = 18;
const NOTCH_W = 4;
const NOTCH_H = 26;
const TONE_COLOR: Record<Tone, keyof Palette> = { ok: 'go', warn: 'warn', danger: 'danger', muted: 'ink2' };

/**
 * The live card's one bold element: the stretch of line from the last station to the next, the
 * train as a solid marker at its km, an incident as a notch on the rail, and the km or section as the headline.
 * The marker slides to its new km when the data changes (instantly with reduced motion).
 */
function LiveLocator({ prev, next, trainKm, kmLabel, heading, incident = null, tone, className }: LiveLocatorProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const reduce = useReduceMotion();
  const [width, setWidth] = useState(0);
  const incidentKm = incident ? incident.km : null;
  const marks = useMemo(
    () => locatorMarks({ prevKm: prev.km, nextKm: next.km, trainKm, incidentKm }),
    [prev.km, next.km, trainKm, incidentKm],
  );
  const run = Math.max(0, width - MARKER);
  const x = useRef(new Animated.Value(0)).current;
  const placed = useRef(false);
  useEffect(() => {
    const to = marks.train * run;
    if (reduce || !placed.current || run === 0) {
      x.setValue(to);
      placed.current = run > 0;
      return;
    }
    const anim = Animated.timing(x, { toValue: to, duration: 600, easing: Easing.inOut(Easing.quad), useNativeDriver: false });
    anim.start();
    return () => anim.stop();
  }, [marks.train, run, reduce, x]);

  const color = colors[TONE_COLOR[tone]];
  const between = t('live.between', { a: prev.name, b: next.name });
  const incidentX = marks.incident === null ? 0 : marks.incident * run + MARKER / 2 - NOTCH_W / 2;
  return (
    <View
      className={cn('gap-3', className)}
      accessible
      accessibilityLabel={[
        kmLabel ? t('live.locator', { between, km: kmLabel }) : t('live.locatorNoKm', { between }),
        incident ? t('live.incidentMark', { km: incident.kmLabel }) : '',
      ]
        .filter(Boolean)
        .join('. ')}
    >
      {heading ? (
        <Text variant="title" className="text-2xl">
          {heading}
        </Text>
      ) : null}
      <View style={{ height: NOTCH_H }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        <View
          className="absolute left-0 right-0 rounded-full bg-hairline"
          style={{ height: 4, top: (NOTCH_H - 4) / 2 }}
        />
        <Animated.View
          style={{
            position: 'absolute',
            left: 0,
            height: 4,
            top: (NOTCH_H - 4) / 2,
            borderRadius: 2,
            backgroundColor: color,
            width: Animated.add(x, MARKER / 2),
          }}
        />
        {marks.incident !== null ? (
          <View
            style={{
              position: 'absolute',
              left: incidentX,
              top: 0,
              width: NOTCH_W,
              height: NOTCH_H,
              borderRadius: 2,
              backgroundColor: colors.danger,
            }}
          />
        ) : null}
        <Animated.View
          style={{
            position: 'absolute',
            top: (NOTCH_H - MARKER) / 2,
            width: MARKER,
            height: MARKER,
            borderRadius: MARKER / 2,
            backgroundColor: color,
            borderWidth: 3,
            borderColor: colors.surface,
            transform: [{ translateX: x }],
          }}
        />
      </View>
      <View className="flex-row justify-between gap-3">
        <Text variant="caption" className="flex-1 text-ink-2">
          {prev.name}
        </Text>
        <Text variant="caption" className="flex-1 text-right text-ink-2">
          {next.name}
        </Text>
      </View>
    </View>
  );
}

export { LiveLocator };
export type { LiveLocatorProps, LocatorStation };
