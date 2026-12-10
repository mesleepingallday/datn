/**
 * The app language for a device locale: Vietnamese for any `vi` locale ('vi', 'vi-VN', 'vi_VN'),
 * English for everything else, including no locale at all.
 */
export function detectLang(locale?: string | null): 'vi' | 'en' {
  const primary = (locale ?? '').trim().toLowerCase().split(/[-_.@]/)[0];
  return primary === 'vi' ? 'vi' : 'en';
}
