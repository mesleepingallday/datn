import { Platform, TurboModuleRegistry } from 'react-native';
import type { AppAuthClient } from './auth-client';

const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
const IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
const IOS_URL_SCHEME = process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME;

type GoogleModule = typeof import('@react-native-google-signin/google-signin');

let loaded: GoogleModule | null | undefined;
let configured = false;
let warned = false;

/** The native module, or null in a build that does not include it (loading it throws there). */
function load(): GoogleModule | null {
  if (loaded !== undefined) return loaded;
  // Look for the native module first: importing the package without it throws at load.
  if (TurboModuleRegistry.get('RNGoogleSignin') == null) {
    loaded = null;
    return loaded;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    loaded = require('@react-native-google-signin/google-signin') as GoogleModule;
  } catch {
    loaded = null;
  }
  return loaded;
}

/** Whether the Google button can work in this build: configured, and the native module is there. */
export function googleAvailable(): boolean {
  if (!WEB_CLIENT_ID) {
    if (__DEV__ && !warned) {
      warned = true;
      console.warn('[auth] EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID is not set: the Google button is hidden.');
    }
    return false;
  }
  if (Platform.OS === 'ios' && !IOS_URL_SCHEME) return false;
  return load() !== null;
}

export type GoogleResult = { ok: true } | { ok: false; cancelled: true } | { ok: false; cancelled: false; error: unknown };

/** One tap: Google's account picker gives an ID token, which the server verifies and turns into a session. */
export async function googleSignIn(client: AppAuthClient): Promise<GoogleResult> {
  const g = load();
  if (!g || !WEB_CLIENT_ID) return { ok: false, cancelled: false, error: { status: 0 } };
  try {
    if (!configured) {
      g.GoogleSignin.configure({ webClientId: WEB_CLIENT_ID, iosClientId: IOS_CLIENT_ID });
      configured = true;
    }
    if (Platform.OS === 'android') await g.GoogleSignin.hasPlayServices();
    const response = await g.GoogleSignin.signIn();
    if (response.type !== 'success') return { ok: false, cancelled: true };
    const token = response.data.idToken;
    if (!token) return { ok: false, cancelled: false, error: { status: 400 } };
    const { error } = await client.signIn.social({ provider: 'google', idToken: { token } });
    if (error) return { ok: false, cancelled: false, error };
    return { ok: true };
  } catch (error) {
    if (g.isErrorWithCode(error) && error.code === g.statusCodes.SIGN_IN_CANCELLED) return { ok: false, cancelled: true };
    return { ok: false, cancelled: false, error };
  }
}
