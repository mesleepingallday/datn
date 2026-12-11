import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, type ComponentRef } from 'react';
import { TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChatPanel } from '../../src/components/ChatPanel';

export default function AssistantScreen() {
  const insets = useSafeAreaInsets();
  const { compose } = useLocalSearchParams<{ compose?: string }>();
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);

  // `compose` (from Home's ask pill): focus the field once when the screen gains focus, then clear it.
  useFocusEffect(
    useCallback(() => {
      if (!compose) return;
      // Not cancelled on cleanup: clearing the param below re-runs this effect.
      setTimeout(() => inputRef.current?.focus(), 50);
      router.setParams({ compose: undefined });
    }, [compose]),
  );

  return (
    <View style={{ flex: 1, paddingTop: insets.top }} className="bg-surface">
      <ChatPanel composerRef={inputRef} />
    </View>
  );
}
