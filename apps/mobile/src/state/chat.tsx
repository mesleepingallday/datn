import { fetch as expoFetch } from 'expo/fetch';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ApiError, withAuth } from '../lib/api';
import { chatReducer, initialChatState, streamChat, toRequest, type ChatState } from '../lib/chat';
import { useAuth, useAuthHook } from './auth';
import { useSettings } from './settings';

type ChatContextValue = {
  state: ChatState;
  send(text: string): void;
  stop(): void;
  reset(): void;
  retry(): void;
  windowOpen: boolean;
  setWindowOpen(open: boolean): void;
};

const ChatContext = createContext<ChatContextValue | null>(null);

export function ChatProvider({ children }: { children: ReactNode }) {
  const { apiUrl, lang } = useSettings();
  const { status } = useAuth();
  const authHook = useAuthHook();
  const chatFetch = useMemo(() => withAuth(expoFetch as unknown as typeof fetch, authHook), [authHook]);
  const [state, dispatch] = useReducer(chatReducer, initialChatState);
  const [windowOpen, setWindowOpen] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const abortRef = useRef<AbortController | null>(null);
  const idRef = useRef(0);
  const pendingRef = useRef(false);

  const abort = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    pendingRef.current = false;
  }, []);

  useEffect(() => abort, [abort]);

  // Logging out (or being logged out) clears the in-memory chat: a shared phone keeps nothing.
  useEffect(() => {
    if (status === 'signed-out') {
      abort();
      dispatch({ type: 'reset' });
      setWindowOpen(false);
    }
  }, [status, abort]);

  const run = useCallback(
    (text: string, base: ChatState) => {
      const n = ++idRef.current;
      const action = { type: 'send' as const, text, userId: `u${n}`, assistantId: `a${n}` };
      const request = toRequest(chatReducer(base, action), lang);
      abort();
      pendingRef.current = true;
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      dispatch(action);
      void (async () => {
        try {
          for await (const ev of streamChat(apiUrl, request, {
            fetchImpl: chatFetch,
            signal: ctrl.signal,
          })) {
            if (ctrl.signal.aborted) return;
            dispatch(ev);
          }
        } catch (e) {
          if (ctrl.signal.aborted) return;
          dispatch({ type: 'error', code: e instanceof ApiError ? e.code : 'INTERNAL' });
        } finally {
          if (abortRef.current === ctrl) {
            abortRef.current = null;
            pendingRef.current = false;
          }
        }
      })();
    },
    [abort, apiUrl, lang, chatFetch],
  );

  const send = useCallback(
    (raw: string) => {
      const text = raw.trim();
      if (!text || pendingRef.current || stateRef.current.pending) return;
      run(text, stateRef.current);
    },
    [run],
  );

  const retry = useCallback(() => {
    const s = stateRef.current;
    const last = s.messages.at(-1);
    const userMsg = s.messages.at(-2);
    if (pendingRef.current || s.pending || last?.role !== 'assistant' || last.status !== 'error' || userMsg?.role !== 'user') return;
    const base = chatReducer(s, { type: 'retry' });
    dispatch({ type: 'retry' });
    run(userMsg.text, base);
  }, [run]);

  const stop = useCallback(() => {
    abort();
    dispatch({ type: 'stop' });
  }, [abort]);

  const reset = useCallback(() => {
    abort();
    dispatch({ type: 'reset' });
  }, [abort]);

  const value = useMemo(
    () => ({ state, send, stop, reset, retry, windowOpen, setWindowOpen }),
    [state, send, stop, reset, retry, windowOpen],
  );
  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export function useChat(): ChatContextValue {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error('useChat must be used inside ChatProvider');
  return ctx;
}
