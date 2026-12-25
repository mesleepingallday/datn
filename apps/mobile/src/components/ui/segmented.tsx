import type { LucideIcon } from 'lucide-react-native';
import { View } from 'react-native';
import { cn } from '../../lib/utils';
import { hairlineBorder } from './divider';
import { Icon } from './icon';
import { Tap } from './tap';
import { Text } from './text';

type SegmentedOption<T extends string> = { value: T; label: string; icon?: LucideIcon };

type SegmentedProps<T extends string> = {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Names the control for screen readers, e.g. "Chế độ xem". */
  accessibilityLabel?: string;
  className?: string;
};

/**
 * An iOS-style segmented control: a surface-2 track, the selected segment a raised surface with
 * a go semibold label. Segments share the width equally; the whole 48 dp height is pressable.
 * No slide animation (the spec lists none): the selection moves instantly.
 */
function Segmented<T extends string>({ options, value, onChange, accessibilityLabel, className }: SegmentedProps<T>) {
  return (
    <View
      className={cn('min-h-12 flex-row rounded-control bg-surface-2', className)}
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
    >
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Tap
            key={o.value}
            className="flex-1 rounded-control p-1"
            onPress={() => {
              if (!selected) onChange(o.value);
            }}
            accessibilityRole="tab"
            accessibilityLabel={o.label}
            accessibilityState={{ selected }}
            // react-native-web reads this one.
            aria-selected={selected}
            ring="inside"
          >
            <View
              className={cn(
                'min-h-10 flex-1 flex-row items-center justify-center gap-1 rounded-[10px] px-2 py-1.5',
                selected ? 'border-hairline bg-surface' : 'border-transparent',
              )}
              style={hairlineBorder}
            >
              {o.icon ? <Icon as={o.icon} size={16} className={selected ? 'text-go' : 'text-ink-2'} /> : null}
              <Text
                variant="footnote"
                className={cn('shrink text-center', selected ? 'font-semibold text-go' : 'font-medium text-ink-2')}
              >
                {o.label}
              </Text>
            </View>
          </Tap>
        );
      })}
    </View>
  );
}

export { Segmented };
export type { SegmentedOption, SegmentedProps };
