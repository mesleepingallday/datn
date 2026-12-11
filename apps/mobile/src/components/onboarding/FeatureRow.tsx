import type { LucideIcon } from 'lucide-react-native';
import { View } from 'react-native';
import { Icon } from '../ui/icon';
import { Text } from '../ui/text';

type FeatureRowProps = { icon: LucideIcon; title: string; body: string };

/** One of onboarding step 2's three rows: an icon in a soft tile, a headline and one line. */
export function FeatureRow({ icon, title, body }: FeatureRowProps) {
  return (
    <View className="flex-row items-start gap-4">
      <View className="h-11 w-11 items-center justify-center rounded-control bg-surface">
        <Icon as={icon} size={22} className="text-go" />
      </View>
      <View className="flex-1 gap-0.5">
        <Text variant="headline">{title}</Text>
        <Text variant="footnote" className="text-ink-2">
          {body}
        </Text>
      </View>
    </View>
  );
}
