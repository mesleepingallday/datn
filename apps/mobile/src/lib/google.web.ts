import type { AppAuthClient } from './auth-client';
import type { GoogleResult } from './google.native';

const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

/** The web flow redirects through Google and back; the server must have the Google client configured. */
export function googleAvailable(): boolean {
  return !!WEB_CLIENT_ID;
}

export type { GoogleResult };

export async function googleSignIn(client: AppAuthClient): Promise<GoogleResult> {
  try {
    const { error } = await client.signIn.social({ provider: 'google', callbackURL: window.location.origin });
    if (error) return { ok: false, cancelled: false, error };
    return { ok: true };
  } catch (error) {
    return { ok: false, cancelled: false, error };
  }
}
