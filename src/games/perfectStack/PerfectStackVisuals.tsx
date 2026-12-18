import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import {
  BiomeTheme,
  BlockPalette,
  FallingSlice,
  FloatingPopup,
  ShockwaveEffect,
} from './types';

export const BLOCK_HEIGHT = 28;

const STARS = [
  { left: '12%', top: '14%', size: 3, opacity: 0.85 },
  { left: '28%', top: '22%', size: 2, opacity: 0.6 },
  { left: '44%', top: '10%', size: 3.5, opacity: 0.9 },
  { left: '62%', top: '19%', size: 2, opacity: 0.7 },
  { left: '78%', top: '12%', size: 3, opacity: 0.85 },
  { left: '88%', top: '28%', size: 2.5, opacity: 0.65 },
  { left: '18%', top: '36%', size: 2, opacity: 0.55 },
  { left: '53%', top: '34%', size: 3, opacity: 0.75 },
  { left: '71%', top: '42%', size: 2, opacity: 0.5 },
];

export const SkyBackdrop: React.FC<{ biome: BiomeTheme; slowMoActive: boolean }> = React.memo(
  ({ biome, slowMoActive }) => {
    const drift = useSharedValue(0);

    useEffect(() => {
      drift.value = withRepeat(
        withSequence(
          withTiming(18, { duration: 4500, easing: Easing.inOut(Easing.sin) }),
          withTiming(0, { duration: 4500, easing: Easing.inOut(Easing.sin) })
        ),
        -1,
        false
      );
    }, [drift]);

    const cloudStyle = useAnimatedStyle(() => ({
      transform: [{ translateX: drift.value }],
    }));

    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <LinearGradient
          colors={biome.skyColors}
          start={{ x: 0.2, y: 0 }}
          end={{ x: 0.8, y: 1 }}
          style={StyleSheet.absoluteFill}
        />

        {biome.showStars &&
          STARS.map((star, idx) => (
            <View
              key={idx}
              style={{
                position: 'absolute',
                left: star.left as `${number}%`,
                top: star.top as `${number}%`,
                width: star.size,
                height: star.size,
                borderRadius: star.size,
                backgroundColor: '#FFFFFF',
                opacity: star.opacity,
              }}
            />
          ))}

        {biome.showClouds && (
          <Animated.View style={[StyleSheet.absoluteFill, cloudStyle]}>
            <View style={[styles.cloud, { left: 24, top: 44, width: 74, height: 22 }]} />
            <View style={[styles.cloud, { right: 28, top: 96, width: 92, height: 26 }]} />
            <View style={[styles.cloud, { left: 58, top: 162, width: 58, height: 18 }]} />
          </Animated.View>
        )}

        {slowMoActive && (
          <View
            style={[
              StyleSheet.absoluteFill,
              {
                backgroundColor: 'rgba(14, 165, 233, 0.14)',
                borderWidth: 2,
                borderColor: 'rgba(56, 189, 248, 0.5)',
                borderRadius: 22,
              },
            ]}
          />
        )}
      </View>
    );
  }
);

