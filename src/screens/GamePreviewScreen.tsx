import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { BouncyButton, GameArtwork, UniverseBackground } from '@/components';
import { useBlinzo } from '@/context/BlinzoContext';
import { GAMES_BY_ID } from '@/games/registry';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';
import { GameId } from '@/types';

interface GamePreviewScreenProps {
  gameId: GameId;
}

const PHASE_LABELS: Partial<Record<GameId, string>> = {
  arrowEscape: 'Scheduled for Phase 2 (First Complete Game)',
  perfectStack: 'Scheduled for Phase 3 (2D Arcade)',
  colorSwitch: 'Scheduled for Phase 3 (2D Reflex)',
  twoHands: 'Scheduled for Phase 3 (Multi-Touch Reflex)',
  drawSolve: 'Scheduled for Phase 3 (Physics Puzzle)',
  ballRush: 'Scheduled for Phase 4 (3D Arcade)',
};

export const GamePreviewScreen: React.FC<GamePreviewScreenProps> = ({ gameId }) => {
  const router = useRouter();
  const { highScores } = useBlinzo();
  const game = GAMES_BY_ID[gameId] ?? GAMES_BY_ID.arrowEscape;

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.topBar}>
          <BouncyButton
            label="Back"
            size="sm"
            colors={['#FFFFFF', '#F1F5F9']}
            lipColor="#CBD5E1"
            textColor={Colors.textPrimary}
            icon={<Ionicons name="arrow-back" size={16} color={Colors.textPrimary} />}
            onPress={() => router.back()}
          />
        </View>

        <View style={styles.center}>
          <LinearGradient
            colors={game.gradientColors}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.card, Shadows.floating]}
          >
            <GameArtwork gameId={game.id} size={110} />
            <Text style={[Typography.heroTitle, styles.title]}>{game.title}</Text>
            <Text style={styles.tagline}>{game.tagline}</Text>
            <Text style={styles.desc}>{game.description}</Text>

            <View style={styles.statsRow}>
              <View style={styles.statPill}>
                <Text style={styles.statLabel}>CATEGORY</Text>
                <Text style={styles.statVal}>{game.category}</Text>
              </View>
              <View style={styles.statPill}>
                <Text style={styles.statLabel}>BEST SCORE</Text>
                <Text style={styles.statVal}>{highScores[game.id]}</Text>
              </View>
            </View>

            <View style={styles.phaseBox}>
              <Ionicons name="construct" size={18} color={Colors.yellow} />
              <Text style={styles.phaseText}>{PHASE_LABELS[game.id]}</Text>
            </View>
          </LinearGradient>
        </View>
      </SafeAreaView>
    </UniverseBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, paddingHorizontal: Spacing.lg },
  topBar: {
    flexDirection: 'row',
    paddingVertical: Spacing.sm,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
  },
  card: {
    borderRadius: Radii.xl,
    padding: Spacing.xxl,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: Colors.borderBright,
  },
  title: {
    color: Colors.cardLight,
    marginTop: Spacing.lg,
    textAlign: 'center',
  },
  tagline: {
    ...Typography.cardTitle,
    color: Colors.yellow,
    marginTop: Spacing.xs,
    textAlign: 'center',
  },
  desc: {
    ...Typography.body,
    color: 'rgba(255,255,255,0.92)',
    textAlign: 'center',
    marginTop: Spacing.md,
  },
  statsRow: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginTop: Spacing.xl,
  },
  statPill: {
    backgroundColor: 'rgba(15, 8, 40, 0.35)',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: Radii.md,
    alignItems: 'center',
  },
  statLabel: {
    ...Typography.badge,
    color: Colors.textSecondary,
    fontSize: 10,
  },
  statVal: {
    ...Typography.cardTitle,
    color: Colors.cardLight,
    marginTop: 2,
  },
  phaseBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: 'rgba(15, 8, 40, 0.42)',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: Radii.pill,
    marginTop: Spacing.xl,
  },
  phaseText: {
    ...Typography.caption,
    color: Colors.cardLight,
  },
});
