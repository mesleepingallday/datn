import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import { formatBoardClock, formatBoardDate, scrambleFrame } from '../../lib/board';
import { Text } from '../ui/text';

const SUGGESTIONS = ['route', 'stops', 'station'] as const;
const STAGGER_MS = 120;
const ROW_MS = 380;
const TICK_MS = 50;

/** Characters cycle through random glyphs, then settle left to right. Runs once per mount. */
function FlapText({ text, index, animate }: { text: string; index: number; animate: boolean }) {
  const [shown, setShown] = useState(animate ? scrambleFrame(text, 0) : text);
  useEffect(() => {
    if (!animate) {
      setShown(text);
      return;
    }
    const start = Date.now() + index * STAGGER_MS;
    const id = setInterval(() => {
      const p = (Date.now() - start) / ROW_MS;
      if (p >= 1) {
        setShown(text);
        clearInterval(id);
      } else {
        setShown(scrambleFrame(text, p));
      }
    }, TICK_MS);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animate]);
  return (
    <Text className="flex-1 font-medium text-base text-livery" style={{ lineHeight: 24 }}>
      {shown}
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

  return (
    <View
      className="overflow-hidden rounded-2xl bg-navy"
      accessible={false}
      accessibilityLabel={t('assistant.boardLabel')}
    >
      {compact ? null : (
        <View className="flex-row items-baseline justify-between px-4 pt-4 pb-2">
          <Text
            className="font-semibold text-livery"
            style={{ fontSize: 28, lineHeight: 34, fontVariant: ['tabular-nums'] }}
          >
            {formatBoardClock(now)}
          </Text>
          <Text className="font-medium text-sleeper/80 text-base">{formatBoardDate(now, i18n.language)}</Text>
        </View>
      )}
      <View className={compact ? 'py-1' : 'pb-2'}>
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
