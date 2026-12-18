import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Colors, Gradients } from '@/theme';

interface FloatingOrbProps {
  size: number;
  color: string;
  top: number;
  left?: number;
  right?: number;
  duration: number;
}

const FloatingOrb: React.FC<FloatingOrbProps> = React.memo(({
  size,
  color,
  top,
  left,
  right,
  duration,
}) => {
  const translateY = useSharedValue(0);

  useEffect(() => {
    translateY.value = withRepeat(
      withSequence(
        withTiming(-12, { duration, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );
    return () => {
      cancelAnimation(translateY);
    };
  }, [duration, translateY]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.orb,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
          top,
          left,
          right,
        },
        animatedStyle,
      ]}
    />
  );
});

export const UniverseBackground: React.FC<{ children: React.ReactNode }> = React.memo(({ children }) => {
  return (
    <View style={styles.root}>
      <LinearGradient
        colors={Gradients.universeBg}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <FloatingOrb size={210} color="rgba(14, 165, 233, 0.14)" top={-40} right={-60} duration={4200} />
      <FloatingOrb size={160} color="rgba(16, 185, 129, 0.12)" top={240} left={-50} duration={5000} />
      <FloatingOrb size={180} color="rgba(255, 199, 0, 0.16)" top={520} right={-40} duration={4600} />
      {children}
    </View>
  );
});

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  orb: {
    position: 'absolute',
  },
});
