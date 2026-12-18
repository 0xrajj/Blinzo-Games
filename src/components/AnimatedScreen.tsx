import React, { useCallback } from 'react';
import { StyleSheet } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

export const AnimatedScreen: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const opacity = useSharedValue(1);

  useFocusEffect(
    useCallback(() => {
      opacity.value = 0.94;
      opacity.value = withTiming(1, { duration: 85, easing: Easing.out(Easing.cubic) });

      return () => {
        opacity.value = withTiming(0.95, { duration: 60 });
      };
    }, [opacity])
  );

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return <Animated.View style={[styles.root, animStyle]}>{children}</Animated.View>;
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
