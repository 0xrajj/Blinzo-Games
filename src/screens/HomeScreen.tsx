import React, { useCallback, useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AnimatedProgressBar,
  AnimatedScreen,
  BouncyButton,
  GameCard,
  BlinzoHeader,
  BlinzoMascot,
  UniverseBackground,
} from '@/components';
import { useBlinzo } from '@/context/BlinzoContext';
import { GAMES_BY_ID, GAMES_REGISTRY } from '@/games/registry';
import { useSmoothScrollToTop } from '@/hooks/useSmoothScrollToTop';
import { Colors, DarkColors, Gradients, Radii, Shadows, Spacing, Typography } from '@/theme';
import { GameId } from '@/types';

export const HomeScreen: React.FC = () => {
  const router = useRouter();
  const scrollRef = useSmoothScrollToTop();
  const { highScores, recentGames, dailyChallenges, achievements, cosmetics, isDark, requestLaunchGame, markGameOpened } =
    useBlinzo();
  const palette = isDark ? DarkColors : Colors;

  const featuredGames = useMemo(() => GAMES_REGISTRY.filter((g) => g.isFeatured), []);
  const twoPlayerGames = useMemo(() => GAMES_REGISTRY.filter((g) => g.isTwoPlayer), []);
  const kidsGames = useMemo(() => GAMES_REGISTRY.filter((g) => g.isKids), []);
  const popularGames = useMemo(() => GAMES_REGISTRY.filter((g) => g.isPopular), []);
  const recentList = useMemo(() => recentGames.map((id) => GAMES_BY_ID[id]).filter(Boolean), [recentGames]);
  const topChallenge = dailyChallenges.challenges[0];
  const unlockedAchievements = useMemo(() => achievements.filter((a) => a.unlocked).length, [achievements]);
  const equippedAvatar = useMemo(() => cosmetics.find((c) => c.type === 'avatar' && c.equipped), [cosmetics]);

  const openGame = useCallback((gameId: GameId) => {
    if (GAMES_BY_ID[gameId]?.isTwoPlayer) {
      requestLaunchGame(gameId);
    } else {
      markGameOpened(gameId);
      router.push(`/game/${gameId}`);
    }
  }, [markGameOpened, requestLaunchGame, router]);

  return (
    <UniverseBackground>
      <AnimatedScreen>
        <SafeAreaView style={styles.safeArea} edges={['top']}>
        <BlinzoHeader title="Blinzo" subtitle="Your Pocket Arcade Universe" isBrand />

        <ScrollView
          ref={scrollRef}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          {/* Hero Welcome Card */}
          <LinearGradient
            colors={Gradients.heroCard}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.heroCard, Shadows.floating]}
          >
            <View style={styles.heroLeft}>
              <View style={styles.heroBadge}>
                <Ionicons name="sparkles" size={12} color={Colors.textDark} />
                <Text style={styles.heroBadgeText}>{GAMES_REGISTRY.length} MINI-GAMES</Text>
              </View>
              <Text style={[Typography.heroTitle, styles.heroTitle]}>Ready to Play?</Text>
              <Text style={styles.heroSubtitle}>
                Jump into puzzles, reflex challenges, and 3D arcade runs — private, smooth &amp; ready anytime!
              </Text>
              <View style={styles.heroBtnWrap}>
                <BouncyButton
                  label="Explore Games"
                  onPress={() => router.push('/(tabs)/games')}
                  colors={['#FFD12E', '#FF8A1E']}
                  lipColor="#C25900"
                  textColor={Colors.textDark}
                  icon={<Ionicons name="game-controller" size={16} color={Colors.textDark} />}
                />
              </View>
            </View>
            <View style={styles.heroMascot}>
              <BlinzoMascot size={102} />
              {equippedAvatar ? (
                <View style={[styles.avatarChip, { borderColor: equippedAvatar.previewColor }]}>
                  <Text style={styles.avatarChipText}>{equippedAvatar.name}</Text>
                </View>
              ) : null}
            </View>
          </LinearGradient>

          {/* Recently Played */}
          {recentList.length > 0 ? (
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text style={[Typography.sectionTitle, styles.sectionTitle, { color: palette.textPrimary }]}>Jump Back In</Text>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {recentList.map((game) => (
                  <GameCard
                    key={game.id}
                    game={game}
                    highScore={highScores[game.id]}
                    onPress={() => openGame(game.id)}
                    compact
                  />
                ))}
              </ScrollView>
            </View>
          ) : null}

          {/* Dedicated 2-Player Party Arena */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <View style={styles.kidsTitleRow}>
                <Ionicons name="people" size={20} color={Colors.electricBlue} />
                <Text style={[Typography.sectionTitle, styles.sectionTitle, { color: palette.textPrimary }]}>
                  2-Player Party Arena
                </Text>
              </View>
              <Text style={[styles.seeAll, isDark && { color: '#38BDF8' }]} onPress={() => router.push('/(tabs)/games')}>
                See All
              </Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {twoPlayerGames.map((game) => (
                <GameCard
                  key={game.id}
                  game={game}
                  highScore={highScores[game.id]}
                  onPress={() => openGame(game.id)}
                  compact
                />
              ))}
            </ScrollView>
          </View>

          {/* Dedicated Kids & Brain Zone */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <View style={styles.kidsTitleRow}>
                <Ionicons name="school" size={20} color={Colors.mintDark} />
                <Text style={[Typography.sectionTitle, styles.sectionTitle, { color: palette.textPrimary }]}>
                  Kids & Brain Zone
                </Text>
              </View>
              <Text style={[styles.seeAll, isDark && { color: '#38BDF8' }]} onPress={() => router.push('/(tabs)/games')}>
                See All
              </Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {kidsGames.map((game) => (
                <GameCard
                  key={game.id}
                  game={game}
                  highScore={highScores[game.id]}
                  onPress={() => openGame(game.id)}
                  compact
                />
              ))}
            </ScrollView>
          </View>

          {/* Featured Games */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={[Typography.sectionTitle, styles.sectionTitle, { color: palette.textPrimary }]}>Featured Worlds</Text>
              <Text style={[styles.seeAll, isDark && { color: '#38BDF8' }]} onPress={() => router.push('/(tabs)/games')}>
                See All
              </Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {featuredGames.map((game) => (
                <GameCard
                  key={game.id}
                  game={game}
                  highScore={highScores[game.id]}
                  onPress={() => openGame(game.id)}
                  compact
                />
              ))}
            </ScrollView>
          </View>

          {/* Daily Challenge Snapshot */}
          {topChallenge ? (
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text style={[Typography.sectionTitle, styles.sectionTitle, { color: palette.textPrimary }]}>Daily Challenge</Text>
                <Text style={[styles.seeAll, isDark && { color: '#38BDF8' }]} onPress={() => router.push('/(tabs)/challenges')}>
                  All Quests
                </Text>
              </View>
              <View
                style={[
                  styles.glassCard,
                  Shadows.card,
                  isDark && { backgroundColor: palette.surface, borderColor: palette.borderSubtle },
                ]}
              >
                <View style={styles.challengeTop}>
                  <View style={styles.challengeIcon}>
                    <Ionicons name="flame" size={20} color={Colors.orange} />
                  </View>
                  <View style={styles.challengeMeta}>
                    <Text style={[Typography.cardTitle, styles.cardTitleLight, { color: palette.textPrimary }]}>
                      {topChallenge.title}
                    </Text>
                    <Text style={[styles.cardDesc, { color: palette.textSecondary }]}>{topChallenge.description}</Text>
                  </View>
                  <View style={styles.rewardTag}>
                    <Text style={styles.rewardTagText}>+{topChallenge.rewardCoins}</Text>
                  </View>
                </View>
                <View style={styles.progressRow}>
                  <AnimatedProgressBar
                    progress={topChallenge.currentCount / topChallenge.targetCount}
                    colors={[Colors.yellow, Colors.orange]}
                  />
                  <Text style={[styles.progressLabel, { color: palette.textPrimary }]}>
                    {topChallenge.currentCount}/{topChallenge.targetCount}
                  </Text>
                </View>
              </View>
            </View>
          ) : null}

          {/* Popular Games */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={[Typography.sectionTitle, styles.sectionTitle, { color: palette.textPrimary }]}>Popular Picks</Text>
            </View>
            {popularGames.map((game) => (
              <GameCard
                key={game.id}
                game={game}
                highScore={highScores[game.id]}
                onPress={() => openGame(game.id)}
              />
            ))}
          </View>

          {/* Achievement Highlight */}
          <View style={styles.section}>
            <View
              style={[
                styles.glassCard,
                Shadows.card,
                isDark && { backgroundColor: palette.surface, borderColor: palette.borderSubtle },
              ]}
            >
              <View style={styles.achieveRow}>
                <View style={styles.achieveIcon}>
                  <Ionicons name="ribbon" size={24} color={Colors.yellow} />
                </View>
                <View style={styles.achieveInfo}>
                  <Text style={[Typography.cardTitle, styles.cardTitleLight, { color: palette.textPrimary }]}>
                    {unlockedAchievements} / {achievements.length} Achievements
                  </Text>
                  <Text style={[styles.cardDesc, { color: palette.textSecondary }]}>
                    Earn PlayCoins and unlock cosmic cosmetics in Rewards!
                  </Text>
                </View>
                <BouncyButton
                  label="Rewards"
                  size="sm"
                  onPress={() => router.push('/(tabs)/rewards')}
                />
              </View>
            </View>
          </View>
        </ScrollView>
        </SafeAreaView>
      </AnimatedScreen>
    </UniverseBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: 110,
  },
  heroCard: {
    borderRadius: Radii.xl,
    padding: Spacing.xl,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: Colors.borderBright,
    marginBottom: Spacing.xl,
  },
  heroLeft: {
    flex: 1,
    paddingRight: Spacing.sm,
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: Colors.yellow,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
    gap: 4,
    marginBottom: Spacing.sm,
  },
  heroBadgeText: {
    ...Typography.badge,
    color: Colors.textDark,
  },
  heroTitle: {
    color: Colors.cardLight,
    fontSize: 27,
    lineHeight: 32,
  },
  heroSubtitle: {
    ...Typography.body,
    color: 'rgba(255, 255, 255, 0.9)',
    fontSize: 13,
    marginTop: 6,
    marginBottom: Spacing.md,
  },
  heroBtnWrap: {
    alignSelf: 'flex-start',
  },
  heroMascot: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarChip: {
    marginTop: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radii.pill,
    borderWidth: 1.5,
  },
  avatarChipText: {
    fontSize: 10,
    fontWeight: '800',
    color: Colors.textDark,
  },
  section: {
    marginBottom: Spacing.xl,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  kidsTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionTitle: {
    color: Colors.textPrimary,
  },
  seeAll: {
    ...Typography.caption,
    color: Colors.electricBlue,
    fontSize: 13,
  },
  glassCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.lg,
    padding: Spacing.lg,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
  },
  challengeTop: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  challengeIcon: {
    width: 40,
    height: 40,
    borderRadius: Radii.md,
    backgroundColor: '#FFF7ED',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.md,
  },
  challengeMeta: {
    flex: 1,
  },
  cardTitleLight: {
    color: Colors.textPrimary,
  },
  cardDesc: {
    ...Typography.body,
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  rewardTag: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  rewardTagText: {
    ...Typography.caption,
    color: '#B45309',
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  progressLabel: {
    ...Typography.caption,
    color: Colors.textSecondary,
    minWidth: 36,
    textAlign: 'right',
  },
  achieveRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  achieveIcon: {
    width: 44,
    height: 44,
    borderRadius: Radii.md,
    backgroundColor: 'rgba(255, 209, 46, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.md,
  },
  achieveInfo: {
    flex: 1,
    paddingRight: Spacing.sm,
  },
});
