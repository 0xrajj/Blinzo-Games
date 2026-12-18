import { useEffect } from 'react';
import { AppState, AppStateStatus } from 'react-native';

/**
 * Automatically invokes `onBackground` when the app leaves the active foreground state.
 * Ensures real-time game loops pause cleanly on Android app switching or incoming calls.
 */
export function useAppStatePause(onBackground: () => void, enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState !== 'active') {
        onBackground();
      }
    });
    return () => {
      subscription.remove();
    };
  }, [enabled, onBackground]);
}
