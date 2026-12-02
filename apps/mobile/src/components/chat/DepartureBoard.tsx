import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import { formatBoardClock, formatBoardDate, scrambleFrame } from '../../lib/board';
import { Text } from '../ui/text';

const SUGGESTIONS = ['route', 'stops', 'station'] as const;
const STAGGER_MS = 120;
const ROW_MS = 380;
const TICK_MS = 50;

/** Characters cycle through random glyphs, then settle left to right. Runs once per mount; later text changes render directly. */
function FlapText({ text, index, animate }: { text: string; index: number; animate: boolean }) {
  const [frame, setFrame] = useState<string | null>(null); // null = show final text
  const played = useRef(false);
  useEffect(() => {
    if (!animate) {
      setFrame(null);
      return;
    }
    if (played.current) return;
    const start = Date.now() + index * STAGGER_MS;
    setFrame(scrambleFrame(text, 0));
    const id = setInterval(() => {
      const p = (Date.now() - start) / ROW_MS;
      if (p >= 1) {
        played.current = true;
        setFrame(null);
        clearInterval(id);
      } else {
        setFrame(scrambleFrame(text, p));
      }
    }, TICK_MS);
    return () => {
      clearInterval(id);
      setFrame(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animate]);
  return (
    <Text className="flex-1 font-medium text-base text-livery" style={{ lineHeight: 24 }}>
      {frame ?? text}
    </Text>
  );
}

export function DepartureBoard({ compact, onPick }: { compact: boolean; onPick: (text: string) => void }) {
  const { t, i18n } = useTranslation();
  const reduce = useReduceMotion();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000 - (Date.now() % 60_000) + 50);
    return () => clearInterval(id);
  }, [now]);

  const clock = formatBoardClock(now);
  const date = formatBoardDate(now, i18n.language);

  return (
    <View className="overflow-hidden rounded-2xl bg-navy">
      {compact ? (
        <View
          accessible
          accessibilityRole="header"
          accessibilityLabel={t('assistant.boardLabel')}
          style={{ height: 1 }}
        />
      ) : (
        <View
          className="flex-row items-baseline justify-between px-4 pt-4 pb-2"
          accessible
          accessibilityRole="header"
          accessibilityLabel={`${t('assistant.boardLabel')}, ${clock}, ${date}`}
        >
          <Text
            className="font-semibold text-livery"
            style={{ fontSize: 28, lineHeight: 34, fontVariant: ['tabular-nums'] }}
          >
            {clock}
          </Text>
          <Text className="font-medium text-sleeper/80 text-base">{date}</Text>
        </View>
      )}
      <View
        className={compact ? 'py-1' : 'pb-2'}
        accessibilityRole="list"
      >
        {SUGGESTIONS.map((k, i) => {
          const text = t(`assistant.suggestions.${k}`);
          return (
            <Pressable
              key={k}
              className="min-h-12 flex-row items-center gap-3 px-4 py-2 active:bg-sleeper/10"
              onPress={() => onPick(text)}
              accessibilityRole="button"
              accessibilityLabel={text}
            >
              <Text className="font-bold text-livery text-base">▸</Text>
              <FlapText text={text} index={i} animate={!reduce} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
