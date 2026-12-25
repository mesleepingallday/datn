import { CircleAlert, Info } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CONTENT_MAX_WIDTH } from '../../lib/breakpoints';
import { Icon } from '../ui/icon';
import { Screen } from '../ui/screen';
import { ScreenHeader } from '../ui/screen-header';
import { Tap } from '../ui/tap';
import { Text } from '../ui/text';

/**
 * The frame of every sign-in screen: canvas, a back header (unless `header` is false), and a
 * keyboard-aware scroll view so the main button stays above the keyboard.
 */
export function AuthShell({
  title,
  header = true,
  onBack,
  children,
}: {
  title?: string;
  header?: boolean;
  onBack?: () => void;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Screen>
      <KeyboardAwareScrollView
        // A style, not a className: NativeWind does not map contentContainerClassName on this third-party ScrollView.
        contentContainerStyle={{ width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center', paddingHorizontal: 20, paddingBottom: insets.bottom + 32, flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
      >
        {header ? <ScreenHeader variant="back" title={title ?? ''} onBack={onBack} /> : <View className="h-4" />}
        <View className="flex-1 gap-5 pt-2">{children}</View>
      </KeyboardAwareScrollView>
    </Screen>
  );
}

/** A form-level error: danger text with an icon, announced to screen readers. */
export function FormError({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return (
    <View className="flex-row items-start gap-2 rounded-control bg-surface-2 p-3" accessibilityRole="alert" accessibilityLiveRegion="assertive">
      <Icon as={CircleAlert} size={18} className="mt-0.5 text-danger" />
      <Text variant="footnote" className="shrink text-danger">
        {message}
      </Text>
    </View>
  );
}

/** An information banner (surface-2, Info icon). */
export function Notice({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return (
    <View className="flex-row items-start gap-2 rounded-control bg-surface-2 p-3" accessibilityLiveRegion="polite">
      <Icon as={Info} size={18} className="mt-0.5 text-go" />
      <Text variant="footnote" className="shrink text-ink">
        {message}
      </Text>
    </View>
  );
}

/** "No account yet? Create account": a prompt and a go-coloured action (48 dp tall). */
export function FooterLink({ prompt, action, onPress, disabled }: { prompt: string; action: string; onPress(): void; disabled?: boolean }) {
  return (
    <View className="flex-row flex-wrap items-center justify-center gap-x-1">
      <Text className="text-ink-2">{prompt}</Text>
      <Tap
        className="min-h-12 items-center justify-center px-1"
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="link"
        accessibilityLabel={`${prompt} ${action}`}
      >
        <Text className="font-semibold text-go">{action}</Text>
      </Tap>
    </View>
  );
}
