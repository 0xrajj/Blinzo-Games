import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Path, Rect, Stop } from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Colors } from '@/theme';

interface BlinzoMascotProps {
  size?: number;
}

export const BlinzoMascot: React.FC<BlinzoMascotProps> = ({ size = 96 }) => {
  const floatY = useSharedValue(0);
  const tilt = useSharedValue(-2);

  useEffect(() => {
    floatY.value = withRepeat(
      withSequence(
        withTiming(-7, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 1500, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );
    tilt.value = withRepeat(
      withSequence(
        withTiming(2, { duration: 2200, easing: Easing.inOut(Easing.sin) }),
        withTiming(-2, { duration: 2200, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );
  }, [floatY, tilt]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: floatY.value }, { rotate: `${tilt.value}deg` }],
  }));

  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      <Animated.View style={animStyle}>
        <Svg width={size} height={size} viewBox="0 0 120 120">
          <Defs>
            <SvgGradient id="botBody" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor="#38BDF8" />
              <Stop offset="100%" stopColor="#0284C7" />
            </SvgGradient>
            <SvgGradient id="visorGrad" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0%" stopColor="#0F172A" />
              <Stop offset="100%" stopColor="#1E293B" />
            </SvgGradient>
          </Defs>

          {/* Soft glow */}
          <Circle cx={60} cy={65} r={46} fill="rgba(103, 232, 249, 0.16)" />

          {/* Antenna */}
          <Path d="M60 14 L60 28" stroke={Colors.cyanLight} strokeWidth={5} strokeLinecap="round" />
          <Circle cx={60} cy={12} r={7} fill={Colors.yellow} stroke="#FFF" strokeWidth={2} />

          {/* Ears / Headphones */}
          <Rect x={14} y={48} width={14} height={28} rx={7} fill={Colors.coral} />
          <Rect x={92} y={48} width={14} height={28} rx={7} fill={Colors.coral} />

          {/* Head / Body */}
          <Rect x={24} y={26} width={72} height={68} rx={26} fill="url(#botBody)" stroke="#FFF" strokeWidth={3} />

          {/* Visor */}
          <Rect x={34} y={40} width={52} height={34} rx={15} fill="url(#visorGrad)" />

          {/* Happy glowing eyes */}
          <Circle cx={48} cy={55} r={6} fill={Colors.cyanLight} />
          <Circle cx={46} cy={53} r={2.2} fill="#FFFFFF" />
          <Circle cx={72} cy={55} r={6} fill={Colors.cyanLight} />
          <Circle cx={70} cy={53} r={2.2} fill="#FFFFFF" />

          {/* Cute smile */}
          <Path
            d="M52 64 Q60 70 68 64"
            stroke={Colors.mint}
            strokeWidth={3.2}
            strokeLinecap="round"
            fill="none"
          />

          {/* Cheeks */}
          <Circle cx={39} cy={63} r={3.5} fill={Colors.pinkLight} opacity={0.75} />
          <Circle cx={81} cy={63} r={3.5} fill={Colors.pinkLight} opacity={0.75} />

          {/* Chest badge */}
          <Path
            d="M60 80 L62.5 85 L68 85.6 L64 89.2 L65 94.5 L60 91.8 L55 94.5 L56 89.2 L52 85.6 L57.5 85 Z"
            fill={Colors.yellow}
          />
        </Svg>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
