import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Platform, View } from 'react-native';
import { shadow } from '../../design/tokens';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import type { Credit } from '../../lib/map/base-style';
import { useFabLiftValue } from '../../state/fab-lift';
import { Tap } from '../ui/tap';
import { Text } from '../ui/text';

/** A real link on web (react-native-web takes `href` on Text; its types do not say so). */
const linkProps = (url: string) =>
  Platform.OS === 'web'
    ? { href: url, hrefAttrs: { target: 'blank', rel: 'noopener noreferrer' } }
    : { onPress: () => void Linking.openURL(url) };

function CreditLink({ credit, className }: { credit: Credit; className?: string }) {
  return (
    <Text variant="caption" className={`font-sans text-ink-2 underline ${className ?? ''}`} accessibilityRole="link" {...linkProps(credit.url)}>
      {credit.label.replaceAll('© ', '©\u00a0')}
    </Text>
  );
}

/**
 * The sources of the map, bottom left: clear of the chat button, and above an open sheet as that
 * button is. All of them where there is room; on a phone one line that opens the full list.
 */
export function MapCredits({ short, all }: { short: string; all: Credit[] }) {
  const { t } = useTranslation();
  const lift = useFabLiftValue();
  const wide = useBreakpoint() === 'expanded';
  const [open, setOpen] = useState(false);
  if (wide)
    return (
      <View pointerEvents="box-none" className="absolute left-2 right-24 items-start" style={{ bottom: 8 + lift }}>
        <Text variant="caption" className="rounded bg-surface px-2 py-1 font-sans text-ink-2">
          {all.map((c, i) => (
            <Fragment key={c.label}>
              {i > 0 ? ', ' : null}
              <CreditLink credit={c} />
            </Fragment>
          ))}
        </Text>
      </View>
    );
  return (
    <View pointerEvents="box-none" className="absolute left-2 right-20 items-start" style={{ bottom: 8 + lift }}>
      {open ? (
        <View className="rounded-control bg-surface px-3 py-1" style={shadow} accessibilityLabel={t('map.credits')}>
          {all.map((c) => (
            <CreditLink key={c.label} credit={c} className="py-3.5" />
          ))}
        </View>
      ) : null}
      {/* A 44 pt target around a small line that covers little of the map. */}
      <Tap
        className="min-h-11 justify-end"
        accessibilityRole="button"
        accessibilityLabel={`${t('map.credits')}: ${short}`}
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        onPress={() => setOpen(!open)}
      >
        <Text variant="caption" className="rounded bg-surface px-2 py-1 font-sans text-ink-2 underline">
          {short}
        </Text>
      </Tap>
    </View>
  );
}
