import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';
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
  return (
    <View style={styles.container}>
      <Pressable
        onPress={() => {
          AudioService.playEffect('tap');
          onPause();
        }}
        style={[styles.iconBtn, Shadows.button]}
        accessibilityLabel="Pause game"
      >
        <Ionicons name="pause" size={20} color={Colors.textPrimary} />
      </Pressable>

      <View style={styles.center}>
        <Text style={[Typography.cardTitle, styles.title]} numberOfLines={1}>
          {title}
        </Text>
        <View style={styles.pillsRow}>
          {levelLabel ? (
            <View style={[styles.badge, { borderColor: accentColor }]}>
              <Text style={[styles.badgeText, { color: accentColor }]}>{levelLabel}</Text>
            </View>
          ) : null}
          <View style={styles.scorePill}>
            <Ionicons name="star" size={12} color={Colors.orange} />
            <Text style={styles.scoreText}>{score}</Text>
          </View>
        </View>
      </View>

      <Pressable
        onPress={() => {
          AudioService.playEffect('tap');
          onRestart();
        }}
        style={[styles.iconBtn, Shadows.button]}
        accessibilityLabel="Restart game"
      >
        <Ionicons name="refresh" size={20} color={Colors.textPrimary} />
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
