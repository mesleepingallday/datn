/**
 * Pure: no react-native. Better Auth's client lets a thrown fetch failure (server down, no route)
 * escape as a rejected promise, which no screen catches. This wraps fetch so the failure becomes a
 * normal error response the client returns as `{ error }`, which authErrorInfo reads as "network".
 */

export const NETWORK_ERROR_CODE = 'NETWORK_ERROR';

/** Longer than the server's own slowest step (a 4 s breached-password check plus hashing). */
export const AUTH_TIMEOUT_MS = 15_000;

/** A server that never answers (wrong address, blocked port) counts as a network failure after `timeoutMs`. */
export function networkSafeFetch(base: typeof fetch, timeoutMs = AUTH_TIMEOUT_MS): typeof fetch {
  return (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const controller = new AbortController();
    const caller = init?.signal;
    const onCallerAbort = () => controller.abort();
    if (caller?.aborted) controller.abort();
    else caller?.addEventListener('abort', onCallerAbort);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    try {
      return await base(input, { ...init, signal: controller.signal });
    } catch (e) {
      if (!timedOut && e instanceof Error && e.name === 'AbortError') throw e;
      return new Response(JSON.stringify({ code: NETWORK_ERROR_CODE, message: 'Network request failed' }), {
        status: 503,
        statusText: 'Network error',
        headers: { 'content-type': 'application/json' },
      });
    } finally {
      clearTimeout(timer);
      caller?.removeEventListener('abort', onCallerAbort);
    }
  }) as typeof fetch;
}
