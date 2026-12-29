import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { BouncyButton } from '@/components/BouncyButton';
import { DifficultyLevel, useBlinzo } from '@/context/BlinzoContext';
import { AudioService } from '@/services/audio/audioService';
import { Colors, DarkColors, Radii, Shadows, Spacing, Typography } from '@/theme';

export type OverlayMode = 'intro' | 'paused' | 'victory' | 'gameover';

interface GameOverlayModalProps {
  visible: boolean;
  mode: OverlayMode;
  title: string;
  subtitle: string;
  score?: number;
  coinsEarned?: number;
  stars?: number;
  primaryLabel: string;
  onPrimary: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  tertiaryLabel?: string;
  onTertiary?: () => void;
  showDifficulty?: boolean;
}

export const GameOverlayModal: React.FC<GameOverlayModalProps> = ({
  visible,
  mode,
  title,
  subtitle,
  score,
  coinsEarned,
  stars,
  primaryLabel,
  onPrimary,
  secondaryLabel,
  onSecondary,
  tertiaryLabel,
  onTertiary,
  showDifficulty,
}) => {
  const router = useRouter();
  const { selectedDifficulty, setSelectedDifficulty, isDark } = useBlinzo();
  const resolvedTertiaryLabel =
    tertiaryLabel ?? (mode === 'victory' || mode === 'gameover' ? 'Back to Hub' : undefined);
  const resolvedOnTertiary =
    onTertiary ??
    (mode === 'victory' || mode === 'gameover'
      ? () => router.replace('/(tabs)/games')
      : undefined);
  const palette = isDark ? DarkColors : Colors;
  const [showModal, setShowModal] = useState(visible);
  const scale = useSharedValue(0.85);

  useEffect(() => {
    if (!visible) {
      setShowModal(false);
      return;
    }

    if (mode === 'victory' || mode === 'gameover') {
      const t = setTimeout(() => {
        setShowModal(true);
      }, 700);
      return () => clearTimeout(t);
    }

    setShowModal(true);
  }, [visible, mode]);

  useEffect(() => {
    if (showModal) {
      scale.value = 0.85;
      scale.value = withSpring(1, { damping: 14, stiffness: 260 });
    }
  }, [showModal, scale]);

  const cardAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const iconName: keyof typeof Ionicons.glyphMap =
    mode === 'victory'
      ? 'trophy'
      : mode === 'gameover'
        ? 'refresh-circle'
        : mode === 'paused'
          ? 'pause-circle'
          : 'game-controller';

  const headerColors: readonly [string, string] =
    mode === 'victory'
      ? ['#10B981', '#06B6D4']
      : mode === 'gameover'
        ? ['#FF5A5F', '#FF7A1A']
        : ['#0EA5E9', '#2563EB'];

  return (
    <Modal visible={showModal} transparent animationType="fade" statusBarTranslucent>
      <View style={styles.backdrop}>
        <Animated.View style={[styles.cardWrap, Shadows.floating, cardAnimStyle]}>
          <LinearGradient colors={headerColors} style={styles.banner}>
            <Ionicons name={iconName} size={42} color={Colors.cardLight} />
            <Text style={[Typography.screenTitle, styles.title]}>{title}</Text>
          </LinearGradient>

          <View style={[styles.body, { backgroundColor: palette.surface }]}>
            <Text style={[styles.subtitle, { color: palette.textSecondary }]}>{subtitle}</Text>

            {typeof stars === 'number' && mode === 'victory' ? (
              <View style={styles.starsRow}>
                {[1, 2, 3].map((idx) => (
                  <Ionicons
                    key={idx}
                    name={idx <= stars ? 'star' : 'star-outline'}
                    size={30}
                    color={idx <= stars ? Colors.yellow : Colors.textMuted}
                  />
                ))}
              </View>
            ) : null}

            {typeof score === 'number' || typeof coinsEarned === 'number' ? (
              <View style={styles.statsRow}>
                {typeof score === 'number' ? (
                  <View style={[styles.statBox, { backgroundColor: palette.surfaceLight, borderColor: palette.borderSubtle }]}>
                    <Text style={[styles.statLabel, { color: palette.textMuted }]}>SCORE</Text>
                    <Text style={[styles.statValue, { color: palette.textPrimary }]}>{score}</Text>
                  </View>
                ) : null}
                {typeof coinsEarned === 'number' && coinsEarned > 0 ? (
                  <View style={[styles.statBox, { backgroundColor: palette.surfaceLight, borderColor: palette.borderSubtle }]}>
                    <Text style={[styles.statLabel, { color: palette.textMuted }]}>COINS</Text>
                    <Text style={[styles.statValue, { color: Colors.yellow }]}>
                      +{coinsEarned}
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : null}

            {showDifficulty && mode === 'intro' ? (
              <View style={styles.diffWrap}>
                {(['easy', 'medium', 'hard'] as DifficultyLevel[]).map((lvl) => {
                  const active = selectedDifficulty === lvl;
                  return (
                    <Pressable
                      key={lvl}
                      onPress={() => {
                        AudioService.playEffect('tap');
                        setSelectedDifficulty(lvl);
                      }}
                      style={[
                        styles.diffPill,
                        active &&
                          (lvl === 'easy'
                            ? styles.diffEasy
                            : lvl === 'medium'
                              ? styles.diffMed
                              : styles.diffHard),
                      ]}
                    >
                      <Text style={[styles.diffText, active && styles.diffTextActive]}>
                        {lvl.toUpperCase()}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            <View style={styles.actions}>
              <BouncyButton
                label={primaryLabel}
                size="lg"
                onPress={onPrimary}
                style={styles.fullBtn}
              />
              {secondaryLabel && onSecondary ? (
                <BouncyButton
                  label={secondaryLabel}
                  size="md"
                  colors={['#E2E8F0', '#CBD5E1']}
                  lipColor="#94A3B8"
                  textColor={Colors.textPrimary}
                  onPress={onSecondary}
                  style={styles.fullBtn}
                />
              ) : null}
              {resolvedTertiaryLabel && resolvedOnTertiary ? (
                <BouncyButton
                  label={resolvedTertiaryLabel}
                  size="md"
                  colors={['#FF5A6E', '#FF8A1E']}
                  lipColor="#B91C1C"
                  onPress={resolvedOnTertiary}
                  style={styles.fullBtn}
                />
              ) : null}
            </View>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(9, 4, 26, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  cardWrap: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: Colors.borderBright,
  },
  banner: {
    paddingVertical: Spacing.xl,
    paddingHorizontal: Spacing.lg,
    alignItems: 'center',
  },
  title: {
    color: Colors.cardLight,
    marginTop: Spacing.xs,
    textAlign: 'center',
  },
  body: {
    padding: Spacing.xl,
    alignItems: 'center',
  },
  subtitle: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginBottom: Spacing.md,
  },
  starsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: Spacing.md,
  },
  statsRow: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginBottom: Spacing.lg,
  },
  statBox: {
    backgroundColor: Colors.backgroundElevated,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: Radii.md,
    alignItems: 'center',
    minWidth: 96,
  },
  statLabel: {
    ...Typography.badge,
    color: Colors.textMuted,
    fontSize: 10,
  },
  statValue: {
    ...Typography.screenTitle,
    color: Colors.textPrimary,
    fontSize: 22,
    marginTop: 2,
  },
  actions: {
    width: '100%',
    gap: Spacing.sm,
  },
  rewardAdWrap: {
    width: '100%',
    marginBottom: Spacing.sm,
    gap: 4,
  },
  adTermsText: {
    ...Typography.caption,
    color: Colors.textMuted,
    fontSize: 10,
    textAlign: 'center',
  },
  diffWrap: {
    flexDirection: 'row',
    width: '100%',
    backgroundColor: '#F1F5F9',
    borderRadius: Radii.pill,
    padding: 4,
    marginBottom: Spacing.md,
    gap: 4,
  },
  diffPill: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    alignItems: 'center',
  },
  diffEasy: { backgroundColor: Colors.mint },
  diffMed: { backgroundColor: Colors.electricBlue },
  diffHard: { backgroundColor: Colors.coral },
  diffText: {
    ...Typography.badge,
    fontSize: 11,
    color: Colors.textSecondary,
  },
  diffTextActive: {
    color: '#FFFFFF',
  },
  fullBtn: {
    width: '100%',
  },
});
