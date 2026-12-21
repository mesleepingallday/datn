import { CloudOff } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { cachedDataNote } from '../lib/offline-cache';
import { Icon } from './ui/icon';
import { Text } from './ui/text';

type QueryLike = { data: unknown; isError: boolean; dataUpdatedAt: number };

/** "Data as of HH:MM": shown when a screen keeps saved data because the latest fetch failed. */
export function CachedDataNote({ query, className }: { query: QueryLike; className?: string }) {
  const { t } = useTranslation();
  const note = cachedDataNote(
    { hasData: query.data !== undefined, isError: query.isError, dataUpdatedAt: query.dataUpdatedAt },
    Date.now(),
  );
  if (!note) return null;
  const label = note.date ? t('common.cachedAtDate', note) : t('common.cachedAt', note);
  return (
    <View
      accessibilityRole="text"
      className={`flex-row items-center gap-2 rounded-control bg-surface-2 px-3 py-2 ${className ?? ''}`}
    >
      <Icon as={CloudOff} size={16} className="text-ink-2" />
      <Text variant="footnote" className="flex-1 text-ink-2">
        {label}
      </Text>
    </View>
  );
}
