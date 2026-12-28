import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dimensions, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
} from 'react-native-reanimated';
import { AnimatedProgressBar, UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

const ODD_PAIRS = [
  { main: '🐱', odd: '🐯' },
  { main: '🍎', odd: '🍅' },
  { main: '😄', odd: '😉' },
  { main: '🌞', odd: '🌻' },
  { main: '⚽', odd: '🏀' },
  { main: '🚗', odd: '🚕' },
  { main: '🐬', odd: '🐳' },
  { main: '🍓', odd: '🍒' },
];

const BOARD_W = Math.min(Dimensions.get('window').width - 40, 340);
const TOTAL_SEC = 35;

export const OddOneOutGame: React.FC = () => {
  const router = useRouter();
  const { highScores, recordGameResult } = useBlinzo();

  const [round, setRound] = useState(1);
  const [gridSize, setGridSize] = useState(4);
  const [oddIdx, setOddIdx] = useState(0);
  const [pairIdx, setPairIdx] = useState(0);
  const [timeLeft, setTimeLeft] = useState(TOTAL_SEC);
  const [score, setScore] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const boardScale = useSharedValue(1);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => () => stopTimer(), [stopTimer]);

  const setupRound = useCallback(
    (nextRound: number) => {
      const size = nextRound >= 5 ? 5 : 4;
      setRound(nextRound);
      setGridSize(size);
      setOddIdx(Math.floor(Math.random() * (size * size)));
      setPairIdx((p) => (p + 1 + Math.floor(Math.random() * (ODD_PAIRS.length - 1))) % ODD_PAIRS.length);
      boardScale.value = withSequence(
        withSpring(0.94, { damping: 14, stiffness: 300 }),
        withSpring(1, { damping: 12, stiffness: 260 })
      );
    },
    [boardScale]
  );

  const startTimer = useCallback(() => {
    stopTimer();
    timerRef.current = setInterval(() => {
      setTimeLeft((t) => (t <= 1 ? 0 : t - 1));
    }, 1000);
  }, [stopTimer]);

  useEffect(() => {
    if (timeLeft === 0 && !overlay.visible) {
      stopTimer();
      const coinsEarned = Math.max(10, Math.floor(score / 15));
      if (round >= 6) setShowConfetti(true);
      AudioService.playEffect(round >= 6 ? 'victory' : 'gameover');
      recordGameResult({
        gameId: 'oddOneOut',
        score,
        coinsEarned,
        won: round >= 6,
      });
      setOverlay({
        visible: true,
        mode: round >= 6 ? 'victory' : 'gameover',
        coinsEarned,
      });
    }
  }, [overlay.visible, recordGameResult, round, score, stopTimer, timeLeft]);

  useAppStatePause(() => {
    stopTimer();
    setOverlay({ visible: true, mode: 'paused' });
  }, !overlay.visible);

  const resetGame = (showIntro = false) => {
    stopTimer();
    setTimeLeft(TOTAL_SEC);
    setScore(0);
    setShowConfetti(false);
    setupRound(1);
    setOverlay({ visible: showIntro, mode: 'intro' });
    if (!showIntro) startTimer();
  };

  const handleTapCell = (idx: number) => {
    if (overlay.visible || timeLeft <= 0) return;

    if (idx === oddIdx) {
      AudioService.playEffect('coin');
      const nextScore = score + 20 + round * 5;
      setScore(nextScore);
      setTimeLeft((t) => Math.min(TOTAL_SEC, t + 1));
      setupRound(round + 1);
    } else {
      AudioService.playEffect('gameover');
      setTimeLeft((t) => Math.max(0, t - 2));
    }
  };

  const boardStyle = useAnimatedStyle(() => ({
    transform: [{ scale: boardScale.value }],
  }));

  const cellSize = Math.floor((BOARD_W - 24 - (gridSize - 1) * 6) / gridSize);
  const pair = ODD_PAIRS[pairIdx];

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Spot the Odd One"
          levelLabel={`ROUND ${round} • BEST ${Math.max(highScores.oddOneOut, score)}`}
          score={score}
          accentColor={Colors.coral}
          onPause={() => {
            stopTimer();
            setOverlay({ visible: true, mode: 'paused' });
          }}
          onRestart={() => resetGame(false)}
        />

        <View style={styles.timerWrap}>
          <Text style={styles.timerLabel}>
            Time Left: {timeLeft}s • Find the 1 different {pair.odd}!
          </Text>
          <AnimatedProgressBar
            progress={timeLeft / TOTAL_SEC}
            colors={timeLeft <= 8 ? [Colors.coral, Colors.orange] : [Colors.pink, Colors.orange]}
          />
        </View>

        <View style={styles.center}>
          <ConfettiBurst active={showConfetti} />
          <Animated.View style={[styles.board, Shadows.floating, boardStyle]}>
            {Array.from({ length: gridSize * gridSize }).map((_, idx) => (
              <Pressable
                key={idx}
                onPress={() => handleTapCell(idx)}
                style={[styles.cell, { width: cellSize, height: cellSize }]}
              >
                <Text style={{ fontSize: gridSize === 5 ? 24 : 30 }}>
                  {idx === oddIdx ? pair.odd : pair.main}
                </Text>
              </Pressable>
            ))}
          </Animated.View>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={
            overlay.mode === 'intro'
              ? 'Spot the Odd One'
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : overlay.mode === 'victory'
                  ? 'Eagle Eyes!'
                  : 'Time’s Up!'
          }
          subtitle={
            overlay.mode === 'intro'
              ? 'Spot and tap the ONE different emoji hiding in the grid! Each find adds +1 bonus second.'
              : overlay.mode === 'paused'
                ? 'Rest your eyes and jump back in!'
                : `Sharp vision! You reached Round ${round} with ${score} points.`
          }
          score={overlay.mode === 'victory' || overlay.mode === 'gameover' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          stars={overlay.mode === 'victory' ? 3 : undefined}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Start Spotting'
              : overlay.mode === 'paused'
                ? 'Resume'
                : 'Play Again'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro' || overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
              startTimer();
            } else {
              resetGame(false);
            }
          }}
          secondaryLabel={overlay.mode === 'paused' ? 'Restart' : undefined}
          onSecondary={overlay.mode === 'paused' ? () => resetGame(false) : undefined}
          tertiaryLabel={overlay.mode !== 'intro' ? 'Back to Hub' : undefined}
          onTertiary={overlay.mode !== 'intro' ? () => router.back() : undefined}
        />
      </SafeAreaView>
    </UniverseBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  timerWrap: {
    paddingHorizontal: Spacing.lg,
    gap: 6,
  },
  timerLabel: {
    ...Typography.caption,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  board: {
    width: BOARD_W,
    backgroundColor: '#FFFFFF',
    borderRadius: Radii.xl,
    padding: 12,
    borderWidth: 2.5,
    borderColor: Colors.borderSubtle,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    justifyContent: 'center',
  },
  cell: {
    borderRadius: Radii.md,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.2,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
