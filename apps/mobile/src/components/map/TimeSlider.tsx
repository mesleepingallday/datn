import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PanResponder, View, type AccessibilityActionEvent } from 'react-native';
import { keyMove, momentAt, momentText, RANGE_MS, shareOf, STEP_MS, stepBy } from '../../lib/map/time-slider';
import { cn } from '../../lib/utils';
import { useLiveStatus } from '../../state/live';

const THUMB = 24;
/** A press this near the thumb takes hold of it; one further off brings it there. */
const GRAB = 24;
/** The thumb goes back slowly as the clock goes on. */
const CLOCK_MS = 10_000;

/** For the browser only, which must leave the drag to the slider; React Native's types do not know these. */
const webStyle = { touchAction: 'none', userSelect: 'none', cursor: 'pointer' } as object;

type TimeSliderProps = {
  /** The chosen moment; null is now, in the middle. */
  at: Date | null;
  onChange(at: Date | null): void;
  className?: string;
};

/**
 * 12 hours back and ahead of now in steps of 5 minutes, by finger, mouse, keyboard or screen
 * reader. 44 pt high and as wide as its place, which must not change while it is dragged.
 */
export function TimeSlider({ at, onChange, className }: TimeSliderProps) {
  const { t } = useTranslation();
  const { serverNow, speed, epoch } = useLiveStatus();
  const [now, setNow] = useState(serverNow);
  // During a drag the track stands for the same hours all the time.
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    if (dragging) return;
    setNow(serverNow());
    const timer = setInterval(() => setNow(serverNow()), speed > 1 ? 1000 : CLOCK_MS);
    return () => clearInterval(timer);
  }, [dragging, serverNow, speed, epoch]);

  const [width, setWidth] = useState(0);
  const length = Math.max(1, width - THUMB);
  const share = shareOf(at, now);
  const latest = useRef({ at, onChange, now, length, serverNow });
  latest.current = { at, onChange, now, length, serverNow };

  const pan = useMemo(() => {
    let fromPx = 0;
    const moveTo = (px: number) => {
      const { length: l, now: n, onChange: change } = latest.current;
      change(momentAt(px / l, n));
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // Neither the map nor a swipe of the page may take the drag over.
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        // The clock may have been set since the last look.
        const { at: from, length: l, serverNow: clock } = latest.current;
        const start = clock();
        latest.current.now = start;
        setNow(start);
        setDragging(true);
        const thumb = shareOf(from, start) * l;
        const pressed = e.nativeEvent.locationX - THUMB / 2;
        fromPx = Math.abs(pressed - thumb) <= GRAB ? thumb : pressed;
        if (fromPx !== thumb) moveTo(fromPx);
      },
      onPanResponderMove: (_, g) => {
        if (g.dx !== 0) moveTo(fromPx + g.dx);
      },
      onPanResponderRelease: () => setDragging(false),
      onPanResponderTerminate: () => setDragging(false),
    });
  }, []);

  const step = (byMs: number) => onChange(stepBy(at, byMs, serverNow()));
  const keyboard = {
    onKeyDown: (e: { key: string; preventDefault(): void }) => {
      const move = keyMove(e.key);
      if (move === null) return;
      e.preventDefault();
      if (move === 'now') onChange(null);
      else step(move);
    },
  } as object;

  const minutes = RANGE_MS / 60_000;
  return (
    <View
      {...pan.panHandlers}
      {...keyboard}
      className={cn('h-11 justify-center rounded-control web:focus-visible:[outline-style:solid] web:focus-visible:outline-2 web:focus-visible:-outline-offset-2 web:focus-visible:outline-go', className)}
      style={webStyle}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessible
      tabIndex={0}
      accessibilityRole="adjustable"
      accessibilityLabel={t('map.timeSlider')}
      aria-valuemin={-minutes}
      aria-valuemax={minutes}
      aria-valuenow={Math.round((share * 2 - 1) * minutes)}
      aria-valuetext={at ? momentText(at) : t('map.timeNow')}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e: AccessibilityActionEvent) => step(e.nativeEvent.actionName === 'increment' ? STEP_MS : -STEP_MS)}
    >
      {/* Not to be pressed themselves: a press is measured from the edge of the slider. */}
      <View pointerEvents="none" style={{ marginHorizontal: THUMB / 2 }} className="h-1 rounded-full bg-ink-3" />
      <View pointerEvents="none" className="absolute h-4 w-0.5 rounded-full bg-ink-2" style={{ left: width / 2 - 1 }} />
      <View
        pointerEvents="none"
        className="absolute rounded-full border-2 border-surface bg-go"
        style={{ width: THUMB, height: THUMB, left: share * length }}
      />
    </View>
  );
}
