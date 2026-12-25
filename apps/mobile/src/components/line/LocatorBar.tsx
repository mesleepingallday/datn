import { useState } from 'react';
import { View } from 'react-native';
import { cn } from '../../lib/utils';
import { Text } from '../ui/text';

type LocatorBarProps = {
  /** Where the station sits on the line, 0 (its first station) to 1 (its last); clamped. */
  fraction: number;
  /** The ends' names, e.g. "Hà Nội" and "Lào Cai". */
  startLabel: string;
  endLabel: string;
  /** Spoken label for the whole bar (e.g. `common.locator`). */
  accessibilityLabel: string;
  className?: string;
};

const DOT = 14;

/**
 * Station detail's horizontal line: a hairline track from one end of the line to the other,
 * go up to the station, and a go ring marking it. The ends are labelled below.
 */
function LocatorBar({ fraction, startLabel, endLabel, accessibilityLabel, className }: LocatorBarProps) {
  const [width, setWidth] = useState(0);
  const f = Math.min(1, Math.max(0, Number.isFinite(fraction) ? fraction : 0));
  const x = f * Math.max(0, width - DOT);
  return (
    <View className={cn('gap-1.5', className)} accessible accessibilityLabel={accessibilityLabel}>
      <View style={{ height: DOT }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        <View className="absolute left-0 right-0 rounded-full bg-hairline" style={{ height: 2, top: (DOT - 2) / 2 }} />
        <View className="absolute left-0 rounded-full bg-go" style={{ height: 4, top: (DOT - 4) / 2, width: x + DOT / 2 }} />
        <View
          className="absolute rounded-full border-go bg-surface"
          style={{ width: DOT, height: DOT, left: x, top: 0, borderWidth: 4 }}
        />
      </View>
      <View className="flex-row justify-between">
        <Text variant="caption" className="text-ink-2">
          {startLabel}
        </Text>
        <Text variant="caption" className="text-ink-2">
          {endLabel}
        </Text>
      </View>
    </View>
  );
}

export { LocatorBar };
export type { LocatorBarProps };
