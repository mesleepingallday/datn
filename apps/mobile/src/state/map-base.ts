import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { parseBaseMap, type BaseMap } from '../lib/map/base-style';

const KEY = 'vr.mapBase';

// A module store, read when the map is first loaded: the choice is remembered for the next visit.
let current: BaseMap = parseBaseMap(null);
let chosen = false;
const listeners = new Set<() => void>();

function set(next: BaseMap) {
  if (next === current) return;
  current = next;
  for (const l of listeners) l();
}

AsyncStorage.getItem(KEY)
  .then((stored) => {
    if (!chosen) set(parseBaseMap(stored));
  })
  .catch(() => {});

function choose(next: BaseMap) {
  chosen = true;
  set(next);
  AsyncStorage.setItem(KEY, next).catch(() => {});
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const read = () => current;

/** The chosen base map and how to change it. */
export function useBaseMap(): [BaseMap, (b: BaseMap) => void] {
  return [useSyncExternalStore(subscribe, read, read), choose];
}
