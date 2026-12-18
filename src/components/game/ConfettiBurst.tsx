import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { Colors } from '@/theme';

const CONFETTI_COLORS = [
  Colors.yellow,
  Colors.mint,
  Colors.cyanLight,
  Colors.coral,
  Colors.pinkLight,
  Colors.orange,
];

interface ParticleProps {
  index: number;
  active: boolean;
}

const Particle: React.FC<ParticleProps> = ({ index, active }) => {
  const progress = useSharedValue(0);
  const angle = (index / 18) * Math.PI * 2;
  const distance = 75 + (index % 4) * 28;
  const color = CONFETTI_COLORS[index % CONFETTI_COLORS.length];
  const size = 8 + (index % 3) * 3;

  useEffect(() => {
    if (active) {
      progress.value = 0;
      progress.value = withDelay(
        (index % 5) * 30,
        withTiming(1, { duration: 850, easing: Easing.out(Easing.cubic) })
      );
    }
  }, [active, index, progress]);

  const style = useAnimatedStyle(() => {
    const tx = Math.cos(angle) * distance * progress.value;
    const ty = Math.sin(angle) * distance * progress.value - 30 * (1 - progress.value);
    const opacity = progress.value > 0.7 ? (1 - progress.value) / 0.3 : 1;
    const rotate = progress.value * 360;
    return {
      opacity: active ? opacity : 0,
      transform: [{ translateX: tx }, { translateY: ty }, { rotate: `${rotate}deg` }],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.particle,
        {
          width: size,
          height: size,
          borderRadius: index % 2 === 0 ? size / 2 : 3,
          backgroundColor: color,
        },
        style,
      ]}
    />
  );
};

export const ConfettiBurst: React.FC<{ active: boolean }> = ({ active }) => {
  if (!active) return null;
  return (
    <View pointerEvents="none" style={styles.container}>
      {Array.from({ length: 18 }).map((_, idx) => (
        <Particle key={idx} index={idx} active={active} />
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
  },
  particle: {
    position: 'absolute',
  },
});
