import { Clock, CloudOff } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { cachedDataNote, isUnconfirmed, momentLabel } from '../lib/offline-cache';
import { Icon } from './ui/icon';
import { Text } from './ui/text';

type QueryLike = { data: unknown; isError: boolean; isFetchedAfterMount: boolean; dataUpdatedAt: number };

/**
 * "Data as of HH:MM": shown when a screen keeps saved data because the latest fetch failed.
 * `live`: also says from when an old reading is while the server has not answered yet.
 */
export function CachedDataNote({ query, live, className }: { query: QueryLike; live?: boolean; className?: string }) {
  const { t } = useTranslation();
  const now = Date.now();
  const note = cachedDataNote(
    { hasData: query.data !== undefined, isError: query.isError, dataUpdatedAt: query.dataUpdatedAt },
    now,
  );
  if (!note && !(live && isUnconfirmed(query, now))) return null;
  const label = !note ? t('live.updatedAt', { time: momentLabel(query.dataUpdatedAt, now) }) : note.date ? t('common.cachedAtDate', note) : t('common.cachedAt', note);
  return (
    <View
      accessibilityRole="text"
      className={`flex-row items-center gap-2 rounded-control bg-surface-2 px-3 py-2 ${className ?? ''}`}
    >
      <Icon as={note ? CloudOff : Clock} size={16} className="text-ink-2" />
      <Text variant="footnote" className="flex-1 text-ink-2">
        {label}
      </Text>
    </View>
  );
}
