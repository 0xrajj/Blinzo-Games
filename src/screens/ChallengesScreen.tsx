import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  AnimatedProgressBar,
  AnimatedScreen,
  BouncyButton,
  GameArtwork,
  BlinzoHeader,
  UniverseBackground,
} from '@/components';
import { useBlinzo } from '@/context/BlinzoContext';
import { GAMES_BY_ID } from '@/games/registry';
import { useSmoothScrollToTop } from '@/hooks/useSmoothScrollToTop';
import { AudioService } from '@/services/audio/audioService';
import { Colors, DarkColors, Radii, Shadows, Spacing, Typography } from '@/theme';

export const ChallengesScreen: React.FC = () => {
  const scrollRef = useSmoothScrollToTop();
  const { dailyChallenges, isDark, claimDailyChallenge } = useBlinzo();
  const palette = isDark ? DarkColors : Colors;

  return (
    <UniverseBackground>
      <AnimatedScreen>
        <SafeAreaView style={styles.safeArea} edges={['top']}>
        <BlinzoHeader title="Challenges" subtitle="Offline Daily Quests & Milestones" />

        <ScrollView
          ref={scrollRef}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          <View
            style={[
              styles.banner,
              isDark && { backgroundColor: '#252116', borderColor: '#6B4E16' },
            ]}
          >
            <Ionicons name="calendar" size={20} color={Colors.yellow} />
            <Text style={[styles.bannerText, isDark && { color: '#FDE68A' }]}>
              Daily Quests ({dailyChallenges.dateKey}) — Saved locally on your device
            </Text>
          </View>

          {dailyChallenges.challenges.map((challenge) => {
            const game = GAMES_BY_ID[challenge.gameId];
            const ratio = Math.min(1, challenge.currentCount / challenge.targetCount);
            return (
              <View
                key={challenge.id}
                style={[
                  styles.card,
                  Shadows.card,
                  isDark && { backgroundColor: palette.surface, borderColor: palette.borderSubtle },
                ]}
              >
                <View style={styles.cardTop}>
                  <GameArtwork gameId={challenge.gameId} size={56} />
                  <View style={styles.meta}>
                    <Text style={[styles.gameLabel, isDark && { color: '#38BDF8' }]}>
                      {game?.title ?? 'Mini-Game'}
                    </Text>
                    <Text style={[Typography.cardTitle, styles.title, { color: palette.textPrimary }]}>
                      {challenge.title}
                    </Text>
                    <Text style={[styles.desc, { color: palette.textSecondary }]}>
                      {challenge.description}
                    </Text>
                  </View>
                </View>

                <View style={styles.progressRow}>
                  <AnimatedProgressBar
                    progress={ratio}
                    colors={
                      challenge.completed
                        ? [Colors.mint, Colors.cyan]
                        : [Colors.yellow, Colors.orange]
                    }
                  />
                  <Text style={[styles.progressText, { color: palette.textPrimary }]}>
                    {challenge.currentCount}/{challenge.targetCount}
                  </Text>
                </View>

                <View style={styles.footer}>
                  <View
                    style={[
                      styles.rewardBadge,
                      isDark && { backgroundColor: '#2A2315', borderColor: '#6B4E16' },
                    ]}
                  >
                    <Ionicons name="star" size={14} color={Colors.yellow} />
                    <Text style={[styles.rewardText, isDark && { color: '#FDE047' }]}>
                      +{challenge.rewardCoins} PlayCoins
                    </Text>
                  </View>

                  {challenge.claimed ? (
                    <View style={styles.claimedPill}>
                      <Ionicons name="checkmark-circle" size={16} color={Colors.mint} />
                      <Text style={styles.claimedText}>Claimed</Text>
                    </View>
                  ) : challenge.completed ? (
                    <BouncyButton
                      label="Claim"
                      size="sm"
                      onPress={() => {
                        AudioService.playEffect('coin');
                        void claimDailyChallenge(challenge.id);
                      }}
                    />
                  ) : (
                    <View style={[styles.pendingPill, isDark && { backgroundColor: palette.surfaceLight }]}>
                      <Text style={[styles.pendingText, { color: palette.textSecondary }]}>
                        In Progress
                      </Text>
                    </View>
                  )}
                </View>
              </View>
            );
          })}
        </ScrollView>
        </SafeAreaView>
      </AnimatedScreen>
    </UniverseBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  scrollContent: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: 110,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFBEB',
    borderWidth: 1.5,
    borderColor: '#FDE68A',
    borderRadius: Radii.md,
    padding: Spacing.md,
    gap: Spacing.sm,
    marginBottom: Spacing.lg,
  },
  bannerText: {
    ...Typography.caption,
    color: '#92400E',
    flex: 1,
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.lg,
    padding: Spacing.lg,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
    marginBottom: Spacing.md,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  meta: {
    flex: 1,
    marginLeft: Spacing.md,
  },
  gameLabel: {
    ...Typography.badge,
    color: Colors.electricBlue,
    marginBottom: 2,
  },
  title: {
    color: Colors.textPrimary,
  },
  desc: {
    ...Typography.body,
    color: Colors.textSecondary,
    fontSize: 13,
    marginTop: 2,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    marginBottom: Spacing.md,
  },
  progressText: {
    ...Typography.caption,
    color: Colors.textSecondary,
    minWidth: 38,
    textAlign: 'right',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rewardBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  rewardText: {
    ...Typography.caption,
    color: '#B45309',
  },
  claimedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  claimedText: {
    ...Typography.caption,
    color: Colors.mintDark,
  },
  pendingPill: {
    backgroundColor: Colors.surfaceLight,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  pendingText: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
});
