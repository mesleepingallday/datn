import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { PersistedClient, PersistQueryClientOptions } from '@tanstack/react-query-persist-client';
import Constants from 'expo-constants';
import { OFFLINE_MAX_AGE_MS, shouldPersistQuery, withoutOld } from '../lib/offline-cache';

/** Raise it when an answer that is saved changes its shape: copies saved before are then dropped. */
const SHAPE = 1;

const persister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: 'vr-query-cache',
  throttleTime: 2000,
  // `maxAge` below counts from the last save, which happens at every use of the app.
  deserialize: (text) => {
    const saved = JSON.parse(text) as PersistedClient;
    return { ...saved, clientState: { ...saved.clientState, queries: withoutOld(saved.clientState.queries, Date.now()) } };
  },
});

/**
 * Saves the timetable and live reads the user has seen, so they still show without signal.
 * A query that failed offline keeps its old data, so it is kept as long as it has data.
 * A new app version, or a new shape of the answers, starts with an empty cache.
 */
export const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister,
  maxAge: OFFLINE_MAX_AGE_MS,
  buster: `${Constants.expoConfig?.version ?? '0'}-${SHAPE}`,
  dehydrateOptions: {
    shouldDehydrateQuery: (q) => q.state.data !== undefined && shouldPersistQuery(q.queryKey),
  },
};
