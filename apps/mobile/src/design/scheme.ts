/** A rendered colour scheme. */
export type Scheme = 'light' | 'dark';

/** What the user picked in Settings ("Giao diện"); stored as `vr.theme`. */
export type ThemePref = 'system' | Scheme;

export const THEME_PREFS: readonly ThemePref[] = ['system', 'light', 'dark'];

/** The scheme to render: an explicit pick wins; 'system' follows the OS, light when the OS reports none. */
export function resolveScheme(pref: ThemePref, system: Scheme | null | undefined): Scheme {
  if (pref === 'light' || pref === 'dark') return pref;
  return system === 'dark' ? 'dark' : 'light';
}

/** A stored `vr.theme` value; anything unknown (or nothing) means 'system'. */
export function parseThemePref(raw: string | null | undefined): ThemePref {
  return raw === 'light' || raw === 'dark' ? raw : 'system';
}
