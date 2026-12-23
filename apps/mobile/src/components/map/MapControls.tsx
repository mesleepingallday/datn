import { Check, Layers, Minus, Plus, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useTheme } from '../../design/theme';
import { shadow } from '../../design/tokens';
import type { BaseMap } from '../../lib/map/base-style';
import type { MapRoom } from '../../lib/map/camera';
import { cn } from '../../lib/utils';
import { hairlineBorder } from '../ui/divider';
import { Icon } from '../ui/icon';
import { Tap } from '../ui/tap';
import { Text } from '../ui/text';

const HOVER = 'bg-surface web:hover:bg-surface-2 active:bg-surface-2';

function ZoomButton({ icon, label, onPress }: { icon: LucideIcon; label: string; onPress(): void }) {
  return (
    <Tap className={cn('h-12 w-12 items-center justify-center', HOVER)} ring="inside" accessibilityRole="button" accessibilityLabel={label} onPress={onPress}>
      <Icon as={icon} />
    </Tap>
  );
}

type MapControlsProps = {
  base: BaseMap;
  onBase(base: BaseMap): void;
  /** Zoom buttons (web); a phone pinches. */
  onZoom?(by: 1 | -1): void;
  room: MapRoom;
};

/** The chat button above what covers the map, with the space around it. */
const CHAT = 88;
const BUTTON = 48;

/** The map's own controls, top right under the line chips: the choice of base map and, on web, zoom. */
export function MapControls({ base, onBase, onZoom, room }: MapControlsProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const floating = [shadow, hairlineBorder, { backgroundColor: colors.surface }];
  // On a short map the open list or a card takes the place of the controls, the zoom first.
  const top = Math.max(64, room.top);
  const left = room.height - top - room.bottom - CHAT;
  if (left < BUTTON) return null;
  const options: { value: BaseMap; label: string }[] = [
    { value: 'satellite', label: t('map.baseSatellite') },
    { value: 'street', label: t('map.baseStreet') },
  ];
  return (
    <View pointerEvents="box-none" className="absolute right-3 items-end gap-2" style={{ top }}>
      <View className="overflow-hidden rounded-control border-hairline" style={floating}>
        <Tap
          className={cn('min-h-12 flex-row items-center justify-center gap-2 px-3', HOVER)}
          ring="inside"
          accessibilityRole="button"
          accessibilityLabel={t('map.baseLabel')}
          accessibilityState={{ expanded: open }}
          // react-native-web reads the aria- props, not `accessibilityState`.
          aria-expanded={open}
          onPress={() => setOpen(!open)}
        >
          <Icon as={Layers} />
          <Text variant="footnote" className="font-medium">
            {t('map.base')}
          </Text>
        </Tap>
      </View>
      {open ? (
        <View
          className="overflow-hidden rounded-control border-hairline"
          style={floating}
          accessibilityRole="radiogroup"
          accessibilityLabel={t('map.baseLabel')}
        >
          {options.map((o) => {
            const selected = o.value === base;
            return (
              <Tap
                key={o.value}
                className={cn('min-h-12 flex-row items-center gap-2 px-4', HOVER)}
                ring="inside"
                accessibilityRole="radio"
                accessibilityLabel={o.label}
                accessibilityState={{ checked: selected }}
                aria-checked={selected}
                onPress={() => {
                  onBase(o.value);
                  setOpen(false);
                }}
              >
                <View className="w-5">{selected ? <Icon as={Check} className="text-go" /> : null}</View>
                <Text variant="footnote" className={cn('font-medium', selected && 'text-go')}>
                  {o.label}
                </Text>
              </Tap>
            );
          })}
        </View>
      ) : null}
      {onZoom && left >= 3 * BUTTON + 8 ? (
        <View className="overflow-hidden rounded-control border-hairline" style={floating}>
          <ZoomButton icon={Plus} label={t('map.zoomIn')} onPress={() => onZoom(1)} />
          <ZoomButton icon={Minus} label={t('map.zoomOut')} onPress={() => onZoom(-1)} />
        </View>
      ) : null}
    </View>
  );
}
