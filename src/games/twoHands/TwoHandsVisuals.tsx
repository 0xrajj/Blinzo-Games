import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Defs, G, LinearGradient as SvgGrad, Path, Stop } from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

export type ItemKind = 'star' | 'gem' | 'bomb' | 'shield' | 'heart';

export interface FallingItem {
  id: number;
  lane: 'left' | 'right';
  x: number;
  y: number;
  kind: ItemKind;
  speed: number;
  rot: number;
  rotSpeed: number;
}

export interface CatchPopup {
  id: number;
  lane: 'left' | 'right';
  x: number;
  y: number;
  text: string;
  color: string;
}

export interface CatchBurst {
  id: number;
  lane: 'left' | 'right';
  x: number;
  y: number;
  color: string;
}

export const LaneBackdrop: React.FC<{
  side: 'left' | 'right';
  fever: boolean;
}> = React.memo(({ side, fever }) => {
  const colors: readonly [string, string, string] =
    side === 'left'
      ? ['#1A1025', '#2D1635', '#1E1B4B']
      : ['#0B192C', '#0F2942', '#172554'];

  const accentGlow = side === 'left' ? 'rgba(244, 63, 94, 0.22)' : 'rgba(56, 189, 248, 0.22)';

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <LinearGradient
        colors={colors}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Subtle vertical guide tracks */}
      <View style={[styles.trackLine, { left: '33%' }]} />
      <View style={[styles.trackLine, { left: '66%' }]} />

      {/* Bottom catch-zone ambient glow */}
      <LinearGradient
        colors={['transparent', fever ? 'rgba(250, 204, 21, 0.24)' : accentGlow]}
        style={styles.bottomGlow}
      />
    </View>
  );
});

export const NeonPaddle: React.FC<{
  side: 'left' | 'right';
  x: number;
  y: number;
  width: number;
  shielded: boolean;
  fever: boolean;
}> = React.memo(({ side, x, y, width, shielded, fever }) => {
  const gradColors: readonly [string, string] =
    side === 'left' ? ['#FB7185', '#E11D48'] : ['#38BDF8', '#2563EB'];

  return (
    <View
      pointerEvents="none"
      style={[
        styles.paddleWrap,
        {
          left: x,
          top: y,
          width,
        },
      ]}
    >
      {shielded && <View style={styles.shieldAura} />}
      <LinearGradient
        colors={gradColors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[
          styles.paddleBody,
          fever && styles.paddleFever,
        ]}
      >
        <View style={styles.paddleGloss} />
      </LinearGradient>
    </View>
  );
});

export const renderSvgDefs = () => (
  <Defs>
    <SvgGrad id="starGrad" x1="0" y1="0" x2="0" y2="1">
      <Stop offset="0%" stopColor="#FEF08A" />
      <Stop offset="55%" stopColor="#FACC15" />
      <Stop offset="100%" stopColor="#D97706" />
    </SvgGrad>
    <SvgGrad id="gemGrad" x1="0" y1="0" x2="1" y2="1">
      <Stop offset="0%" stopColor="#A5F3FC" />
      <Stop offset="50%" stopColor="#06B6D4" />
      <Stop offset="100%" stopColor="#0369A1" />
    </SvgGrad>
    <SvgGrad id="bombGrad" x1="0" y1="0" x2="1" y2="1">
      <Stop offset="0%" stopColor="#475569" />
      <Stop offset="60%" stopColor="#1E293B" />
      <Stop offset="100%" stopColor="#090D16" />
    </SvgGrad>
    <SvgGrad id="shieldGrad" x1="0" y1="0" x2="0" y2="1">
      <Stop offset="0%" stopColor="#6EE7B7" />
      <Stop offset="100%" stopColor="#059669" />
    </SvgGrad>
    <SvgGrad id="heartGrad" x1="0" y1="0" x2="0" y2="1">
      <Stop offset="0%" stopColor="#FDA4AF" />
      <Stop offset="100%" stopColor="#E11D48" />
    </SvgGrad>
  </Defs>
);

