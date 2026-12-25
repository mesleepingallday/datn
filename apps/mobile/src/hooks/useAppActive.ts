import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/** False while the app is in the background, or on web while the page is hidden. */
export function useAppActive(): boolean {
  // iOS can start as 'unknown'; only the background counts as away.
  const [active, setActive] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s !== 'background'));
    return () => sub.remove();
  }, []);
  return active;
}
