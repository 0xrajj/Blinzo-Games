import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path } from 'react-native-svg';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
} from 'react-native-reanimated';
import { Colors, Gradients, Radii, Shadows, Typography } from '@/theme';

interface CoinBadgeProps {
  coins: number;
}

export const CoinBadge: React.FC<CoinBadgeProps> = ({ coins }) => {
  const pulse = useSharedValue(1);

  useEffect(() => {
    pulse.value = withSequence(
      withSpring(1.12, { damping: 10, stiffness: 300 }),
      withSpring(1, { damping: 12, stiffness: 250 })
    );
  }, [coins, pulse]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
  }));

  return (
    <Animated.View style={[styles.container, Shadows.button, animStyle]}>
      <LinearGradient
        colors={['#FFFBEB', '#FEF3C7']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.pill}
      >
        <View style={styles.coinIcon}>
          <Svg width={22} height={22} viewBox="0 0 24 24">
            <Circle cx={12} cy={12} r={10} fill={Colors.yellow} stroke={Colors.orangeDark} strokeWidth={2} />
            <Circle cx={12} cy={12} r={6.5} fill="#FFE57F" />
            <Path
              d="M12 7.8L13.2 10.6L16.2 10.9L13.9 12.9L14.6 15.8L12 14.3L9.4 15.8L10.1 12.9L7.8 10.9L10.8 10.6Z"
              fill={Colors.orange}
            />
          </Svg>
        </View>
        <Text style={styles.countText}>{coins.toLocaleString()}</Text>
        <LinearGradient colors={Gradients.goldBadge} style={styles.labelPill}>
          <Text style={styles.labelText}>COINS</Text>
        </LinearGradient>
      </LinearGradient>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderRadius: Radii.pill,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: Radii.pill,
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    backgroundColor: '#FFFBEB',
  },
  coinIcon: {
    marginRight: 6,
  },
  countText: {
    ...Typography.cardTitle,
    color: '#92400E',
    fontSize: 15,
    marginRight: 6,
  },
  labelPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radii.pill,
  },
  labelText: {
    fontSize: 9,
    fontWeight: '900',
    color: Colors.textDark,
    letterSpacing: 0.4,
  },
});
