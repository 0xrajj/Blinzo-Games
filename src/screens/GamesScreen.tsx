import React, { ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AnimatedScreen, BouncyButton, GameCard, BlinzoHeader, UniverseBackground } from '@/components';
import { useBlinzo } from '@/context/BlinzoContext';
import { GAMES_BY_ID, GAMES_REGISTRY } from '@/games/registry';
import { AudioService } from '@/services/audio/audioService';
import { Colors, DarkColors, Radii, Shadows, Spacing, Typography } from '@/theme';
import { GameCategory, GameDefinition, GameId } from '@/types';

type FilterOption = 'All' | '2-Player' | 'Kids & Brain' | GameCategory;

const CATEGORIES: FilterOption[] = [
  'All',
  '2-Player',
  'Kids & Brain',
  'Puzzle',
  'Arcade',
  'Reflex',
  '3D Action',
];

export const GamesScreen: React.FC = () => {
  const router = useRouter();
  const navigation = useNavigation();
  const listRef = useRef<ComponentRef<typeof FlatList<GameDefinition>>>(null);
  const lastScrollYRef = useRef(0);
  const { highScores, isDark, requestLaunchGame, markGameOpened } = useBlinzo();
  const palette = isDark ? DarkColors : Colors;
  const [selectedCategory, setSelectedCategory] = useState<FilterOption>('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Scroll to top when re-tapping the active Games tab
  useEffect(() => {
    const unsubscribe = (
      navigation as unknown as {
        addListener?: (event: string, cb: () => void) => () => void;
      }
    )?.addListener?.('tabPress', () => {
      listRef.current?.scrollToOffset({ offset: 0, animated: true });
    });
    return () => {
      unsubscribe?.();
    };
  }, [navigation]);

  // Preserve exact scroll position when returning from a game
  useFocusEffect(
    useCallback(() => {
      const y = lastScrollYRef.current;
      if (y > 0) {
        requestAnimationFrame(() => {
          listRef.current?.scrollToOffset({ offset: y, animated: false });
        });
      }
    }, [])
  );

  const handleScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    lastScrollYRef.current = e.nativeEvent.contentOffset.y;
  }, []);

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return GAMES_REGISTRY.filter((g) => {
      const matchesCat =
        selectedCategory === 'All' ||
        (selectedCategory === '2-Player'
          ? !!g.isTwoPlayer
          : selectedCategory === 'Kids & Brain'
            ? !!g.isKids
            : g.category === selectedCategory);
      const matchesSearch = q.length === 0 || g.title.toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });
  }, [searchQuery, selectedCategory]);

  const handleSelectCategory = (cat: FilterOption) => {
    AudioService.playEffect('tap');
    setSelectedCategory(cat);
  };

  const openGame = useCallback(
    (gameId: GameId) => {
      if (GAMES_BY_ID[gameId]?.isTwoPlayer) {
        requestLaunchGame(gameId);
      } else {
        markGameOpened(gameId);
        router.push(`/game/${gameId}`);
      }
    },
    [markGameOpened, requestLaunchGame, router]
  );

  const renderGameCard = useCallback(
    ({ item }: { item: GameDefinition }) => (
      <GameCard
        game={item}
        highScore={highScores[item.id]}
        onSelect={openGame}
      />
    ),
    [highScores, openGame]
  );

  const keyExtractor = useCallback((item: GameDefinition) => item.id, []);

  return (
    <UniverseBackground>
      <AnimatedScreen>
        <SafeAreaView style={styles.safeArea} edges={['top']}>
        <BlinzoHeader
          title="All Games"
          subtitle={`${GAMES_REGISTRY.length} Handcrafted Mini-Games`}
        />

        {/* Search Input Bar */}
        <View style={styles.searchOuter}>
          <View
            style={[
              styles.searchBox,
              Shadows.button,
              isDark && { backgroundColor: palette.surface, borderColor: palette.borderSubtle },
            ]}
          >
            <Ionicons name="search" size={18} color={palette.textMuted} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search games by name (e.g. Chess, Math)..."
              placeholderTextColor={palette.textMuted}
              style={[styles.searchInput, { color: palette.textPrimary }]}
              returnKeyType="search"
              autoCorrect={false}
              maxLength={64}
            />
            {searchQuery.length > 0 ? (
              <Pressable
                onPress={() => {
                  AudioService.playEffect('tap');
                  setSearchQuery('');
                }}
                hitSlop={8}
              >
                <Ionicons name="close-circle" size={19} color={palette.textMuted} />
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* Category Filter Pills */}
        <View style={styles.filterWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterScroll}
          >
            {CATEGORIES.map((category) => {
              const active = category === selectedCategory;
              return (
                <Pressable
                  key={category}
                  onPress={() => handleSelectCategory(category)}
                  style={[
                    styles.filterPill,
                    isDark && !active && { backgroundColor: palette.surface, borderColor: palette.borderSubtle },
                    active ? styles.filterPillActive : null,
                  ]}
                >
                  <Text
                    style={[
                      styles.filterText,
                      isDark && !active && { color: palette.textSecondary },
                      active ? styles.filterTextActive : null,
                    ]}
                  >
                    {category}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* Live Total Games Count Bar */}
        <View style={styles.countBar}>
          <View
            style={[
              styles.countPill,
              isDark && {
                backgroundColor: palette.surface,
                borderColor: palette.borderSubtle,
              },
            ]}
          >
            <Ionicons name="game-controller" size={14} color={isDark ? '#38BDF8' : Colors.electricBlue} />
            <Text style={[styles.countText, { color: palette.textPrimary }]}>
              {selectedCategory === 'All' && searchQuery.trim().length === 0
                ? `${GAMES_REGISTRY.length} Total Games`
                : `Showing ${filteredGames.length} of ${GAMES_REGISTRY.length} Games`}
            </Text>
          </View>
          {(selectedCategory !== 'All' || searchQuery.trim().length > 0) && (
            <Pressable
              onPress={() => {
                AudioService.playEffect('tap');
                setSearchQuery('');
                setSelectedCategory('All');
              }}
              hitSlop={6}
            >
              <Text style={styles.resetFilterText}>Reset</Text>
            </Pressable>
          )}
        </View>

        <FlatList
          ref={listRef}
          data={filteredGames}
          renderItem={renderGameCard}
          keyExtractor={keyExtractor}
          onScroll={handleScroll}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={7}
          maxToRenderPerBatch={6}
          windowSize={5}
          removeClippedSubviews={Platform.OS === 'android'}
          ListEmptyComponent={
            <View
              style={[
                styles.emptyCard,
                Shadows.card,
                isDark && { backgroundColor: palette.surface, borderColor: palette.borderSubtle },
              ]}
            >
              <Ionicons name="search-outline" size={34} color={Colors.electricBlue} />
              <Text style={[Typography.cardTitle, styles.emptyTitle, { color: palette.textPrimary }]}>
                No Games Found
              </Text>
              <Text style={[styles.emptyDesc, { color: palette.textSecondary }]}>
                No games matched “{searchQuery}”. Try another word or reset filters.
              </Text>
              <BouncyButton
                label="Show All Games"
                size="sm"
                onPress={() => {
                  setSearchQuery('');
                  setSelectedCategory('All');
                }}
              />
            </View>
          }
        />
        </SafeAreaView>
      </AnimatedScreen>
    </UniverseBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  searchOuter: {
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.sm,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: Radii.pill,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    ...Typography.body,
    color: Colors.textPrimary,
    paddingVertical: 0,
  },
  filterWrap: {
    marginBottom: Spacing.sm,
  },
  countBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.sm,
  },
  countPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(37,99,235,0.09)',
    borderWidth: 1,
    borderColor: 'rgba(37,99,235,0.2)',
  },
  countText: {
    ...Typography.badge,
    fontSize: 12,
  },
  resetFilterText: {
    ...Typography.badge,
    fontSize: 12,
    color: Colors.electricBlue,
  },
  filterScroll: {
    paddingHorizontal: Spacing.lg,
    gap: Spacing.sm,
  },
  filterPill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surface,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
  },
  filterPillActive: {
    backgroundColor: Colors.electricBlue,
    borderColor: Colors.electricBlue,
  },
  filterText: {
    ...Typography.caption,
    color: Colors.textSecondary,
    fontSize: 13,
  },
  filterTextActive: {
    color: Colors.cardLight,
  },
  listContent: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: 110,
  },
  emptyCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    padding: Spacing.xxl,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
    marginTop: Spacing.lg,
    gap: Spacing.sm,
  },
  emptyTitle: {
    color: Colors.textPrimary,
  },
  emptyDesc: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginBottom: Spacing.xs,
  },
});
