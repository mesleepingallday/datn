import { useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, TextInput, View, type TextInputProps } from 'react-native';
import { useTheme } from '../../design/theme';
import { cn } from '../../lib/utils';
import { Text } from './text';

const LENGTH = 6;

/** Keeps only digits, at most six (so a pasted "123 456" works). */
export function cleanCode(text: string): string {
  return text.replace(/\D/g, '').slice(0, LENGTH);
}

type CodeInputProps = {
  value: string;
  onChange(code: string): void;
  /** Called once when the sixth digit is in. */
  onComplete?(code: string): void;
  /** The field's accessibility label ("Verification code, 6 digits"). */
  label: string;
  /** Marks the cells as wrong (danger edge). */
  invalid?: boolean;
  editable?: boolean;
  autoFocus?: boolean;
};

const AUTOFILL: Pick<TextInputProps, 'autoComplete' | 'textContentType'> = Platform.select({
  android: { autoComplete: 'sms-otp' as const },
  ios: { textContentType: 'oneTimeCode' as const },
  default: { autoComplete: 'one-time-code' as const },
});

/**
 * Six code cells over one hidden TextInput, so paste, SMS autofill and the number pad all work
 * as for a normal field. The cells (48 wide, at least 56 tall) grow with the font scale; the
 * active one has a go edge. On a narrow phone they shrink to fit. Reads as one text field to screen readers.
 */
export function CodeInput({ value, onChange, onComplete, label, invalid, editable = true, autoFocus = true }: CodeInputProps) {
  const { colors } = useTheme();
  const ref = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  const active = Math.min(value.length, LENGTH - 1);

  const change = (text: string) => {
    const next = cleanCode(text);
    onChange(next);
    if (next.length === LENGTH && value.length < LENGTH) onComplete?.(next);
  };

  return (
    <Pressable onPress={() => ref.current?.focus()} accessible={false} className="max-w-full self-center">
      <View className="flex-row gap-2" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {Array.from({ length: LENGTH }, (_, i) => {
          const edge = invalid ? 'border-danger' : focused && i === active ? 'border-go' : 'border-transparent';
          return (
            <View key={i} className={cn('min-h-14 w-12 shrink items-center justify-center rounded-control border-2 bg-surface-2', edge)}>
              <Text variant="title" className="text-center" style={{ fontVariant: ['tabular-nums'] }}>
                {value[i] ?? ''}
              </Text>
            </View>
          );
        })}
      </View>
      <TextInput
        ref={ref}
        value={value}
        onChangeText={change}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        editable={editable}
        autoFocus={autoFocus}
        keyboardType="number-pad"
        inputMode="numeric"
        maxLength={LENGTH}
        maxFontSizeMultiplier={1.3}
        selectionColor={colors.go}
        caretHidden
        accessibilityLabel={label}
        // Covers the cells, invisible: taps and focus land on the real field.
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.015, color: 'transparent' }}
        {...AUTOFILL}
      />
    </Pressable>
  );
}
