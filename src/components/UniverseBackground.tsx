import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Colors, DarkColors, DarkGradients, Gradients } from '@/theme';
import { useBlinzo } from '@/context/BlinzoContext';

interface OrbProps {
  size: number;
  color: string;
  top: number;
  left?: number;
  right?: number;
}

const StaticOrb: React.FC<OrbProps> = React.memo(({ size, color, top, left, right }) => (
  <View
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
    ]}
  />
));

export const UniverseBackground: React.FC<{ children: React.ReactNode }> = React.memo(({ children }) => {
  const { isDark } = useBlinzo();
  const palette = isDark ? DarkColors : Colors;
  const grad = isDark ? DarkGradients.universeBg : Gradients.universeBg;

  return (
    <View style={[styles.root, { backgroundColor: palette.background }]}>
      <LinearGradient
        colors={grad}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <StaticOrb size={210} color={isDark ? 'rgba(56, 189, 248, 0.06)' : 'rgba(14, 165, 233, 0.14)'} top={-40} right={-60} />
      <StaticOrb size={160} color={isDark ? 'rgba(16, 185, 129, 0.05)' : 'rgba(16, 185, 129, 0.12)'} top={240} left={-50} />
      <StaticOrb size={180} color={isDark ? 'rgba(255, 200, 0, 0.04)' : 'rgba(255, 199, 0, 0.16)'} top={520} right={-40} />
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
