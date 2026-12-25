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
import { GAMES_REGISTRY } from '@/games/registry';
import { useSmoothScrollToTop } from '@/hooks/useSmoothScrollToTop';
import { AudioService } from '@/services/audio/audioService';
import { getGameMastery } from '@/services/rewards/rewardEngine';
import { Colors, DarkColors, Radii, Shadows, Spacing, Typography } from '@/theme';

export const RewardsScreen: React.FC = () => {
  const scrollRef = useSmoothScrollToTop();
  const {
    coins,
    achievements,
    cosmetics,
    gameProgress,
    dailyChallenges,
    isDark,
    claimDailyChallenge,
    unlockOrEquipCosmetic,
  } = useBlinzo();
  const palette = isDark ? DarkColors : Colors;

  const claimableChallenges = dailyChallenges.challenges.filter(
    (c) => c.completed && !c.claimed
  );

  return (
    <UniverseBackground>
      <AnimatedScreen>
        <SafeAreaView style={styles.safeArea} edges={['top']}>
        <BlinzoHeader title="Rewards" subtitle="Cosmetics & Achievements" />

        <ScrollView
          ref={scrollRef}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          {/* Pending Claimable Rewards */}
          {claimableChallenges.length > 0 ? (
            <View style={styles.pendingSection}>
              <Text style={[Typography.sectionTitle, styles.sectionTitle, { color: palette.textPrimary }]}>
                Pending Coin Rewards
              </Text>
              {claimableChallenges.map((ch) => (
                <View key={ch.id} style={[styles.achCard, Shadows.card, isDark && { backgroundColor: palette.surface, borderColor: palette.borderSubtle }]}>
                  <View style={styles.achRow}>
                    <View style={[styles.achIcon, { backgroundColor: Colors.orange }]}>
                      <Ionicons name="gift" size={22} color="#FFFFFF" />
                    </View>
                    <View style={styles.achInfo}>
                      <Text style={[Typography.cardTitle, styles.itemTitle, { color: palette.textPrimary }]}>{ch.title}</Text>
                      <Text style={[styles.itemDesc, { color: palette.textSecondary }]}>+{ch.rewardCoins} Pending PlayCoins</Text>
                    </View>
                    <BouncyButton
                      label="Claim"
                      size="sm"
                      onPress={() => {
                        AudioService.playEffect('coin');
                        void claimDailyChallenge(ch.id);
                      }}
                    />
                  </View>
                </View>
              ))}
            </View>
          ) : null}

          {/* Cosmetics */}
          <Text style={[Typography.sectionTitle, styles.sectionTitle, { color: palette.textPrimary }]}>Cosmetic Vault</Text>
          <View style={styles.cosmeticGrid}>
            {cosmetics.map((item) => {
              const canAfford = coins >= item.cost;
              return (
                <View key={item.id} style={[styles.cosmeticCard, Shadows.card, isDark && { backgroundColor: palette.surface, borderColor: palette.borderSubtle }]}>
                  <View style={[styles.swatch, { backgroundColor: item.previewColor }]}>
                    <Ionicons
                      name={
                        item.type === 'avatar'
                          ? 'happy'
                          : item.type === 'trail'
                            ? 'sparkles'
                            : 'color-palette'
                      }
                      size={28}
                      color="#FFFFFF"
                    />
                  </View>
                  <Text style={[Typography.cardTitle, styles.itemTitle, { color: palette.textPrimary }]}>{item.name}</Text>
                  <Text style={[styles.itemDesc, { color: palette.textSecondary }]} numberOfLines={2}>
                    {item.description}
                  </Text>
                  <View style={styles.itemBtn}>
                    {item.equipped ? (
                      <View style={styles.equippedPill}>
                        <Text style={styles.equippedText}>EQUIPPED</Text>
                      </View>
                    ) : item.unlocked ? (
                      <BouncyButton
                        label="Equip"
                        size="sm"
                        onPress={() => unlockOrEquipCosmetic(item.id)}
                      />
                    ) : (
                      <BouncyButton
                        label={`${item.cost} Coins`}
                        size="sm"
                        disabled={!canAfford}
                        colors={[Colors.yellow, Colors.orange]}
                        lipColor={Colors.orangeDark}
                        textColor={Colors.textDark}
                        onPress={() => unlockOrEquipCosmetic(item.id)}
                      />
                    )}
                  </View>
                </View>
              );
            })}
          </View>

          {/* Achievements */}
          <Text style={[Typography.sectionTitle, styles.sectionTitle, { color: palette.textPrimary }]}>Achievements</Text>
          {achievements.map((ach) => (
            <View key={ach.id} style={[styles.achCard, Shadows.card, isDark && { backgroundColor: palette.surface, borderColor: palette.borderSubtle }]}>
              <View style={styles.achRow}>
                <View
                  style={[
                    styles.achIcon,
                    { backgroundColor: ach.unlocked ? ach.accentColor : isDark ? '#334155' : '#CBD5E1' },
                  ]}
                >
                  <Ionicons
                    name={ach.unlocked ? 'trophy' : 'lock-closed'}
                    size={22}
                    color="#FFFFFF"
                  />
                </View>
                <View style={styles.achInfo}>
                  <Text style={[Typography.cardTitle, styles.itemTitle, { color: palette.textPrimary }]}>{ach.title}</Text>
                  <Text style={[styles.itemDesc, { color: palette.textSecondary }]}>{ach.description}</Text>
                </View>
                <View style={styles.rewardChip}>
                  <Text style={styles.rewardChipText}>+{ach.rewardCoins}</Text>
                </View>
              </View>
              <View style={styles.achProgress}>
                <AnimatedProgressBar
                  progress={ach.progress / ach.target}
                  colors={[ach.accentColor, Colors.cyan]}
                  height={8}
                />
                <Text style={[styles.achCount, { color: palette.textSecondary }]}>
                  {ach.progress}/{ach.target}
                </Text>
              </View>
            </View>
          ))}

          {/* Per-Game Mastery Badges */}
          <Text style={[Typography.sectionTitle, styles.sectionTitle, { color: palette.textPrimary }]}>
            Game Mastery Badges
          </Text>
          {GAMES_REGISTRY.map((game) => {
            const prog = gameProgress[game.id];
            const mastery = getGameMastery(prog);
            return (
              <View key={game.id} style={[styles.achCard, Shadows.card, isDark && { backgroundColor: palette.surface, borderColor: palette.borderSubtle }]}>
                <View style={styles.achRow}>
                  <GameArtwork gameId={game.id} size={46} />
                  <View style={[styles.achInfo, { marginLeft: Spacing.md }]}>
                    <Text style={[Typography.cardTitle, styles.itemTitle, { textAlign: 'left', color: palette.textPrimary }]}>
                      {game.title}
                    </Text>
                    <Text style={[styles.itemDesc, { textAlign: 'left', marginBottom: 0, color: palette.textSecondary }]}>
                      Best: {prog.bestScore} • Played: {prog.gamesPlayed}x
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.rankPill,
                      { backgroundColor: `${mastery.rankColor}24`, borderColor: mastery.rankColor },
                    ]}
                  >
                    <Text style={[styles.rankText, { color: mastery.rankColor }]}>
                      {mastery.rank}
                    </Text>
                  </View>
                </View>
                <View style={styles.achProgress}>
                  <AnimatedProgressBar
                    progress={mastery.progress}
                    colors={[mastery.rankColor, Colors.electricBlue]}
                    height={7}
                  />
                  <Text style={styles.achCount}>
                    {mastery.nextRank ? `${mastery.nextRank}` : 'MAX'}
                  </Text>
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
  sectionTitle: {
    color: Colors.textPrimary,
    marginBottom: Spacing.md,
    marginTop: Spacing.sm,
  },
  cosmeticGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: Spacing.lg,
  },
  cosmeticCard: {
    width: '48%',
    backgroundColor: Colors.surface,
    borderRadius: Radii.lg,
    padding: Spacing.md,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
    marginBottom: Spacing.md,
    alignItems: 'center',
  },
  swatch: {
    width: 56,
    height: 56,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.sm,
  },
  itemTitle: {
    color: Colors.textPrimary,
    textAlign: 'center',
    fontSize: 15,
  },
  itemDesc: {
    ...Typography.caption,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: Spacing.md,
  },
  itemBtn: {
    marginTop: 'auto',
  },
  equippedPill: {
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: Radii.pill,
  },
  equippedText: {
    ...Typography.badge,
    color: Colors.mintDark,
  },
  achCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.lg,
    padding: Spacing.lg,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
    marginBottom: Spacing.md,
  },
  achRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  achIcon: {
    width: 44,
    height: 44,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.md,
  },
  achInfo: {
    flex: 1,
  },
  rewardChip: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  rewardChipText: {
    ...Typography.caption,
    color: '#B45309',
  },
  achProgress: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  achCount: {
    ...Typography.caption,
    color: Colors.textSecondary,
    minWidth: 52,
    textAlign: 'right',
  },
  rankPill: {
    borderWidth: 1.5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  rankText: {
    ...Typography.badge,
    fontSize: 10,
  },
  adRewardCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    padding: Spacing.lg,
    borderWidth: 2,
    borderColor: Colors.cyan,
    marginBottom: Spacing.md,
    gap: Spacing.sm,
  },
  adRewardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  adIconCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: Colors.electricBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  adTextBlock: {
    flex: 1,
  },
  adTitle: {
    color: Colors.textPrimary,
    fontSize: 17,
  },
  adSub: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  adTerms: {
    ...Typography.caption,
    color: Colors.textMuted,
    fontSize: 10,
    textAlign: 'center',
  },
  pendingSection: {
    marginBottom: Spacing.sm,
  },
});
