import React, { useCallback } from 'react';
import { Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Typography } from '@/theme';

interface BouncyButtonProps {
  label: string;
  onPress: () => void;
  colors?: readonly [string, string];
  lipColor?: string;
  textColor?: string;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export const BouncyButton: React.FC<BouncyButtonProps> = React.memo(({
  label,
  onPress,
  colors = ['#10D98E', '#06B6D4'] as const,
  lipColor = '#047857',
  textColor = Colors.cardLight,
  icon,
  style,
  size = 'md',
  disabled = false,
}) => {
  const scale = useSharedValue(1);
  const translateY = useSharedValue(0);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }, { translateY: translateY.value }],
  }));

  const handlePressIn = useCallback(() => {
    if (disabled) return;
    scale.value = withSpring(0.95, { damping: 20, stiffness: 640, mass: 0.45 });
    translateY.value = withSpring(2, { damping: 20, stiffness: 640, mass: 0.45 });
  }, [disabled, scale, translateY]);

  const handlePressOut = useCallback(() => {
    scale.value = withSpring(1, { damping: 18, stiffness: 580, mass: 0.45 });
    translateY.value = withSpring(0, { damping: 18, stiffness: 580, mass: 0.45 });
  }, [scale, translateY]);

  const handlePress = useCallback(() => {
    if (disabled) return;
    AudioService.playEffect('tap');
    onPress();
  }, [disabled, onPress]);

  const paddingV = size === 'sm' ? 8 : size === 'lg' ? 14 : 11;
  const paddingH = size === 'sm' ? 14 : size === 'lg' ? 24 : 18;
  const fontSize = size === 'sm' ? 13 : size === 'lg' ? 16 : 14;

  return (
    <AnimatedPressable
      onPress={handlePress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={disabled}
      style={[
        styles.wrapper,
        Shadows.button,
        { backgroundColor: lipColor, opacity: disabled ? 0.55 : 1 },
        animatedStyle,
        style,
      ]}
    >
      <LinearGradient
        colors={colors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.face, { paddingVertical: paddingV, paddingHorizontal: paddingH }]}
      >
        <View style={styles.gloss} />
        <View style={styles.content}>
          {icon ? <View style={styles.iconWrap}>{icon}</View> : null}
          <Text style={[Typography.button, { color: textColor, fontSize }]}>{label}</Text>
        </View>
      </LinearGradient>
    </AnimatedPressable>
  );
});

const styles = StyleSheet.create({
  wrapper: {
    borderRadius: Radii.pill,
    paddingBottom: 4,
  },
  face: {
    borderRadius: Radii.pill,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gloss: {
    position: 'absolute',
    top: 3,
    left: 14,
    right: 14,
    height: 6,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrap: {
    marginRight: 6,
  },
});
