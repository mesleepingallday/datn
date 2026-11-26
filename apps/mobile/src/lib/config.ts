const DEFAULT_API_URL = 'http://localhost:3000';

function clean(s: string): string {
  return s.trim().replace(/\/+$/, '');
}

/** Whether `s` is an http(s) URL with a host. */
export function isValidApiUrl(s: string): boolean {
  try {
    const u = new URL(s.trim());
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname !== '';
  } catch {
    return false;
  }
}

/** First valid of the user override, the build-time env value, then localhost. */
export function resolveApiUrl(override: string | null | undefined, env: string | undefined): string {
  for (const candidate of [override, env]) {
    if (candidate && isValidApiUrl(candidate)) return clean(candidate);
  }
  return DEFAULT_API_URL;
}
