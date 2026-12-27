import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dimensions, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

const CARD_EMOJIS = ['🚀', '🦁', '🌈', '🍕', '🎸', '🦋', '⚡', '🏆', '🐬', '🍓'];

interface MemoryLevel {
  id: number;
  name: string;
  cols: number;
  pairs: number;
  baseCoins: number;
}

const MEMORY_LEVELS: MemoryLevel[] = [
  { id: 1, name: 'Warm Up (12)', cols: 3, pairs: 6, baseCoins: 25 },
  { id: 2, name: 'Brain Grid (16)', cols: 4, pairs: 8, baseCoins: 35 },
  { id: 3, name: 'Genius Grid (20)', cols: 4, pairs: 10, baseCoins: 50 },
];

interface CardItem {
  id: number;
  emoji: string;
  flipped: boolean;
  matched: boolean;
}

function buildDeck(pairs: number): CardItem[] {
  const chosen = CARD_EMOJIS.slice(0, pairs);
  const raw = [...chosen, ...chosen];
  for (let i = raw.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [raw[i], raw[j]] = [raw[j], raw[i]];
  }
  return raw.map((emoji, idx) => ({
    id: idx,
    emoji,
    flipped: false,
    matched: false,
  }));
}

interface FlipCardProps {
  card: CardItem;
  size: number;
  onPress: () => void;
}

const FlipCard3D: React.FC<FlipCardProps> = ({ card, size, onPress }) => {
  const spin = useSharedValue(card.flipped || card.matched ? 180 : 0);

  useEffect(() => {
    spin.value = withSpring(card.flipped || card.matched ? 180 : 0, {
      damping: 14,
      stiffness: 240,
    });
  }, [card.flipped, card.matched, spin]);

  const frontStyle = useAnimatedStyle(() => ({
    transform: [{ perspective: 800 }, { rotateY: `${spin.value}deg` }],
    opacity: interpolate(spin.value, [89, 90], [1, 0]),
  }));

  const backStyle = useAnimatedStyle(() => ({
    transform: [{ perspective: 800 }, { rotateY: `${spin.value - 180}deg` }],
    opacity: interpolate(spin.value, [89, 90], [0, 1]),
  }));

  return (
    <Pressable onPress={onPress} style={{ width: size, height: size }}>
      {/* Covered Card Front */}
      <Animated.View style={[styles.cardFace, styles.cardHidden, Shadows.button, frontStyle]}>
        <Ionicons name="help" size={26} color="#FFFFFF" />
      </Animated.View>

      {/* Revealed Emoji Card Back */}
      <Animated.View
        style={[
          styles.cardFace,
          styles.cardShown,
          card.matched ? styles.cardMatched : null,
          Shadows.button,
          backStyle,
        ]}
      >
        <Text style={styles.cardEmoji}>{card.emoji}</Text>
      </Animated.View>
    </Pressable>
  );
};

