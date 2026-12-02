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

export type ConnectionTestPlan = { valid: false } | { valid: true; override: string | null; url: string };

/**
 * What "test connection" does with the text in the API URL field: an invalid
 * draft is neither saved nor tested; otherwise `override` is what to save
 * (null = clear it) and `url` is exactly what to health-check.
 */
export function planConnectionTest(draft: string, env: string | undefined): ConnectionTestPlan {
  const value = draft.trim();
  if (value === '') return { valid: true, override: null, url: resolveApiUrl(null, env) };
  if (!isValidApiUrl(value)) return { valid: false };
  return { valid: true, override: value, url: resolveApiUrl(value, env) };
}
