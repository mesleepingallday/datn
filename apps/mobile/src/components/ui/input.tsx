import { CircleAlert, X, type LucideIcon } from 'lucide-react-native';
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { TextInput, View } from 'react-native';
import { useTheme } from '../../design/theme';
import { cn } from '../../lib/utils';
import { Icon } from './icon';
import { Tap } from './tap';
import { Text } from './text';

type InputProps = React.ComponentProps<typeof TextInput> & {
  /** A label above the field; also the field's accessibility label. */
  label?: string;
  /** A leading icon inside the field, e.g. Search. */
  icon?: LucideIcon;
  /** Shows a clear button while there is text; called when it is pressed. */
  onClear?: () => void;
  /** An error under the field (danger, with an icon); also marks the field invalid. */
  error?: string;
  /** Fixed text before the value, inside the field (e.g. "+84"). */
  prefix?: string;
  /** A control after the text (e.g. a show-password toggle), 48 dp square at most. */
  trailing?: React.ReactNode;
  /** Classes for the outer wrapper (label + field + error); `className` styles the TextInput. */
  containerClassName?: string;
};

/**
 * A single-line text field, 48 dp tall: a surface-2 fill with control radius that gains a go
 * edge while focused, or a danger edge with `error`. Optional label, leading icon and clear
 * button.
 */
function Input({
  label,
  icon,
  onClear,
  trailing,
  prefix,
  error,
  containerClassName,
  className,
  onFocus,
  onBlur,
  editable,
  accessibilityLabel,
  accessibilityHint,
  ...props
}: InputProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [focused, setFocused] = React.useState(false);
  const showClear = onClear !== undefined && typeof props.value === 'string' && props.value.length > 0;
  const edge = error ? 'border-danger' : focused ? 'border-go' : 'border-transparent';
  return (
    <View className={cn('gap-1.5', containerClassName)}>
      {label ? (
        <Text variant="footnote" className="px-1 text-ink-2">
          {label}
        </Text>
      ) : null}
      <View
        className={cn(
          'min-h-12 flex-row items-center rounded-control border-2 bg-surface-2',
          edge,
          icon ? 'pl-3' : 'pl-4',
          showClear || trailing ? 'pr-0' : 'pr-4',
          editable === false && 'opacity-40',
        )}
      >
        {icon ? <Icon as={icon} size={20} className="mr-2 text-ink-2" /> : null}
        {prefix ? <Text className="mr-2 text-ink-2">{prefix}</Text> : null}
        <TextInput
          className={cn('min-h-11 flex-1 py-2.5 font-sans text-base text-ink web:outline-none', className)}
          placeholderTextColor={colors.ink3}
          selectionColor={colors.go}
          editable={editable}
          maxFontSizeMultiplier={1.5}
          accessibilityLabel={accessibilityLabel ?? label}
          accessibilityHint={error ?? accessibilityHint}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          {...props}
        />
        {showClear ? (
          <Tap
            className="h-11 w-11 items-center justify-center rounded-full web:hover:bg-hairline"
            onPress={onClear}
            accessibilityRole="button"
            accessibilityLabel={t('common.clear')}
            hitSlop={2}
          >
            <Icon as={X} size={18} className="text-ink-2" />
          </Tap>
        ) : null}
        {trailing}
      </View>
      {error ? (
        <View className="flex-row items-start gap-1.5 px-1" accessibilityLiveRegion="polite">
          <Icon as={CircleAlert} size={16} className="mt-px text-danger" />
          <Text variant="footnote" className="shrink text-danger">
            {error}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

export { Input };
export type { InputProps };
