import { ComponentRef, useCallback, useEffect, useRef } from 'react';
import { ScrollView } from 'react-native';
import { useFocusEffect, useNavigation } from 'expo-router';

/**
 * Smoothly scrolls a tab screen's ScrollView back to the top whenever
 * the tab is focused or re-tapped while already active.
 */
export function useSmoothScrollToTop(options?: { scrollOnFocus?: boolean }) {
  const scrollOnFocus = options?.scrollOnFocus ?? true;
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const navigation = useNavigation();

  const scrollToTop = useCallback(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }, []);

  // Handles switching into this tab from another tab
  useFocusEffect(
    useCallback(() => {
      if (scrollOnFocus) {
        scrollToTop();
      }
    }, [scrollOnFocus, scrollToTop])
  );

  // Handles re-tapping the currently active tab
  useEffect(() => {
    const unsubscribe = (
      navigation as unknown as {
        addListener?: (event: string, cb: () => void) => () => void;
      }
    )?.addListener?.('tabPress', scrollToTop);

    return () => {
      unsubscribe?.();
    };
  }, [navigation, scrollToTop]);

  return scrollRef;
}
