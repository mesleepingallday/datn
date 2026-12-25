import { Image, View } from 'react-native';
import { initials } from '../../lib/auth-format';
import { Text } from '../ui/text';

/** The account's picture: the Google photo, or initials on go-soft. 40 dp, decorative. */
export function Avatar({ name, image, size = 40 }: { name: string; image?: string | null; size?: number }) {
  return (
    <View
      className="items-center justify-center overflow-hidden rounded-full bg-go-soft"
      style={{ width: size, height: size }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {image ? (
        <Image source={{ uri: image }} style={{ width: size, height: size }} />
      ) : (
        <Text className="font-semibold text-go" maxFontSizeMultiplier={1}>
          {initials(name)}
        </Text>
      )}
    </View>
  );
}