export const Block3D: React.FC<{
  width: number;
  palette: BlockPalette;
  isActive?: boolean;
  isGolden?: boolean;
  feverActive?: boolean;
}> = React.memo(({ width, palette, isActive, isGolden, feverActive }) => {
  return (
    <View
      style={[
        styles.blockOuter,
        {
          width,
          backgroundColor: palette.edge,
          borderColor: isActive
            ? feverActive
              ? '#FDE047'
              : '#FFFFFF'
            : isGolden
              ? '#FDE047'
              : 'rgba(255,255,255,0.28)',
          borderWidth: isActive || isGolden ? 1.5 : 1,
        },
      ]}
    >
      <LinearGradient
        colors={[palette.top, palette.bottom]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={styles.blockFace}
      >
        <View style={styles.blockGloss} />
        {isGolden && width >= 26 ? (
          <View style={styles.goldBadge}>
            <Ionicons name="star" size={11} color="#92400E" />
          </View>
        ) : null}
      </LinearGradient>
    </View>
  );
});

export const AnimatedFallingSlice: React.FC<{ slice: FallingSlice }> = ({ slice }) => {
  const dropY = useSharedValue(0);
  const driftX = useSharedValue(0);
  const rotate = useSharedValue(0);
  const opacity = useSharedValue(1);

  useEffect(() => {
    dropY.value = withTiming(190, { duration: 520, easing: Easing.in(Easing.quad) });
    driftX.value = withTiming(slice.dir * 34, { duration: 520, easing: Easing.out(Easing.quad) });
    rotate.value = withTiming(slice.dir * 48, { duration: 520 });
    opacity.value = withTiming(0, { duration: 520 });
  }, [dropY, driftX, rotate, opacity, slice.dir]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [
      { translateX: driftX.value },
      { translateY: dropY.value },
      { rotateZ: `${rotate.value}deg` },
    ],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          left: slice.x,
          bottom: slice.bottom,
        },
        animStyle,
      ]}
    >
      <Block3D width={slice.width} palette={slice.palette} />
    </Animated.View>
  );
};

export const AnimatedShockwave: React.FC<{ wave: ShockwaveEffect }> = ({ wave }) => {
  const scaleX = useSharedValue(1);
  const scaleY = useSharedValue(1);
  const opacity = useSharedValue(0.95);

  useEffect(() => {
    scaleX.value = withTiming(1.38, { duration: 360, easing: Easing.out(Easing.quad) });
    scaleY.value = withTiming(1.85, { duration: 360, easing: Easing.out(Easing.quad) });
    opacity.value = withTiming(0, { duration: 360 });
  }, [scaleX, scaleY, opacity]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scaleX: scaleX.value }, { scaleY: scaleY.value }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.shockwave,
        {
          left: wave.x,
          bottom: wave.bottom,
          width: wave.width,
          borderColor: wave.color,
        },
        animStyle,
      ]}
    />
  );
};

export const AnimatedPopup: React.FC<{ popup: FloatingPopup }> = ({ popup }) => {
  const translateY = useSharedValue(0);
  const scale = useSharedValue(0.75);
  const opacity = useSharedValue(1);

  useEffect(() => {
    translateY.value = withTiming(-46, { duration: 760, easing: Easing.out(Easing.cubic) });
    scale.value = withSequence(
      withTiming(1.12, { duration: 150 }),
      withTiming(1, { duration: 140 })
    );
    opacity.value = withTiming(0, { duration: 760, easing: Easing.in(Easing.quad) });
  }, [translateY, scale, opacity]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }, { scale: scale.value }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.popupWrap,
        {
          left: popup.x,
          bottom: popup.bottom,
        },
        animStyle,
      ]}
    >
      <Text style={[styles.popupText, { color: popup.color }]}>{popup.text}</Text>
      {popup.subtext ? <Text style={styles.popupSubtext}>{popup.subtext}</Text> : null}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  cloud: {
    position: 'absolute',
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
  },
  blockOuter: {
    height: BLOCK_HEIGHT - 2,
    borderRadius: 7,
    paddingBottom: 4,
    overflow: 'hidden',
  },
  blockFace: {
    flex: 1,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  blockGloss: {
    position: 'absolute',
    top: 2,
    left: 6,
    right: 6,
    height: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.42)',
  },
  goldBadge: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shockwave: {
    position: 'absolute',
    height: BLOCK_HEIGHT - 2,
    borderRadius: 8,
    borderWidth: 2.5,
  },
  popupWrap: {
    position: 'absolute',
    width: 140,
    marginLeft: -70,
    alignItems: 'center',
  },
  popupText: {
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.4,
    textShadowColor: 'rgba(0,0,0,0.32)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  popupSubtext: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FDE047',
    textShadowColor: 'rgba(0,0,0,0.4)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
});
