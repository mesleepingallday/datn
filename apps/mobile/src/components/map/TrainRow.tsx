import { memo } from 'react';
import { View } from 'react-native';
import type { Tone } from '../../lib/live-format';
import type { StationRowData, TrainRowData } from '../../lib/map/train-list';
import { cn } from '../../lib/utils';
import { Tap } from '../ui/tap';
import { Text } from '../ui/text';
import { TrainStub } from '../ui/train-stub';

const TONE: Record<Tone, string> = { ok: 'text-go', warn: 'text-warn', danger: 'text-danger', muted: 'text-ink-2' };

const row = (selected: boolean) =>
  cn('min-h-14 border-b border-hairline px-4 py-2.5', selected ? 'bg-go-soft' : 'web:hover:bg-surface-2 active:bg-surface-2');

/** To a screen reader, on the phone and (react-native-web reads only `aria-`, and a button is not "selected") on the web. */
const chosen = (selected: boolean) => ({ accessibilityState: { selected }, 'aria-current': selected });

type RowProps<T> = { row: T; selected: boolean; onPress(row: T): void };

/** A train in the list: code, route, departure if sorted by it, where it is and its status in words. Drawn again only when one of them changes. */
export const TrainRow = memo(function TrainRow({ row: r, selected, onPress }: RowProps<TrainRowData>) {
  return (
    <Tap
      ring="inside"
      className={cn(row(selected), 'flex-row items-center gap-3')}
      onPress={() => onPress(r)}
      accessibilityRole="button"
      accessibilityLabel={[r.code, r.route, r.departs, r.status, r.where].filter(Boolean).join(', ')}
      {...chosen(selected)}
    >
      <View className="min-w-16">
        <TrainStub code={r.code} />
      </View>
      <View className="flex-1 gap-0.5">
        <View className="flex-row justify-between gap-2">
          <Text variant="footnote" className="shrink font-medium">
            {r.route}
          </Text>
          <Text variant="footnote" className={cn('max-w-24 shrink-0 text-right font-medium', TONE[r.tone])}>
            {r.status}
          </Text>
        </View>
        {r.departs ? <Text variant="footnote">{r.departs}</Text> : null}
        {r.where ? (
          <Text variant="footnote" className="text-ink-2">
            {r.where}
          </Text>
        ) : null}
      </View>
    </Tap>
  );
});

export const StationRow = memo(function StationRow({ row: r, selected, onPress }: RowProps<StationRowData>) {
  return (
    <Tap
      ring="inside"
      className={cn(row(selected), 'justify-center gap-0.5')}
      onPress={() => onPress(r)}
      accessibilityRole="button"
      accessibilityLabel={`${r.name}, ${r.detail}`}
      {...chosen(selected)}
    >
      <Text variant="footnote" className="font-medium">
        {r.name}
      </Text>
      <Text variant="footnote" className="text-ink-2">
        {r.detail}
      </Text>
    </Tap>
  );
});
