export type Env = Record<string, string | undefined>;

const DEFAULT_WEB_ORIGINS = ['http://localhost:8081', 'http://127.0.0.1:8081'];

/** `WEB_ORIGINS` as a list (comma-separated); the Expo web dev server by default. */
export function parseWebOrigins(env: Env): string[] {
  const list = (env.WEB_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length > 0 ? list : DEFAULT_WEB_ORIGINS;
}

/**
 * True only for a developer's machine: NODE_ENV=development and a public URL that is unset or loopback.
 * The fixed dev secret, the console mailer and the Expo dev-client origins are allowed only here.
 */
export function isLocalDev(env: Env): boolean {
  if (env.NODE_ENV !== 'development') return false;
  if (!env.BETTER_AUTH_URL) return true;
  try {
    const host = new URL(env.BETTER_AUTH_URL).hostname;
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
  } catch {
    return false;
  }
}
