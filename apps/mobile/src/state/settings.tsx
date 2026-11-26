import AsyncStorage from '@react-native-async-storage/async-storage';
import type { i18n as I18n } from 'i18next';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { resolveApiUrl } from '../lib/config';
import { createI18n, type Lang } from '../lib/i18n';

const LANG_KEY = 'vr.lang';
const API_URL_KEY = 'vr.apiUrl';

type Settings = {
  lang: Lang;
  setLang(l: Lang): void;
  apiUrl: string;
  apiUrlOverride: string | null;
  setApiUrlOverride(u: string | null): void;
  ready: boolean;
};

const SettingsContext = createContext<Settings | null>(null);

async function safeGet(key: string): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string | null): void {
  (value === null ? AsyncStorage.removeItem(key) : AsyncStorage.setItem(key, value)).catch(() => {});
}

/** Loads stored settings, then renders children (nothing before that, so the first paint is in the right language). */
export function SettingsProvider({ children }: { children: ReactNode }) {
  const [i18n, setI18n] = useState<I18n | null>(null);
  const [lang, setLangState] = useState<Lang>('vi');
  const [apiUrlOverride, setOverrideState] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([safeGet(LANG_KEY), safeGet(API_URL_KEY)]).then(([storedLang, storedUrl]) => {
      if (cancelled) return;
      const initial: Lang = storedLang === 'en' ? 'en' : 'vi';
      setLangState(initial);
      setOverrideState(storedUrl);
      setI18n(createI18n(initial));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const setLang = useCallback(
    (l: Lang) => {
      setLangState(l);
      safeSet(LANG_KEY, l);
      void i18n?.changeLanguage(l);
    },
    [i18n],
  );

  const setApiUrlOverride = useCallback((u: string | null) => {
    setOverrideState(u);
    safeSet(API_URL_KEY, u);
  }, []);

  const apiUrl = resolveApiUrl(apiUrlOverride, process.env.EXPO_PUBLIC_API_URL);
  const value = useMemo<Settings>(
    () => ({ lang, setLang, apiUrl, apiUrlOverride, setApiUrlOverride, ready: i18n !== null }),
    [lang, setLang, apiUrl, apiUrlOverride, setApiUrlOverride, i18n],
  );

  if (!i18n) return null;
  return (
    <SettingsContext.Provider value={value}>
      <I18nextProvider i18n={i18n}>{children}</I18nextProvider>
    </SettingsContext.Provider>
  );
}

export function useSettings(): Settings {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used inside SettingsProvider');
  return ctx;
}
