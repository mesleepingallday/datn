import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { PersistQueryClientOptions } from '@tanstack/react-query-persist-client';
import Constants from 'expo-constants';
import { OFFLINE_MAX_AGE_MS, shouldPersistQuery } from '../lib/offline-cache';

const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: 'vr-query-cache', throttleTime: 2000 });

/**
 * Saves the timetable and live reads the user has seen, so they still show without signal.
 * A query that failed offline keeps its old data, so it is kept as long as it has data.
 * A new app version starts with an empty cache.
 */
export const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister,
  maxAge: OFFLINE_MAX_AGE_MS,
  buster: Constants.expoConfig?.version ?? '0',
  dehydrateOptions: {
    shouldDehydrateQuery: (q) => q.state.data !== undefined && shouldPersistQuery(q.queryKey),
  },
};
