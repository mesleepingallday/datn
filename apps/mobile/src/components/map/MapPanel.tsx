import { ChevronUp, Clock, List } from 'lucide-react-native';
import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { PanResponder, View } from 'react-native';
import { useKeyboardState } from 'react-native-keyboard-controller';
import { useTheme } from '../../design/theme';
import { shadow } from '../../design/tokens';
import { cardMaxHeight, listHeight } from '../../lib/map/bottom-room';
import { heightOf } from '../../lib/measured';
import { Icon } from '../ui/icon';
import { Tap } from '../ui/tap';
import { Text } from '../ui/text';
import { StaleNote, type Stale } from './StaleNote';
import { SlotCard } from './TimeBar';

/** Dragged down this far, the panel closes. */
const CLOSE_DRAG = 40;

type MapBottomProps = {
  /** The height of the map, of which the list and the cards leave some free. */
  mapHeight: number;
  /** The height of `aboveBar`, once measured. */
  slotHeight: number;
  onSlotHeight(px: number): void;
  onHeight(px: number): void;
  /** THE SLOT over the bar: the time slider, and the note that positions are estimates. */
  aboveBar?: ReactNode;
  /** "34 tàu đang chạy". */
  count: string;
  /** Set when the trains are not live any more. The list says so itself, and so does the card of a train: null then. */
  stale: Stale | null;
  open: boolean;
  onOpen(open: boolean): void;
  /** Opens the time slider, which stands in `aboveBar`; left out while something of it is there. */
  onTime?(): void;
  /** The list, drawn while `open`. */
  list: ReactNode;
  /** What is selected; it takes the bar's place. */
  card: ReactNode;
};

/**
 * The lower edge of the map on a phone. From the tab bar up: the bar (or the open list, or the
 * card of what is selected, one at a time), then `aboveBar`. The chat button and the credits stand
 * on top of it all.
 */
export function MapBottom({ mapHeight, slotHeight, onSlotHeight, onHeight, aboveBar, count, stale, open, onOpen, onTime, list, card }: MapBottomProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const keyboard = useKeyboardState((s) => (s.isVisible ? s.height : 0));
  const height = listHeight({ map: mapHeight, slot: slotHeight, keyboard });
  const drag = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dy > 8 && g.dy > Math.abs(g.dx),
        onPanResponderRelease: (_, g) => {
          if (g.dy > CLOSE_DRAG) onOpen(false);
        },
      }),
    [onOpen],
  );
  const surface = [shadow, { backgroundColor: colors.surface }];
  return (
    <View pointerEvents="box-none" className="absolute bottom-0 left-0 right-0" style={{ zIndex: 1000, paddingBottom: open ? keyboard : 0 }} onLayout={heightOf(onHeight)}>
      <View pointerEvents="box-none" onLayout={heightOf(onSlotHeight)}>
        {aboveBar}
        {stale && card && !open ? (
          <SlotCard>
            <StaleNote stale={stale} />
          </SlotCard>
        ) : null}
      </View>
      {open ? (
        <View className="overflow-hidden rounded-t-sheet" style={[...surface, { height }]} accessibilityLabel={t('map.list')}>
          <View {...drag.panHandlers}>
            <Tap
              className="min-h-11 items-center justify-center"
              ring="inside"
              accessibilityRole="button"
              accessibilityLabel={t('map.closeList')}
              onPress={() => onOpen(false)}
            >
              <View className="h-1 w-10 rounded-full bg-ink-3" />
            </Tap>
          </View>
          {list}
        </View>
      ) : (
        (card ? (
          <View style={{ maxHeight: cardMaxHeight({ map: mapHeight, slot: slotHeight }) }}>{card}</View>
        ) : (
          <View className="rounded-t-card" style={surface}>
            {stale ? <StaleNote stale={stale} className="border-b border-hairline pl-5 pr-3" /> : null}
            <View className="flex-row">
              <Tap
                className="min-h-14 flex-1 flex-row items-center gap-3 rounded-t-card pl-5 pr-3 web:hover:bg-surface-2 active:bg-surface-2"
                ring="inside"
                accessibilityRole="button"
                accessibilityLabel={`${count}. ${t('map.openList')}`}
                accessibilityState={{ expanded: false }}
                aria-expanded={false}
                onPress={() => onOpen(true)}
              >
                <Icon as={List} size={20} className="text-go" />
                <Text className="flex-1 font-medium">{count}</Text>
                <Icon as={ChevronUp} size={20} className="text-ink-2" />
              </Tap>
              {onTime ? (
                <Tap
                  className="flex-row items-center gap-2 border-l border-hairline px-4 web:hover:bg-surface-2 active:bg-surface-2"
                  ring="inside"
                  accessibilityRole="button"
                  accessibilityLabel={t('map.timeOpenLabel')}
                  onPress={onTime}
                >
                  <Icon as={Clock} size={20} className="text-go" />
                  <Text variant="footnote" className="font-semibold text-go">
                    {t('map.timeOpen')}
                  </Text>
                </Tap>
              ) : null}
            </View>
          </View>
        ))
      )}
    </View>
  );
}

/** The width of the column at the right of a wide window. */
export const COLUMN_WIDTH = 340;

/** The column at the right of a wide window: what is selected, then the list, always open. */
export function MapColumn({ count, list, card }: Pick<MapBottomProps, 'count' | 'list' | 'card'>) {
  return (
    <View className="border-l border-hairline bg-surface" style={{ width: COLUMN_WIDTH }}>
      {card ? <View className="border-b border-hairline">{card}</View> : null}
      <Text variant="headline" className="px-4 pb-2 pt-4" accessibilityRole="header">
        {count}
      </Text>
      {list}
    </View>
  );
}
