import { useCallback, useEffect, useRef } from 'react';

/**
 * Tracks all scheduled timeouts and automatically clears every pending timer
 * on unmount so no stale setState/audio/navigation callbacks fire after exit.
 */
export function useTimeoutRegistry() {
  const timersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  const clearAllTimeouts = useCallback(() => {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current.clear();
  }, []);

  const scheduleTimeout = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timersRef.current.delete(id);
      fn();
    }, ms);
    timersRef.current.add(id);
    return id;
  }, []);

  const cancelTimeout = useCallback((id: ReturnType<typeof setTimeout> | null | undefined) => {
    if (id !== null && id !== undefined) {
      clearTimeout(id);
      timersRef.current.delete(id);
    }
  }, []);

  useEffect(() => clearAllTimeouts, [clearAllTimeouts]);

  return { scheduleTimeout, cancelTimeout, clearAllTimeouts };
}
