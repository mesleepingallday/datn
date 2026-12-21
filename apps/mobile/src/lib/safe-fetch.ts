/**
 * Pure: no react-native. Better Auth's client lets a thrown fetch failure (server down, no route)
 * escape as a rejected promise, which no screen catches. This wraps fetch so the failure becomes a
 * normal error response the client returns as `{ error }`, which authErrorInfo reads as "network".
 */

export const NETWORK_ERROR_CODE = 'NETWORK_ERROR';

export function networkSafeFetch(base: typeof fetch): typeof fetch {
  return (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    try {
      return await base(input, init);
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') throw e;
      return new Response(JSON.stringify({ code: NETWORK_ERROR_CODE, message: 'Network request failed' }), {
        status: 503,
        statusText: 'Network error',
        headers: { 'content-type': 'application/json' },
      });
    }
  }) as typeof fetch;
}
