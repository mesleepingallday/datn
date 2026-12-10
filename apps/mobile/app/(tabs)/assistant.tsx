import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChatPanel } from '../../src/components/ChatPanel';

export default function AssistantScreen() {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, paddingTop: insets.top }} className="bg-sleeper">
      <ChatPanel />
    </View>
  );
}
