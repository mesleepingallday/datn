import { I18nManager } from 'react-native';

/**
 * The device locale, best effort: Android's `localeIdentifier` (e.g. 'vi_VN'), then the browser
 * language on web, then the JS engine's Intl default. Null when none is available.
 */
export function deviceLocale(): string | null {
  try {
    const id = I18nManager.getConstants().localeIdentifier;
    if (id) return id;
  } catch {
    // Not available on this platform; try the next source.
  }
  if (typeof navigator !== 'undefined' && typeof navigator.language === 'string' && navigator.language !== '') {
    return navigator.language;
  }
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale || null;
  } catch {
    return null;
  }
}
