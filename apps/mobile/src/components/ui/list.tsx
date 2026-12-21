import { Check, ChevronRight, type LucideIcon } from 'lucide-react-native';
import * as React from 'react';
import { View } from 'react-native';
import { cn } from '../../lib/utils';
import { HAIRLINE, hairlineBorder } from './divider';
import { Icon } from './icon';
import { Tap, type TapProps } from './tap';
import { Text } from './text';

/** A row's position in its InsetGroup: every row after the first draws a separator above itself. */
const RowIndexContext = React.createContext(0);

// Row geometry (dp): 16 side padding; a 22 icon then a 12 gap before the text.
const PAD = 16;
const ICON = 22;
const GAP = 12;

type InsetGroupProps = {
  /** A short heading above the group (footnote, sentence case). */
  title?: string;
  /** A note under the group. */
  footer?: string;
  className?: string;
  children: React.ReactNode;
};

/**
 * An inset grouped list (as in iOS Settings): rows on one surface with card radius and a hairline
 * edge, separated by hairlines that start at the row text. Children are usually `ListRow`s; any
 * other child is shown as is, without a separator.
 */
function InsetGroup({ title, footer, className, children }: InsetGroupProps) {
  const rows = React.Children.toArray(children).filter(React.isValidElement);
  return (
    <View className={cn('gap-2', className)}>
      {title ? (
        <Text variant="footnote" className="px-4 text-ink-2" accessibilityRole="header">
          {title}
        </Text>
      ) : null}
      <View className="overflow-hidden rounded-card border-hairline bg-surface" style={hairlineBorder}>
        {rows.map((row, i) => (
          <RowIndexContext.Provider key={row.key ?? i} value={i}>
            {row}
          </RowIndexContext.Provider>
        ))}
      </View>
      {footer ? (
        <Text variant="footnote" className="px-4 text-ink-2">
          {footer}
        </Text>
      ) : null}
    </View>
  );
}

type RowTone = 'default' | 'go' | 'danger';

const TITLE_TONE: Record<RowTone, string> = { default: 'text-ink', go: 'text-go', danger: 'text-danger' };
const ICON_TONE: Record<RowTone, string> = { default: 'text-go', go: 'text-go', danger: 'text-danger' };

type ListRowProps = Omit<TapProps, 'children' | 'onPress'> & {
  title: string;
  /** A second line under the title. */
  subtitle?: string;
  /** The current value, on the right in ink-2 (e.g. "Tiếng Việt"). */
  value?: string;
  /** A leading icon (go, or danger with `tone="danger"`). */
  icon?: LucideIcon;
  /** A leading 40 dp element (an avatar) instead of an icon. */
  leading?: React.ReactNode;
  /** Makes the row pressable; it then shows a chevron unless `chevron={false}`. */
  onPress?: TapProps['onPress'];
  chevron?: boolean;
  /** For choice lists: a go check mark on the right, and the selected state for screen readers. */
  selected?: boolean;
  /** Replaces the value and chevron with custom content (a switch, a tag). */
  trailing?: React.ReactNode;
  /** `go` for an action row ("Xem lại giới thiệu"), `danger` for a destructive one. */
  tone?: RowTone;
};

/** A row of an InsetGroup: at least 48 dp, wraps at large font scales. */
function ListRow({
  title,
  subtitle,
  value,
  icon,
  leading,
  onPress,
  chevron,
  selected,
  trailing,
  tone = 'default',
  disabled,
  className,
  accessibilityLabel,
  accessibilityState,
  ...props
}: ListRowProps) {
  const index = React.useContext(RowIndexContext);
  const showChevron = chevron ?? (onPress !== undefined && selected === undefined);
  const separatorInset = leading ? PAD + 40 + GAP : icon ? PAD + ICON + GAP : PAD;

  const body = (
    <>
      {index > 0 ? (
        <View
          className="absolute right-0 top-0 bg-hairline"
          style={{ left: separatorInset, height: HAIRLINE }}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
      ) : null}
      {leading ?? (icon ? <Icon as={icon} size={ICON} className={ICON_TONE[tone]} /> : null)}
      {/* Title and value share a line while they fit; at large font scales the value moves under
          the title (as iOS does) instead of breaking mid-word. */}
      <View className="flex-1 flex-row flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
        <View className="shrink grow gap-0.5">
          <Text className={TITLE_TONE[tone]}>{title}</Text>
          {subtitle ? (
            <Text variant="footnote" className="text-ink-2">
              {subtitle}
            </Text>
          ) : null}
        </View>
        {value && trailing === undefined ? <Text className="shrink text-ink-2">{value}</Text> : null}
      </View>
      {trailing ?? (
        <>
          {selected ? <Icon as={Check} size={20} className="text-go" /> : null}
          {showChevron ? <Icon as={ChevronRight} size={18} className="-mr-1 text-ink-3" /> : null}
        </>
      )}
    </>
  );

  const rowClass = cn('min-h-12 flex-row items-center gap-3 px-4 py-3', disabled && 'opacity-40', className);
  const label = accessibilityLabel ?? [title, subtitle, value].filter(Boolean).join(', ');

  if (onPress) {
    return (
      <Tap
        className={cn(rowClass, 'web:hover:bg-surface-2 active:bg-surface-2')}
        ring="inside"
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ ...accessibilityState, selected }}
        {...props}
      >
        {body}
      </Tap>
    );
  }
  // A static row reads as one element, unless its trailing content is a control of its own.
  const grouped = trailing === undefined;
  return (
    <View className={rowClass} accessible={grouped} accessibilityLabel={grouped ? label : undefined}>
      {body}
    </View>
  );
}

export { InsetGroup, ListRow };
export type { InsetGroupProps, ListRowProps, RowTone };
