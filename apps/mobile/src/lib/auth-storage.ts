/** Where the session of one server is stored. Pure: the storage is passed in. */

type SyncStore = { setItem(key: string, value: string): void };

/** A short, stable hash of the server address (djb2, 32 bits, hex). Not a secret; it only separates keys. */
function shortHash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Case and trailing slashes do not make a different server. */
function normalized(apiUrl: string): string {
  return apiUrl.trim().replace(/\/+$/, '').toLowerCase();
}

/**
 * The expoClient `storagePrefix` for a server: every server has its own cookie and cached-session
 * keys, so a client for a new address never reads (or sends) another server's session.
 * SecureStore keys allow only letters, digits, `.`, `-` and `_`.
 */
export function storagePrefixFor(apiUrl: string): string {
  return `vr_${shortHash(normalized(apiUrl))}`;
}

/** Empties a server's stored cookie and cached session (the values expoClient writes for a signed-out client). */
export function clearStoredSession(store: SyncStore, apiUrl: string): void {
  const prefix = storagePrefixFor(apiUrl);
  store.setItem(`${prefix}_cookie`, '{}');
  store.setItem(`${prefix}_session_data`, '{}');
}
