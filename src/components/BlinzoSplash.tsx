import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Colors, Gradients, Radii, Shadows, Spacing, Typography } from '@/theme';
import { BlinzoMascot } from './BlinzoMascot';

interface BlinzoSplashProps {
  visible: boolean;
}

const LETTERS_PLAY = ['B', 'l', 'i', 'n'];
const LETTERS_VERSE = ['z', 'o'];

const BouncingLetter: React.FC<{ char: string; index: number; isAccent?: boolean }> = ({
  char,
  index,
  isAccent = false,
}) => {
  const translateY = useSharedValue(28);
  const opacity = useSharedValue(0);

  useEffect(() => {
    const delay = 140 + index * 55;
    opacity.value = withDelay(delay, withTiming(1, { duration: 240 }));
    translateY.value = withDelay(
      delay,
      withSequence(
        withSpring(-8, { damping: 10, stiffness: 280 }),
        withSpring(0, { damping: 12, stiffness: 240 })
      )
    );
  }, [index, opacity, translateY]);

  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  return (
    <Animated.Text
      style={[
        styles.brandLetter,
        { color: isAccent ? Colors.orange : Colors.textPrimary },
        style,
      ]}
    >
      {char}
    </Animated.Text>
  );
};

export const BlinzoSplash: React.FC<BlinzoSplashProps> = ({ visible }) => {
  const containerOpacity = useSharedValue(1);
  const blobScale = useSharedValue(1);
  const blobShift = useSharedValue(0);
  const progress = useSharedValue(0);
  const mascotScale = useSharedValue(0.4);

  useEffect(() => {
    mascotScale.value = withSpring(1, { damping: 11, stiffness: 220 });
    progress.value = withTiming(1, { duration: 1900, easing: Easing.inOut(Easing.cubic) });

    blobScale.value = withRepeat(
      withSequence(
        withTiming(1.16, { duration: 1800, easing: Easing.inOut(Easing.sin) }),
        withTiming(0.95, { duration: 1800, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );
    blobShift.value = withRepeat(
      withSequence(
        withTiming(18, { duration: 2100, easing: Easing.inOut(Easing.sin) }),
        withTiming(-18, { duration: 2100, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );
  }, [blobScale, blobShift, mascotScale, progress]);

  useEffect(() => {
    if (!visible) {
      containerOpacity.value = withTiming(0, { duration: 180, easing: Easing.out(Easing.cubic) });
    }
  }, [containerOpacity, visible]);

  const rootStyle = useAnimatedStyle(() => ({
    opacity: containerOpacity.value,
  }));

  const blobAStyle = useAnimatedStyle(() => ({
    transform: [{ scale: blobScale.value }, { translateX: blobShift.value }],
  }));

  const blobBStyle = useAnimatedStyle(() => ({
    transform: [{ scale: blobScale.value }, { translateX: -blobShift.value }],
  }));

  const mascotStyle = useAnimatedStyle(() => ({
    transform: [{ scale: mascotScale.value }],
  }));

  const barFillStyle = useAnimatedStyle(() => ({
    width: `${progress.value * 100}%`,
  }));

  return (
    <Animated.View
      pointerEvents={visible ? 'auto' : 'none'}
      style={[styles.overlay, rootStyle]}
    >
      <LinearGradient
        colors={Gradients.universeBg}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Fluid Organic Blobs */}
      <Animated.View style={[styles.fluidBlobA, blobAStyle]} />
      <Animated.View style={[styles.fluidBlobB, blobBStyle]} />

      <View style={styles.center}>
        <Animated.View style={[styles.mascotRing, Shadows.floating, mascotStyle]}>
          <BlinzoMascot size={118} />
        </Animated.View>

        <View style={styles.wordmarkRow}>
          {LETTERS_PLAY.map((ch, idx) => (
            <BouncingLetter key={`p-${idx}`} char={ch} index={idx} />
          ))}
          {LETTERS_VERSE.map((ch, idx) => (
            <BouncingLetter
              key={`v-${idx}`}
              char={ch}
              index={idx + LETTERS_PLAY.length}
              isAccent
            />
          ))}
        </View>

        <Text style={styles.tagline}>YOUR POCKET ARCADE UNIVERSE</Text>

        <View style={styles.loaderTrack}>
          <Animated.View style={[styles.loaderFillWrap, barFillStyle]}>
            <LinearGradient
              colors={['#0EA5E9', '#10B981', '#FFC800']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.loaderFill}
            />
          </Animated.View>
        </View>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fluidBlobA: {
    position: 'absolute',
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: 'rgba(14, 165, 233, 0.16)',
    top: 60,
    left: -70,
  },
  fluidBlobB: {
    position: 'absolute',
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: 'rgba(255, 199, 0, 0.18)',
    bottom: 80,
    right: -60,
  },
  center: {
    alignItems: 'center',
    paddingHorizontal: Spacing.xl,
  },
  mascotRing: {
    width: 144,
    height: 144,
    borderRadius: 72,
    backgroundColor: '#FFFFFF',
    borderWidth: 3,
    borderColor: Colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xl,
  },
  wordmarkRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  brandLetter: {
    fontSize: 42,
    fontWeight: '900',
    letterSpacing: -0.8,
  },
  tagline: {
    ...Typography.badge,
    color: Colors.textSecondary,
    marginTop: Spacing.xs,
    letterSpacing: 1.4,
  },
  loaderTrack: {
    width: 210,
    height: 10,
    backgroundColor: '#E2E8F0',
    borderRadius: Radii.pill,
    overflow: 'hidden',
    marginTop: Spacing.xxl,
  },
  loaderFillWrap: {
    height: '100%',
    borderRadius: Radii.pill,
    overflow: 'hidden',
  },
  loaderFill: {
    flex: 1,
  },
});
