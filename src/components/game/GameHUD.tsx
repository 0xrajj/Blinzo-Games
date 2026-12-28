import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, DarkColors, Radii, Shadows, Spacing, Typography } from '@/theme';
import { useBlinzo } from '@/context/BlinzoContext';
import { AudioService } from '@/services/audio/audioService';

interface GameHUDProps {
  title: string;
  levelLabel?: string;
  score: number;
  onPause: () => void;
  onRestart: () => void;
  accentColor?: string;
}

export const GameHUD: React.FC<GameHUDProps> = React.memo(({
  title,
  levelLabel,
  score,
  onPause,
  onRestart,
  accentColor = Colors.cyanLight,
}) => {
  const { isDark } = useBlinzo();
  const palette = isDark ? DarkColors : Colors;
  return (
    <View style={styles.container}>
      <Pressable
        onPress={() => {
          AudioService.playEffect('tap');
          onPause();
        }}
        style={[
          styles.iconBtn,
          { backgroundColor: palette.surface, borderColor: palette.borderSubtle },
          Shadows.button,
        ]}
        accessibilityLabel="Pause game"
      >
        <Ionicons name="pause" size={20} color={palette.textPrimary} />
      </Pressable>

      <View style={styles.center}>
        <Text
          style={[Typography.cardTitle, styles.title, { color: palette.textPrimary }]}
          numberOfLines={1}
        >
          {title}
        </Text>
        <View style={styles.pillsRow}>
          {levelLabel ? (
            <View
              style={[
                styles.badge,
                { backgroundColor: palette.surface, borderColor: accentColor },
              ]}
            >
              <Text style={[styles.badgeText, { color: accentColor }]}>{levelLabel}</Text>
            </View>
          ) : null}
          <View
            style={[
              styles.scorePill,
              isDark ? { backgroundColor: 'rgba(250,204,21,0.18)', borderWidth: 1, borderColor: 'rgba(250,204,21,0.45)' } : null,
            ]}
          >
            <Ionicons name="star" size={12} color={isDark ? '#FDE047' : Colors.orange} />
            <Text style={[styles.scoreText, isDark ? { color: '#FEF08A' } : null]}>{score}</Text>
          </View>
        </View>
      </View>

      <Pressable
        onPress={() => {
          AudioService.playEffect('tap');
          onRestart();
        }}
        style={[
          styles.iconBtn,
          { backgroundColor: palette.surface, borderColor: palette.borderSubtle },
          Shadows.button,
        ]}
        accessibilityLabel="Restart game"
      >
        <Ionicons name="refresh" size={20} color={palette.textPrimary} />
      </Pressable>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: Radii.md,
    backgroundColor: Colors.surface,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: Spacing.sm,
  },
  title: {
    color: Colors.textPrimary,
    fontSize: 16,
  },
  pillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  badge: {
    backgroundColor: Colors.surface,
    borderWidth: 1.2,
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: Radii.pill,
  },
  badgeText: {
    ...Typography.badge,
    fontSize: 10,
  },
  scorePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: Radii.pill,
  },
  scoreText: {
    ...Typography.caption,
    color: '#B45309',
  },
});
