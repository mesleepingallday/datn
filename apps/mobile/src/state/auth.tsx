import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import type { AuthHook } from '../lib/api';
import { createAppAuthClient, sessionCookie, type AppAuthClient } from '../lib/auth-client';
import { authErrorInfo } from '../lib/auth-errors';
import { endedByServer, needsName, type AuthStatus } from '../lib/auth-route';
import { useSettings } from './settings';

/** How long to wait for the first session answer when nothing is cached, before showing sign-in. */
const LOADING_CAP_MS = 5000;

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  image?: string | null;
  phoneNumber?: string | null;
  emailVerified?: boolean;
};

type AuthContextValue = {
  status: AuthStatus;
  user: AuthUser | null;
  client: AppAuthClient;
  /** Why the last session ended on the server, to show on the welcome screen. */
  notice: 'expired' | null;
  clearNotice(): void;
  /** True when the server answered that accounts are not set up (503 AUTH_NOT_CONFIGURED). */
  accountsDisabled: boolean;
  /** Logs out. `'expired'` is for a 401 from the server: it also leaves a notice on the welcome screen. */
  signOut(reason?: 'expired'): Promise<void>;
  /** Asks the server for the session again (after sign-in, or when the network returns). */
  refresh(): Promise<void>;
  /** Deletes the account on the server, then logs out. Returns the server's error, or null. */
  deleteAccount(): Promise<unknown>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Session state for the whole app, one Better Auth client per server address. The first read comes
 * from the session cached in SecureStore, so a signed-in person sees Home even offline; only a clear
 * 401 from the server signs them out. Changing the server address signs out locally (a session
 * belongs to one server).
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const { apiUrl, lang } = useSettings();
  const langRef = useRef(lang);
  langRef.current = lang;
  const client = useMemo(() => createAppAuthClient(apiUrl, () => langRef.current), [apiUrl]);

  // A new server address: end the old session (this clears the stored cookie even if the old server is unreachable).
  const deliberate = useRef(false);
  const hadUser = useRef(false);
  const previous = useRef({ apiUrl, client });
  useEffect(() => {
    if (previous.current.apiUrl === apiUrl) return;
    // Changing the server is the person's own doing: no "session ended" notice.
    deliberate.current = true;
    const old = previous.current.client;
    previous.current = { apiUrl, client };
    void Promise.resolve(old.signOut()).catch(() => {});
  }, [apiUrl, client]);

  const session = client.useSession();
  const data = session.data as { user: AuthUser } | null;
  const user = data?.user ?? null;

  const [notice, setNotice] = useState<'expired' | null>(null);
  const [capped, setCapped] = useState(false);

  // Nothing cached and no answer yet: do not hold the splash screen forever on a dead server.
  useEffect(() => {
    if (!session.isPending) {
      setCapped(false);
      return;
    }
    const timer = setTimeout(() => setCapped(true), LOADING_CAP_MS);
    return () => clearTimeout(timer);
  }, [session.isPending]);

  // The session disappeared without the person asking: the server ended it.
  useEffect(() => {
    if (user) {
      hadUser.current = true;
      deliberate.current = false;
    } else {
      if (endedByServer({ hadUser: hadUser.current, hasUser: false, deliberate: deliberate.current })) setNotice('expired');
      hadUser.current = false;
      deliberate.current = false;
    }
  }, [user]);

  const signOut = useCallback(
    async (reason?: 'expired') => {
      deliberate.current = reason !== 'expired';
      if (reason === 'expired') setNotice('expired');
      else setNotice(null);
      try {
        await client.signOut();
      } catch {
        // Offline: the stored cookie is cleared by the client before the request goes out.
      }
    },
    [client],
  );

  const deleteAccount = useCallback(async () => {
    deliberate.current = true;
    const { error } = await client.deleteUser();
    if (error) {
      deliberate.current = false;
      return error;
    }
    await signOut();
    return null;
  }, [client, signOut]);

  const refresh = useCallback(async () => {
    try {
      await session.refetch();
    } catch {
      // The session atom carries the error.
    }
  }, [session]);

  const clearNotice = useCallback(() => setNotice(null), []);

  const status: AuthStatus = user
    ? needsName(user)
      ? 'needs-name'
      : 'signed-in'
    : session.isPending && !capped
      ? 'loading'
      : 'signed-out';

  const accountsDisabled = session.error != null && authErrorInfo(session.error).notConfigured === true;

  const value = useMemo<AuthContextValue>(
    () => ({ status, user, client, notice, clearNotice, accountsDisabled, signOut, refresh, deleteAccount }),
    [status, user, client, notice, clearNotice, accountsDisabled, signOut, refresh, deleteAccount],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

/** The hook `createApi` and the chat use to send the session with `/chat` and to react to a 401. */
export function useAuthHook(): AuthHook {
  const { client, signOut } = useAuth();
  return useMemo(
    () => ({
      getCookie: () => sessionCookie(client),
      withCredentials: Platform.OS === 'web',
      onUnauthorized: () => void signOut('expired'),
    }),
    [client, signOut],
  );
}
