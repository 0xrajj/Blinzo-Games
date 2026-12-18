import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { BouncyButton, UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

interface WordPuzzle {
  word: string;
  emoji: string;
  hint: string;
}

const WORD_PUZZLES: WordPuzzle[] = [
  { word: 'DOG', emoji: '🐶', hint: 'Friendly barking pet' },
  { word: 'STAR', emoji: '⭐', hint: 'Shines bright in the sky' },
  { word: 'FROG', emoji: '🐸', hint: 'Green hopper by the pond' },
  { word: 'CAKE', emoji: '🎂', hint: 'Sweet birthday treat' },
  { word: 'LION', emoji: '🦁', hint: 'King of the jungle' },
  { word: 'APPLE', emoji: '🍎', hint: 'Crunchy red fruit' },
  { word: 'ROBOT', emoji: '🤖', hint: 'Beep boop helper!' },
  { word: 'PLANET', emoji: '🪐', hint: 'Spins in outer space' },
];

function scrambleWord(word: string): Array<{ id: number; char: string; used: boolean }> {
  const chars = word.split('');
  for (let i = chars.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  if (chars.join('') === word && chars.length > 1) {
    [chars[0], chars[1]] = [chars[1], chars[0]];
  }
  return chars.map((char, id) => ({ id, char, used: false }));
}

export const WordScrambleGame: React.FC = () => {
  const router = useRouter();
  const { recordGameResult } = useBlinzo();

  const [puzzleIdx, setPuzzleIdx] = useState(0);
  const puzzle = WORD_PUZZLES[puzzleIdx] ?? WORD_PUZZLES[0];

  const [pool, setPool] = useState(() => scrambleWord(puzzle.word));
  const [pickedIds, setPickedIds] = useState<number[]>([]);
  const [score, setScore] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const cardShake = useSharedValue(0);
  const cardScale = useSharedValue(1);

  const loadPuzzle = (idx: number, showIntro = false) => {
    const p = WORD_PUZZLES[idx] ?? WORD_PUZZLES[0];
    setPuzzleIdx(idx);
    setPool(scrambleWord(p.word));
    setPickedIds([]);
    setShowConfetti(false);
    setOverlay({ visible: showIntro, mode: 'intro' });
  };

  const handlePickLetter = (id: number) => {
    if (overlay.visible) return;
    const tile = pool.find((t) => t.id === id);
    if (!tile || tile.used) return;

    AudioService.playEffect('tap');
    const nextPool = pool.map((t) => (t.id === id ? { ...t, used: true } : t));
    const nextPicked = [...pickedIds, id];
    setPool(nextPool);
    setPickedIds(nextPicked);

    if (nextPicked.length === puzzle.word.length) {
      const spelled = nextPicked
        .map((pid) => nextPool.find((t) => t.id === pid)?.char ?? '')
        .join('');

      if (spelled === puzzle.word) {
        const nextScore = score + puzzle.word.length * 20;
        setScore(nextScore);
        setShowConfetti(true);
        AudioService.playEffect('victory');
        cardScale.value = withSequence(
          withSpring(1.08, { damping: 10, stiffness: 300 }),
          withSpring(1, { damping: 12, stiffness: 250 })
        );

        const isLast = puzzleIdx >= WORD_PUZZLES.length - 1;
        recordGameResult({
          gameId: 'wordScramble',
          score: nextScore,
          coinsEarned: 20,
          levelCompleted: puzzleIdx + 1,
          won: isLast,
        });

        setTimeout(() => {
          setOverlay({
            visible: true,
            mode: 'victory',
            coinsEarned: 20,
          });
        }, 420);
      } else {
        AudioService.playEffect('gameover');
        cardShake.value = withSequence(
          withTiming(-10, { duration: 50 }),
          withTiming(10, { duration: 50 }),
          withSpring(0, { damping: 14, stiffness: 300 })
        );
        setTimeout(() => {
          setPool((curr) => curr.map((t) => ({ ...t, used: false })));
          setPickedIds([]);
        }, 350);
      }
    }
  };

  const handleClear = () => {
    AudioService.playEffect('tap');
    setPool((curr) => curr.map((t) => ({ ...t, used: false })));
    setPickedIds([]);
  };

  const cardAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: cardScale.value }, { translateX: cardShake.value }],
  }));

  const hasNext = puzzleIdx < WORD_PUZZLES.length - 1;

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Word Scramble"
          levelLabel={`WORD ${puzzleIdx + 1} / ${WORD_PUZZLES.length}`}
          score={score}
          accentColor={Colors.mintDark}
          onPause={() => setOverlay({ visible: true, mode: 'paused' })}
          onRestart={() => loadPuzzle(puzzleIdx, false)}
        />

        <View style={styles.center}>
          <ConfettiBurst active={showConfetti} />

          <Animated.View style={[styles.clueCard, Shadows.floating, cardAnimStyle]}>
            <Text style={styles.clueEmoji}>{puzzle.emoji}</Text>
            <Text style={styles.clueHint}>{puzzle.hint}</Text>

            {/* Answer Slots */}
            <View style={styles.slotsRow}>
              {puzzle.word.split('').map((_, idx) => {
                const pid = pickedIds[idx];
                const char =
                  pid !== undefined ? pool.find((t) => t.id === pid)?.char ?? '' : '';
                return (
                  <View key={idx} style={[styles.slot, char ? styles.slotFilled : null]}>
                    <Text style={styles.slotText}>{char}</Text>
                  </View>
                );
              })}
            </View>
          </Animated.View>

          {/* Letter Pool */}
          <View style={styles.poolRow}>
            {pool.map((tile) => (
              <Pressable
                key={tile.id}
                disabled={tile.used}
                onPress={() => handlePickLetter(tile.id)}
                style={[
                  styles.letterBtn,
                  Shadows.button,
                  tile.used ? styles.letterBtnUsed : null,
                ]}
              >
                <Text style={styles.letterText}>{tile.char}</Text>
              </Pressable>
            ))}
          </View>

          <BouncyButton
            label="Clear Letters"
            size="sm"
            colors={['#FFFFFF', '#F1F5F9']}
            lipColor="#CBD5E1"
            textColor={Colors.textPrimary}
            onPress={handleClear}
          />
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={
            overlay.mode === 'intro'
              ? 'Word Scramble'
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : 'Word Spelled!'
          }
          subtitle={
            overlay.mode === 'intro'
              ? 'Look at the emoji picture clue and tap the scrambled letter tiles in order to spell the word!'
              : overlay.mode === 'paused'
                ? 'Take a quick break!'
                : `Awesome spelling! "${puzzle.word}" is right!`
          }
          score={overlay.mode === 'victory' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          stars={overlay.mode === 'victory' ? 3 : undefined}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Start Spelling'
              : overlay.mode === 'paused'
                ? 'Resume'
                : hasNext
                  ? 'Next Word'
                  : 'Play Again'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro' || overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
            } else {
              loadPuzzle(hasNext ? puzzleIdx + 1 : 0, false);
            }
          }}
          secondaryLabel={overlay.mode === 'paused' ? 'Restart' : undefined}
          onSecondary={overlay.mode === 'paused' ? () => loadPuzzle(puzzleIdx, false) : undefined}
          tertiaryLabel={overlay.mode !== 'intro' ? 'Back to Hub' : undefined}
          onTertiary={overlay.mode !== 'intro' ? () => router.back() : undefined}
        />
      </SafeAreaView>
    </UniverseBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
  },
  clueCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: Radii.xl,
    padding: Spacing.xl,
    alignItems: 'center',
    borderWidth: 2.5,
    borderColor: Colors.borderSubtle,
    marginBottom: Spacing.xxl,
  },
  clueEmoji: {
    fontSize: 64,
  },
  clueHint: {
    ...Typography.body,
    color: Colors.textSecondary,
    marginTop: Spacing.xs,
    marginBottom: Spacing.lg,
  },
  slotsRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  slot: {
    width: 44,
    height: 50,
    borderRadius: Radii.md,
    backgroundColor: '#F1F5F9',
    borderWidth: 2,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotFilled: {
    backgroundColor: '#FEF3C7',
    borderColor: Colors.yellow,
  },
  slotText: {
    fontSize: 22,
    fontWeight: '900',
    color: Colors.textPrimary,
  },
  poolRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 10,
    marginBottom: Spacing.xl,
  },
  letterBtn: {
    width: 52,
    height: 56,
    borderRadius: Radii.md,
    backgroundColor: Colors.mint,
    borderBottomWidth: 4,
    borderBottomColor: Colors.mintDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  letterBtnUsed: {
    opacity: 0.28,
  },
  letterText: {
    fontSize: 24,
    fontWeight: '900',
    color: '#FFFFFF',
  },
});
