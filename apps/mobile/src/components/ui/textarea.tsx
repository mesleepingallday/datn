import * as React from 'react';
import { Platform, TextInput } from 'react-native';
import { useTheme } from '../../design/theme';
import { cn } from '../../lib/utils';

/**
 * A multi-line text field: a surface-2 fill, control radius, and a go edge while focused.
 * The chat composer overrides the look through className (`border-0 bg-transparent …`).
 */
function Textarea({
  className,
  multiline = true,
  numberOfLines = Platform.select({ web: 2, native: 1 }),
  onFocus,
  onBlur,
  ...props
}: React.ComponentProps<typeof TextInput>) {
  const { colors } = useTheme();
  const [focused, setFocused] = React.useState(false);
  return (
    <TextInput
      className={cn(
        'min-h-12 w-full rounded-control border-2 bg-surface-2 px-4 py-2.5 font-sans text-base text-ink web:outline-none',
        focused ? 'border-go' : 'border-transparent',
        props.editable === false && 'opacity-40',
        className,
      )}
      placeholderTextColor={colors.ink3}
      selectionColor={colors.go}
      multiline={multiline}
      numberOfLines={numberOfLines}
      textAlignVertical="top"
      maxFontSizeMultiplier={1.5}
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
  );
}

export { Textarea };
