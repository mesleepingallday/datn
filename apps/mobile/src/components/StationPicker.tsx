import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { localName } from '../lib/i18n';
import { useStationIndex, useStations } from '../state/queries';
import { useSettings } from '../state/settings';
import { colors, space, TOUCH } from '../theme';
import { EmptyView, ErrorView, LoadingView } from './StateViews';

function useDebounced(value: string, ms: number): string {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

/** A From/To field: shows the chosen station; pressing it opens the picker. */
export function StationField({ label, value, onPress }: { label: string; value: string | null; onPress(): void }) {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const index = useStationIndex();
  const selected = value ? index.get(value) : undefined;
  const shown = selected ? localName(selected, lang) : (value ?? t('search.pickStation'));

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        style={styles.input}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${shown}`}
      >
        <Text style={value ? styles.value : styles.placeholder}>{shown}</Text>
      </Pressable>
    </View>
  );
}

/** The picker body: a search box over the matching stations. */
export function StationSearch({ onPick }: { onPick(code: string): void }) {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const [text, setText] = useState('');
  const q = useDebounced(text, 200);
  const stations = useStations(q.trim());

  return (
    <View style={styles.body}>
      <View style={styles.header}>
        <TextInput
          style={[styles.input, styles.search]}
          value={text}
          onChangeText={setText}
          placeholder={t('picker.search')}
          placeholderTextColor={colors.muted}
          autoFocus
          autoCorrect={false}
        />
      </View>
      {stations.isPending ? (
        <LoadingView />
      ) : stations.isError ? (
        <ErrorView error={stations.error} onRetry={() => void stations.refetch()} />
      ) : stations.data.length === 0 ? (
        <EmptyView message={t('picker.empty')} />
      ) : (
        <FlatList
          data={stations.data}
          keyExtractor={(s) => s.code}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => (
            <Pressable style={styles.row} onPress={() => onPick(item.code)} accessibilityRole="button">
              <Text style={styles.rowName}>{localName(item, lang)}</Text>
              <Text style={styles.rowMeta}>
                {item.code} · {item.province}
              </Text>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.xs },
  label: { fontSize: 14, color: colors.muted, fontWeight: '600' },
  input: {
    minHeight: TOUCH,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.card,
    paddingHorizontal: space.md,
    justifyContent: 'center',
    fontSize: 16,
    color: colors.text,
  },
  value: { fontSize: 16, color: colors.text },
  placeholder: { fontSize: 16, color: colors.muted },
  body: { flex: 1, backgroundColor: colors.bg, paddingTop: space.md },
  header: { flexDirection: 'row', gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.md },
  search: { flex: 1 },
  row: {
    minHeight: TOUCH,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    justifyContent: 'center',
  },
  rowName: { fontSize: 16, color: colors.text },
  rowMeta: { fontSize: 13, color: colors.muted },
});
