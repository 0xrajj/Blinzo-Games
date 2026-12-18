import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Colors, Radii } from '@/theme';

interface AnimatedProgressBarProps {
  progress: number; // 0 to 1
  colors?: readonly [string, string];
  height?: number;
}

export const AnimatedProgressBar: React.FC<AnimatedProgressBarProps> = ({
  progress,
  colors = [Colors.mint, Colors.cyan],
  height = 10,
}) => {
  const clamped = Math.max(0, Math.min(1, progress));
  const widthPct = useSharedValue(clamped * 100);

  useEffect(() => {
    widthPct.value = withTiming(clamped * 100, { duration: 450 });
  }, [clamped, widthPct]);

  const fillStyle = useAnimatedStyle(() => ({
    width: `${widthPct.value}%`,
  }));

  return (
    <View style={[styles.track, { height }]}>
      <Animated.View style={[styles.fillWrap, fillStyle]}>
        <LinearGradient
          colors={colors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.fill}
        />
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  track: {
    width: '100%',
    backgroundColor: '#E2E8F0',
    borderRadius: Radii.pill,
    overflow: 'hidden',
  },
  fillWrap: {
    height: '100%',
    borderRadius: Radii.pill,
    overflow: 'hidden',
  },
  fill: {
    flex: 1,
    borderRadius: Radii.pill,
  },
});
