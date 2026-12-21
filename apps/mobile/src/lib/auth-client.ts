import { expoClient } from '@better-auth/expo/client';
import { createAuthClient } from 'better-auth/react';
import { emailOTPClient, phoneNumberClient } from 'better-auth/client/plugins';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { Lang } from './i18n';

/** The auth routes live under this path on the API (not `/auth`). */
export const AUTH_BASE_PATH = '/api/auth';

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
      expoClient({ scheme: 'vr', storagePrefix: 'vr', cookiePrefix: 'vr', storage: SecureStore }),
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
