/** The query keys of live data, all under the API's address. Pure. */

/** What follows the address. */
const LIVE_ROOTS: readonly unknown[] = ['live', 'live-at', 'train-live', 'train-runs', 'incidents', 'incident'];

/** Whether the answer under `key` may be out of date once the server announces something or its clock is set. */
export function isLiveKey(apiUrl: string, key: readonly unknown[]): boolean {
  return key[0] === apiUrl && LIVE_ROOTS.includes(key[1]);
}

/**
 * The trains at the moment `at`: a key of its own, so that no other screen and no notice ever takes
 * them for the trains of now. `epoch`: a demo clock that was set anew has other trains at the same moment.
 */
export function liveAtKey(apiUrl: string, epoch: string | null, at: Date | null): readonly unknown[] {
  return [apiUrl, 'live-at', epoch, at?.toISOString() ?? null];
}
