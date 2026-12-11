import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import { timeSlotWidth } from '../../lib/time-slot';
import { cn } from '../../lib/utils';
import { Text, type TextVariant } from './text';

type TimeSize = 'xl' | 'timeline' | 'body' | 'footnote';

/** Each size's type and how far it follows the OS font scale. */
const SIZE: Record<TimeSize, { fontSize: number; variant: TextVariant; className: string; maxScale: number }> = {
  /** Results: 28/32 bold. */
  xl: { fontSize: 28, variant: 'title', className: 'font-bold text-3xl', maxScale: 1.3 },
  /** Train timeline: 17/22 semibold. */
  timeline: { fontSize: 17, variant: 'headline', className: '', maxScale: 1.5 },
  body: { fontSize: 16, variant: 'body', className: 'font-medium', maxScale: 1.5 },
  footnote: { fontSize: 13, variant: 'footnote', className: 'font-medium', maxScale: 1.5 },
};

type TimeProps = {
  /** `HH:mm`; null shows `—` (not published). */
  value: string | null;
  /** An estimate: a `~` in its own gutter before the digits. */
  approx?: boolean;
  /**
   * Reserve the `~` gutter even when this time is exact, so a column of times lines up where some
   * are estimates. Default: only when `approx`.
   */
  gutter?: boolean;
  size?: TimeSize;
  /** Where the digits sit in the slot. */
  align?: 'left' | 'right';
  /** Colour class, e.g. `text-ink-2`. */
  className?: string;
};

/**
 * A time in a fixed-width slot (Be Vietnam Pro has no tabular digits): the slot is ~3.2 em and
 * follows the font scale, so times in a column align and `—` takes the same width.
 */
function Time({ value, approx = false, gutter, size = 'body', align = 'left', className }: TimeProps) {
  const { t } = useTranslation();
  const { fontScale } = useWindowDimensions();
  const s = SIZE[size];
  const withGutter = gutter ?? approx;
  const tilde = withGutter ? timeSlotWidth(s.fontSize, fontScale, { maxScale: s.maxScale, tilde: true }) - timeSlotWidth(s.fontSize, fontScale, { maxScale: s.maxScale }) : 0;
  const width = timeSlotWidth(s.fontSize, fontScale, { maxScale: s.maxScale }) + tilde;
  const label = value === null ? t('common.noTime') : approx ? t('common.approxTime', { time: value }) : value;
  const textClass = cn(s.className, className);
  return (
    <View
      className="flex-row items-baseline"
      style={{ width }}
      accessible
      accessibilityLabel={label}
    >
      {withGutter ? (
        <Text variant={s.variant} className={textClass} style={{ width: tilde }} maxFontSizeMultiplier={s.maxScale}>
          {approx ? '~' : ''}
        </Text>
      ) : null}
      <Text
        variant={s.variant}
        className={cn(textClass, 'flex-1')}
        style={{ textAlign: value === null ? 'center' : align }}
        maxFontSizeMultiplier={s.maxScale}
        numberOfLines={1}
      >
        {value ?? '—'}
      </Text>
    </View>
  );
}

export { Time };
export type { TimeProps, TimeSize };
