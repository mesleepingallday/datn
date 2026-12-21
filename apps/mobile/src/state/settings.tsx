import AsyncStorage from '@react-native-async-storage/async-storage';
import type { i18n as I18n } from 'i18next';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { parseThemePref, type ThemePref } from '../design/scheme';
import { Platform } from 'react-native';
import { forgetServerSession } from '../lib/auth-client';
import { resolveApiUrl } from '../lib/config';
import { deviceLocale } from '../lib/device-locale';
import { createI18n, type Lang } from '../lib/i18n';
import { detectLang } from '../lib/locale';

const KEYS = {
  lang: 'vr.lang',
  apiUrl: 'vr.apiUrl',
  theme: 'vr.theme',
  onboarded: 'vr.onboarded',
  recents: 'vr.recents',
  notify: 'vr.notify',
} as const;
type Key = keyof typeof KEYS;
type Stored = Record<Key, string | null>;

/** A storage read that hangs must not leave the app blank: past this, start with the defaults. */
const READ_TIMEOUT_MS = 1500;

type Settings = {
  lang: Lang;
  setLang(l: Lang): void;
  apiUrl: string;
  apiUrlOverride: string | null;
  setApiUrlOverride(u: string | null): void;
  /** Light/dark choice; 'system' follows the OS. Read the rendered scheme from `useTheme()`. */
  themePref: ThemePref;
  setThemePref(p: ThemePref): void;
  /** Whether onboarding has been finished (stored as '1'). */
  onboarded: boolean;
  setOnboarded(done: boolean): void;
  /** Recent searches, the raw stored JSON (null when none). */
  recents: string | null;
  setRecents(json: string): void;
  /** Alerts for followed runs (system notifications on native, the in-app banner everywhere). On unless stored '0'. */
  notifyEnabled: boolean;
  setNotifyEnabled(on: boolean): void;
  ready: boolean;
};

const SettingsContext = createContext<Settings | null>(null);

const NOTHING_STORED: Stored = { lang: null, apiUrl: null, theme: null, onboarded: null, recents: null, notify: null };

/** Every stored setting in one read; a failed or hung read gives the defaults. */
async function readStored(): Promise<Stored> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), READ_TIMEOUT_MS);
  });
  try {
    const pairs = await Promise.race([AsyncStorage.multiGet(Object.values(KEYS)), timeout]);
    if (!pairs) return NOTHING_STORED;
    const byKey = new Map(pairs);
    return Object.fromEntries(
      (Object.keys(KEYS) as Key[]).map((k) => [k, byKey.get(KEYS[k]) ?? null]),
    ) as Stored;
  } catch {
    return NOTHING_STORED;
  } finally {
    clearTimeout(timer);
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
  const [themePref, setThemePrefState] = useState<ThemePref>('system');
  const [onboarded, setOnboardedState] = useState(false);
  const [recents, setRecentsState] = useState<string | null>(null);
  const [notifyEnabled, setNotifyState] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void readStored().then((stored) => {
      if (cancelled) return;
      const initial: Lang =
        stored.lang === 'en' || stored.lang === 'vi' ? stored.lang : detectLang(deviceLocale());
      setLangState(initial);
      setOverrideState(stored.apiUrl);
      setThemePrefState(parseThemePref(stored.theme));
      setOnboardedState(stored.onboarded === '1');
      setRecentsState(stored.recents);
      setNotifyState(stored.notify !== '0');
      setI18n(createI18n(initial));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const setLang = useCallback(
    (l: Lang) => {
      setLangState(l);
      safeSet(KEYS.lang, l);
      void i18n?.changeLanguage(l);
    },
    [i18n],
  );

  const currentApiUrl = resolveApiUrl(apiUrlOverride, process.env.EXPO_PUBLIC_API_URL);
  const setApiUrlOverride = useCallback((u: string | null) => {
    // A session belongs to one server: forget it before the new address is in use.
    const next = resolveApiUrl(u, process.env.EXPO_PUBLIC_API_URL);
    if (Platform.OS !== 'web' && next !== currentApiUrl) {
      try {
        forgetServerSession(currentApiUrl);
      } catch {
        // No secure storage in this build: nothing was stored.
      }
    }
    setOverrideState(u);
    safeSet(KEYS.apiUrl, u);
  }, [currentApiUrl]);

  const setThemePref = useCallback((p: ThemePref) => {
    setThemePrefState(p);
    safeSet(KEYS.theme, p === 'system' ? null : p);
  }, []);

  const setOnboarded = useCallback((done: boolean) => {
    setOnboardedState(done);
    safeSet(KEYS.onboarded, done ? '1' : null);
  }, []);

  const setRecents = useCallback((json: string) => {
    setRecentsState(json);
    safeSet(KEYS.recents, json);
  }, []);

  const setNotifyEnabled = useCallback((on: boolean) => {
    setNotifyState(on);
    safeSet(KEYS.notify, on ? null : '0');
  }, []);

  const apiUrl = resolveApiUrl(apiUrlOverride, process.env.EXPO_PUBLIC_API_URL);
  const value = useMemo<Settings>(
    () => ({
      lang,
      setLang,
      apiUrl,
      apiUrlOverride,
      setApiUrlOverride,
      themePref,
      setThemePref,
      onboarded,
      setOnboarded,
      recents,
      setRecents,
      notifyEnabled,
      setNotifyEnabled,
      ready: i18n !== null,
    }),
    [
      lang,
      setLang,
      apiUrl,
      apiUrlOverride,
      setApiUrlOverride,
      themePref,
      setThemePref,
      onboarded,
      setOnboarded,
      recents,
      setRecents,
      notifyEnabled,
      setNotifyEnabled,
      i18n,
    ],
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
