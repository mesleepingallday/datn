import { Check, type LucideIcon } from 'lucide-react-native';
import { View } from 'react-native';
import { cn } from '../../lib/utils';
import { Icon } from './icon';
import { Tap, type TapProps } from './tap';
import { Text } from './text';

type ChipProps = Omit<TapProps, 'children'> & {
  label: string;
  /** Selected: a go-soft fill, go label and a check mark (so the state never rests on colour). */
  selected?: boolean;
  /** A leading icon, shown while not selected (the check takes its place when selected). */
  icon?: LucideIcon;
};

/**
 * A selectable pill: filters, choices, suggestions. 40 dp tall with a 4 dp hit slop above and
 * below, so the touch target is 48. Use `Tag` for a label that is not pressable.
 */
function Chip({ label, selected = false, icon, disabled, className, accessibilityState, ...props }: ChipProps) {
  const lead = selected ? Check : icon;
  return (
    <Tap
      className={cn(
        'min-h-10 flex-row items-center justify-center gap-1.5 self-start rounded-full py-2',
        lead ? 'pl-3 pr-4' : 'px-4',
        selected
          ? 'bg-go-soft web:hover:opacity-90 active:opacity-80'
          : 'bg-surface-2 web:hover:bg-hairline active:opacity-80',
        disabled && 'opacity-40',
        className,
      )}
      hitSlop={{ top: 4, bottom: 4 }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ ...accessibilityState, selected }}
      disabled={disabled}
      {...props}
    >
      {lead ? <Icon as={lead} size={16} className={selected ? 'text-go' : 'text-ink-2'} /> : null}
      <Text variant="footnote" className={cn('shrink font-medium', selected ? 'text-go' : 'text-ink')}>
        {label}
      </Text>
    </Tap>
  );
}

type TagTone = 'go' | 'neutral';

const TAG_TONE: Record<TagTone, { box: string; text: string }> = {
  /** "Nhanh nhất" / Fastest and other good news. */
  go: { box: 'bg-go-soft', text: 'text-go' },
  /** Plain facts such as "Tàu đêm" / Overnight. */
  neutral: { box: 'bg-surface-2', text: 'text-ink-2' },
};

type TagProps = {
  label: string;
  tone?: TagTone;
  icon?: LucideIcon;
  className?: string;
};

/** A small static label in a pill: caption type, go-soft with a go label by default. */
function Tag({ label, tone = 'go', icon, className }: TagProps) {
  const look = TAG_TONE[tone];
  return (
    <View className={cn('min-h-6 flex-row items-center gap-1 self-start rounded-full px-2.5 py-1', look.box, className)}>
      {icon ? <Icon as={icon} size={13} className={look.text} /> : null}
      <Text variant="caption" className={look.text}>
        {label}
      </Text>
    </View>
  );
}

export { Chip, Tag };
export type { ChipProps, TagProps, TagTone };
