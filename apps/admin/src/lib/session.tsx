/**
 * Who is signed in. It is the query `SESSION`, so any part of the app can end it: a 401 from any query or mutation
 * brings the sign-in form back, and the address stays as it was.
 */
import { MutationCache, QueryCache, QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminMeDto } from '@vr/core';
import { api, ApiFailure, request } from './api';

/** What the server says. */
type Answer =
  /** `expired`: there was a session a moment ago. */
  | { kind: 'signedOut'; expired: boolean }
  /** Signed in, but not as an operator. */
  | { kind: 'notAdmin' }
  | { kind: 'signedIn'; me: AdminMeDto };

export type Session = Answer | { kind: 'loading' } | { kind: 'unavailable'; error: Error; retry: () => void };

const SESSION = ['session'];
const SIGNED_OUT: Answer = { kind: 'signedOut', expired: false };

/** The state that a refusal of any request puts the session in; null for other failures. */
function refusal(client: QueryClient, err: unknown): Answer | null {
  if (!(err instanceof ApiFailure)) return null;
  if (err.code === 'ADMIN_ONLY') return { kind: 'notAdmin' };
  if (err.status !== 401) return null;
  const before = client.getQueryData<Answer>(SESSION);
  return { kind: 'signedOut', expired: before?.kind === 'signedIn' || (before?.kind === 'signedOut' && before.expired) };
}

export function createQueryClient(): QueryClient {
  const onError = (err: unknown) => {
    const next = refusal(client, err);
    if (next) client.setQueryData<Answer>(SESSION, next);
  };
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      // The server is on this machine: it answers without a network, and trying again on its own gains nothing.
      queries: { networkMode: 'always', retry: false },
      mutations: { networkMode: 'always' },
    },
  });
  return client;
}

const sessionQuery = (client: QueryClient) => ({
  queryKey: SESSION,
  queryFn: async (): Promise<Answer> => {
    try {
      return { kind: 'signedIn', me: await api<AdminMeDto>('/me') };
    } catch (err) {
      const answer = refusal(client, err);
      if (answer) return answer;
      throw err;
    }
  },
});

export function useSession(): Session {
  const { data, error, refetch } = useQuery(sessionQuery(useQueryClient()));
  // A session that is known stays while the server is away; each page says so itself.
  if (data) return data;
  return error ? { kind: 'unavailable', error, retry: () => void refetch() } : { kind: 'loading' };
}

export function useSessionActions() {
  const client = useQueryClient();
  /** What one operator has read is not for the next. */
  const forget = () => client.removeQueries({ predicate: (query) => query.queryKey[0] !== SESSION[0] });
  /** Who was signed in a moment ago may still be on its way, and must not win. */
  const dropLateAnswer = () => client.cancelQueries({ queryKey: SESSION });
  return {
    /** Throws `ApiFailure`. */
    async signIn(email: string, password: string): Promise<void> {
      await request('/api/auth/sign-in/email', { method: 'POST', body: { email, password } });
      forget();
      await dropLateAnswer();
      const { kind } = await client.fetchQuery(sessionQuery(client));
      if (kind === 'signedOut') throw new ApiFailure(401, 'UNAUTHENTICATED'); // the browser kept no cookie
    },
    /** Throws `ApiFailure`. */
    async signOut(): Promise<void> {
      await request('/api/auth/sign-out', { method: 'POST' });
      await dropLateAnswer();
      client.setQueryData(SESSION, SIGNED_OUT);
      forget();
    },
  };
}
