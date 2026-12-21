/**
 * Stand-in for `expo-network`, which @better-auth/expo imports optionally to watch connectivity.
 * The package is not installed (it is a native module and would need a new dev build), and Metro's
 * dev error overlay shows the failed optional import as a crash. Better Auth only uses this to pause
 * session refetches while offline; reporting "online" matches its own fallback when the import fails.
 * metro.config.cjs maps `expo-network` here.
 */
type NetworkState = { isConnected: boolean; isInternetReachable: boolean };

export function addNetworkStateListener(listener: (state: NetworkState) => void): { remove: () => void } {
  listener({ isConnected: true, isInternetReachable: true });
  return { remove: () => {} };
}