export const MemoryMatchGame: React.FC = () => {
  const router = useRouter();
  const { gameProgress, highScores, recordGameResult } = useBlinzo();
  const unlocked = Math.min(MEMORY_LEVELS.length, gameProgress.memoryMatch.unlockedLevel);

  const [levelIdx, setLevelIdx] = useState(() => Math.max(0, unlocked - 1));
  const level = MEMORY_LEVELS[levelIdx] ?? MEMORY_LEVELS[0];

  const [cards, setCards] = useState<CardItem[]>(() => buildDeck(level.pairs));
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const [score, setScore] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const lockRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const loadLevel = useCallback((idx: number, showIntro = false) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    lockRef.current = false;
    const lvl = MEMORY_LEVELS[idx] ?? MEMORY_LEVELS[0];
    setLevelIdx(idx);
    setCards(buildDeck(lvl.pairs));
    setSelectedIds([]);
    setMoves(0);
    setShowConfetti(false);
    setOverlay({ visible: showIntro, mode: 'intro' });
  }, []);

  const handleCardPress = (cardId: number) => {
    if (overlay.visible || lockRef.current) return;
    const target = cards.find((c) => c.id === cardId);
    if (!target || target.flipped || target.matched) return;

    AudioService.playEffect('tap');
    const nextCards = cards.map((c) => (c.id === cardId ? { ...c, flipped: true } : c));
    setCards(nextCards);

    const nextSelected = [...selectedIds, cardId];
    setSelectedIds(nextSelected);

    if (nextSelected.length === 2) {
      lockRef.current = true;
      const nextMoves = moves + 1;
      setMoves(nextMoves);

      const [firstId, secondId] = nextSelected;
      const first = nextCards.find((c) => c.id === firstId)!;
      const second = nextCards.find((c) => c.id === secondId)!;

      if (first.emoji === second.emoji) {
        AudioService.playEffect('coin');
        const matchedCards = nextCards.map((c) =>
          c.id === firstId || c.id === secondId ? { ...c, matched: true } : c
        );
        setCards(matchedCards);
        setSelectedIds([]);
        lockRef.current = false;

        const nextScore = score + 30;
        setScore(nextScore);

        if (matchedCards.every((c) => c.matched)) {
          const efficiencyBonus = Math.max(20, (level.pairs * 3 - nextMoves) * 15);
          const finalScore = nextScore + efficiencyBonus;
          setScore(finalScore);
          setShowConfetti(true);
          AudioService.playEffect('victory');
          recordGameResult({
            gameId: 'memoryMatch',
            score: finalScore,
            coinsEarned: level.baseCoins,
            levelCompleted: level.id,
            won: true,
          });
          timerRef.current = setTimeout(() => {
            setOverlay({
              visible: true,
              mode: 'victory',
              coinsEarned: level.baseCoins,
            });
          }, 420);
        }
      } else {
        timerRef.current = setTimeout(() => {
          setCards((curr) =>
            curr.map((c) =>
              c.id === firstId || c.id === secondId ? { ...c, flipped: false } : c
            )
          );
          setSelectedIds([]);
          lockRef.current = false;
        }, 650);
      }
    }
  };

  const gridWidth = Math.min(Dimensions.get('window').width - 36, 350);
  const gap = 8;
  const cardSize = Math.floor((gridWidth - gap * (level.cols - 1)) / level.cols);
  const matchedCount = cards.filter((c) => c.matched).length / 2;
  const hasNext = levelIdx < MEMORY_LEVELS.length - 1;

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Brainy Pairs"
          levelLabel={`LVL ${level.id} • ${level.name}`}
          score={score}
          accentColor={Colors.pink}
          onPause={() => setOverlay({ visible: true, mode: 'paused' })}
          onRestart={() => loadLevel(levelIdx, false)}
        />

        <View style={styles.statsBar}>
          <View style={styles.statPill}>
            <Text style={styles.statText}>
              Pairs: {matchedCount} / {level.pairs}
            </Text>
          </View>
          <View style={styles.statPill}>
            <Text style={styles.statText}>Moves: {moves}</Text>
          </View>
          <View style={styles.statPill}>
            <Text style={[styles.statText, { color: '#D97706' }]}>
              Best: {Math.max(highScores.memoryMatch ?? 0, score)}
            </Text>
          </View>
        </View>

        <View style={styles.center}>
          <ConfettiBurst active={showConfetti} />
          <View style={[styles.grid, { width: gridWidth, gap }]}>
            {cards.map((card) => (
              <FlipCard3D
                key={card.id}
                card={card}
                size={cardSize}
                onPress={() => handleCardPress(card.id)}
              />
            ))}
          </View>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={
            overlay.mode === 'intro'
              ? 'Brainy Pairs'
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : 'Memory Master!'
          }
          subtitle={
            overlay.mode === 'intro'
              ? 'Flip two 3D cards at a time to find matching pairs! Remember where each icon hides to finish in fewer moves.'
              : overlay.mode === 'paused'
                ? 'Resume matching pairs!'
                : `Sharp memory! You cleared "${level.name}" in ${moves} moves.`
          }
          score={overlay.mode === 'victory' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          stars={overlay.mode === 'victory' ? 3 : undefined}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Start Flipping'
              : overlay.mode === 'paused'
                ? 'Resume'
                : hasNext
                  ? 'Next Grid'
                  : 'Play Again'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro' || overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
            } else {
              loadLevel(hasNext ? levelIdx + 1 : 0, false);
            }
          }}
          secondaryLabel={
            overlay.mode === 'paused' || overlay.mode === 'victory' ? 'Replay Grid' : undefined
          }
          onSecondary={
            overlay.mode === 'paused' || overlay.mode === 'victory'
              ? () => loadLevel(levelIdx, false)
              : undefined
          }
          tertiaryLabel={overlay.mode !== 'intro' ? 'Back to Hub' : undefined}
          onTertiary={overlay.mode !== 'intro' ? () => router.back() : undefined}
        />
      </SafeAreaView>
    </UniverseBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  statsBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.sm,
  },
  statPill: {
    backgroundColor: Colors.surface,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
  },
  statText: {
    ...Typography.caption,
    color: Colors.textPrimary,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  cardFace: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    backfaceVisibility: 'hidden',
  },
  cardHidden: {
    backgroundColor: Colors.electricBlue,
    borderBottomWidth: 4,
    borderBottomColor: '#1D4ED8',
  },
  cardShown: {
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: Colors.borderSubtle,
    borderBottomWidth: 4,
    borderBottomColor: '#CBD5E1',
  },
  cardMatched: {
    backgroundColor: '#D1FAE5',
    borderColor: Colors.mint,
  },
  cardEmoji: {
    fontSize: 30,
  },
});
