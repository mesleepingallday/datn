import { Fragment } from 'react';
import { Linking, Platform, View } from 'react-native';
import type { Credit } from '../../lib/map/base-style';
import { Text } from '../ui/text';

/** A real link on web (react-native-web takes `href` on Text; its types do not say so). */
const linkProps = (url: string) =>
  Platform.OS === 'web'
    ? { href: url, hrefAttrs: { target: 'blank', rel: 'noopener noreferrer' } }
    : { onPress: () => void Linking.openURL(url) };

/** The sources of the map, always readable in its bottom left corner, clear of the chat button. */
export function MapCredits({ credits }: { credits: Credit[] }) {
  return (
    <View pointerEvents="box-none" className="absolute bottom-2 left-2 right-24 items-start">
      <Text variant="caption" className="rounded bg-surface px-2 py-1 font-sans text-ink-2">
        {credits.map((c, i) => (
          <Fragment key={c.label}>
            {i > 0 ? ', ' : null}
            <Text variant="caption" className="font-sans text-ink-2 underline" accessibilityRole="link" {...linkProps(c.url)}>
              {c.label}
            </Text>
          </Fragment>
        ))}
      </Text>
    </View>
  );
}