export const renderFallingItemSvg = (item: FallingItem) => {
  if (item.kind === 'bomb') {
    return (
      <G key={item.id} transform={`translate(${item.x}, ${item.y})`}>
        <Circle cx={0} cy={0} r={16} fill="rgba(239, 68, 68, 0.22)" />
        <Circle cx={0} cy={0} r={13} fill="url(#bombGrad)" stroke="#EF4444" strokeWidth={2.2} />
        <Circle cx={-4} cy={-4} r={3} fill="rgba(255,255,255,0.28)" />
        <Circle cx={0} cy={1} r={4.5} fill="#EF4444" />
        {/* Fuse & Spark */}
        <Path d="M 4 -11 Q 9 -17 12 -14" stroke="#CBD5E1" strokeWidth={2} fill="none" />
        <Circle cx={12} cy={-14} r={3.5} fill="#FACC15" />
        <Circle cx={12} cy={-14} r={1.8} fill="#FFFFFF" />
      </G>
    );
  }

  if (item.kind === 'gem') {
    return (
      <G key={item.id} transform={`translate(${item.x}, ${item.y}) rotate(${item.rot})`}>
        <Circle cx={0} cy={0} r={16} fill="rgba(34, 211, 238, 0.2)" />
        <Path
          d="M 0 -15 L 13 -2 L 0 15 L -13 -2 Z"
          fill="url(#gemGrad)"
          stroke="#E0F2FE"
          strokeWidth={1.8}
        />
        <Path d="M 0 -15 L 5 -2 L 0 15 L -5 -2 Z" fill="rgba(255,255,255,0.24)" />
        <Path d="M -13 -2 L 13 -2" stroke="rgba(255,255,255,0.5)" strokeWidth={1.2} />
      </G>
    );
  }

  if (item.kind === 'shield') {
    return (
      <G key={item.id} transform={`translate(${item.x}, ${item.y})`}>
        <Circle cx={0} cy={0} r={16} fill="rgba(16, 185, 129, 0.28)" />
        <Path
          d="M 0 -13 L 11 -8 L 10 2 C 10 8 0 14 0 14 C 0 14 -10 8 -10 2 L -11 -8 Z"
          fill="url(#shieldGrad)"
          stroke="#D1FAE5"
          strokeWidth={1.8}
        />
        <Path d="M -4 0 L -1 3 L 5 -4" stroke="#FFFFFF" strokeWidth={2.2} fill="none" strokeLinecap="round" />
      </G>
    );
  }

  if (item.kind === 'heart') {
    return (
      <G key={item.id} transform={`translate(${item.x}, ${item.y})`}>
        <Circle cx={0} cy={0} r={16} fill="rgba(244, 63, 94, 0.26)" />
        <Path
          d="M 0 11 C -12 3 -14 -7 -7 -11 C -3 -13 0 -9 0 -6 C 0 -9 3 -13 7 -11 C 14 -7 12 3 0 11 Z"
          fill="url(#heartGrad)"
          stroke="#FFE4E6"
          strokeWidth={1.6}
        />
      </G>
    );
  }

  // Gold Star
  return (
    <G key={item.id} transform={`translate(${item.x}, ${item.y}) rotate(${item.rot})`}>
      <Circle cx={0} cy={0} r={16} fill="rgba(250, 204, 21, 0.2)" />
      <Path
        d="M 0 -14 L 4 -4.5 L 14 -3.5 L 6.5 3.5 L 8.5 13.5 L 0 8.5 L -8.5 13.5 L -6.5 3.5 L -14 -3.5 L -4 -4.5 Z"
        fill="url(#starGrad)"
        stroke="#FEF9C3"
        strokeWidth={1.5}
      />
      <Circle cx={0} cy={0} r={3.5} fill="rgba(255,255,255,0.45)" />
    </G>
  );
};

export const AnimatedCatchBurst: React.FC<{ burst: CatchBurst }> = ({ burst }) => {
  const scale = useSharedValue(0.4);
  const opacity = useSharedValue(0.95);

  useEffect(() => {
    scale.value = withTiming(2.1, { duration: 300, easing: Easing.out(Easing.quad) });
    opacity.value = withTiming(0, { duration: 300 });
  }, [scale, opacity]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.burstRing,
        {
          left: burst.x - 16,
          top: burst.y - 16,
          borderColor: burst.color,
        },
        animStyle,
      ]}
    />
  );
};

export const AnimatedCatchPopup: React.FC<{ popup: CatchPopup }> = ({ popup }) => {
  const translateY = useSharedValue(0);
  const scale = useSharedValue(0.75);
  const opacity = useSharedValue(1);

  useEffect(() => {
    translateY.value = withTiming(-38, { duration: 640, easing: Easing.out(Easing.cubic) });
    scale.value = withSequence(
      withTiming(1.15, { duration: 120 }),
      withTiming(1, { duration: 120 })
    );
    opacity.value = withTiming(0, { duration: 640, easing: Easing.in(Easing.quad) });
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
          left: popup.x - 45,
          top: popup.y - 18,
        },
        animStyle,
      ]}
    >
      <Text style={[styles.popupText, { color: popup.color }]}>{popup.text}</Text>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  trackLine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  bottomGlow: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 92,
  },
  paddleWrap: {
    position: 'absolute',
    height: 18,
    justifyContent: 'center',
  },
  shieldAura: {
    position: 'absolute',
    left: -5,
    right: -5,
    top: -6,
    bottom: -6,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: '#34D399',
    backgroundColor: 'rgba(16, 185, 129, 0.18)',
  },
  paddleBody: {
    flex: 1,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.65)',
    overflow: 'hidden',
  },
  paddleFever: {
    borderColor: '#FDE047',
    borderWidth: 2,
  },
  paddleGloss: {
    position: 'absolute',
    top: 2,
    left: 8,
    right: 8,
    height: 3.5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.45)',
  },
  burstRing: {
    position: 'absolute',
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2.5,
  },
  popupWrap: {
    position: 'absolute',
    width: 90,
    alignItems: 'center',
  },
  popupText: {
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 0.3,
    textShadowColor: 'rgba(0,0,0,0.65)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
});
