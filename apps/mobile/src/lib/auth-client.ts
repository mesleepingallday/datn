import { expoClient } from '@better-auth/expo/client';
import { createAuthClient } from 'better-auth/react';
import { emailOTPClient, phoneNumberClient } from 'better-auth/client/plugins';
import { Platform } from 'react-native';
import type { Lang } from './i18n';

/** The auth routes live under this path on the API (not `/auth`). */
export const AUTH_BASE_PATH = '/api/auth';

type Storage = Parameters<typeof expoClient>[0]['storage'];

/** Used only when this build has no SecureStore native module (an older dev client): the app still boots, the session just does not survive a restart. */
function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    getItemAsync: async (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    setItemAsync: async (k: string, v: string) => void m.set(k, v),
  } as Storage;
}

/** The Keychain / Keystore, loaded when first needed so a build without the module does not fail at start-up. */
function secureStorage(): Storage {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const store = require('expo-secure-store') as Storage;
    // Probe: this throws when the native module is missing.
    store.getItem('vr_probe');
    return store;
  } catch {
    if (__DEV__) console.warn('[auth] expo-secure-store is not in this build; the session is kept in memory only. Rebuild the dev client.');
    return memoryStorage();
  }
}

/** Adds `x-lang` (emails and SMS use it) to every request, reading the language when the request is made. */
export function withLang(base: typeof fetch, getLang: () => Lang): typeof fetch {
  return ((input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const headers = new Headers(init?.headers);
    headers.set('x-lang', getLang());
    return base(input, { ...init, headers });
  }) as typeof fetch;
}

function makeNative(apiUrl: string, getLang: () => Lang) {
  return createAuthClient({
    baseURL: apiUrl,
    basePath: AUTH_BASE_PATH,
    plugins: [
      // The session cookie lives in the Keychain / Keystore (SecureStore), never in AsyncStorage.
      expoClient({ scheme: 'vr', storagePrefix: 'vr', cookiePrefix: 'vr', storage: secureStorage() }),
      emailOTPClient(),
      phoneNumberClient(),
    ],
    fetchOptions: { customFetchImpl: withLang(fetch, getLang) },
  });
}

export type AppAuthClient = ReturnType<typeof makeNative>;

/**
 * One Better Auth client per server address. Native keeps the session cookie in SecureStore
 * (expoClient); the web uses the browser's own httpOnly cookie, so requests carry credentials.
 */
export function createAppAuthClient(apiUrl: string, getLang: () => Lang): AppAuthClient {
  const base = apiUrl.replace(/\/+$/, '');
  if (Platform.OS !== 'web') return makeNative(base, getLang);
  return createAuthClient({
    baseURL: base,
    basePath: AUTH_BASE_PATH,
    plugins: [emailOTPClient(), phoneNumberClient()],
    fetchOptions: { credentials: 'include', customFetchImpl: withLang(fetch, getLang) },
  }) as unknown as AppAuthClient;
}

/** The stored session cookie for requests of our own (native only; the web sends its cookie by itself). */
export async function sessionCookie(client: AppAuthClient): Promise<string | null> {
  const get = (client as { getCookie?: () => Promise<string> }).getCookie;
  if (typeof get !== 'function') return null;
  const cookie = await get();
  return cookie ? cookie : null;
}
