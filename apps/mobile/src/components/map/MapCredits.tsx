import { Fragment } from 'react';
import { Linking, Platform, View } from 'react-native';
import type { Credit } from '../../lib/map/base-style';
import { useFabLiftValue } from '../../state/fab-lift';
import { Text } from '../ui/text';

/** A real link on web (react-native-web takes `href` on Text; its types do not say so). */
const linkProps = (url: string) =>
  Platform.OS === 'web'
    ? { href: url, hrefAttrs: { target: 'blank', rel: 'noopener noreferrer' } }
    : { onPress: () => void Linking.openURL(url) };

/** The sources of the map, bottom left: clear of the chat button, and above an open sheet as that button is. */
export function MapCredits({ credits }: { credits: Credit[] }) {
  const lift = useFabLiftValue();
  return (
    <View pointerEvents="box-none" className="absolute left-2 right-24 items-start" style={{ bottom: 8 + lift }}>
      <Text variant="caption" className="rounded bg-surface px-2 py-1 font-sans text-ink-2">
        {credits.map((c, i) => (
          <Fragment key={c.label}>
            {i > 0 ? ', ' : null}
            <Text variant="caption" className="font-sans text-ink-2 underline" accessibilityRole="link" {...linkProps(c.url)}>
              {c.label.replaceAll('© ', '©\u00a0')}
            </Text>
          </Fragment>
        ))}
      </Text>
    </View>
  );
}
