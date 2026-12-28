import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { AnimatedProgressBar, BouncyButton, UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { useTimeoutRegistry } from '@/hooks/useTimeoutRegistry';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

interface MathQuestion {
  prompt: string;
  answer: number;
  choices: number[];
}

const TOTAL_SECONDS = 45;

function generateQuestion(solvedCount: number): MathQuestion {
  const tier = solvedCount < 5 ? 1 : solvedCount < 12 ? 2 : 3;
  let a = 0;
  let b = 0;
  let op = '+';
  let answer = 0;

  if (tier === 1) {
    a = 1 + Math.floor(Math.random() * 9);
    b = 1 + Math.floor(Math.random() * 9);
    if (Math.random() < 0.45) {
      op = '-';
      if (a < b) [a, b] = [b, a];
      answer = a - b;
    } else {
      answer = a + b;
    }
  } else if (tier === 2) {
    const roll = Math.random();
    if (roll < 0.35) {
      op = '×';
      a = 2 + Math.floor(Math.random() * 7);
      b = 2 + Math.floor(Math.random() * 7);
      answer = a * b;
    } else if (roll < 0.68) {
      op = '+';
      a = 10 + Math.floor(Math.random() * 25);
      b = 5 + Math.floor(Math.random() * 19);
      answer = a + b;
    } else {
      op = '-';
      a = 15 + Math.floor(Math.random() * 25);
      b = 4 + Math.floor(Math.random() * 14);
      answer = a - b;
    }
  } else {
    const roll = Math.random();
    if (roll < 0.45) {
      op = '×';
      a = 3 + Math.floor(Math.random() * 10);
      b = 3 + Math.floor(Math.random() * 9);
      answer = a * b;
    } else if (roll < 0.75) {
      op = '÷';
      b = 2 + Math.floor(Math.random() * 8);
      answer = 2 + Math.floor(Math.random() * 10);
      a = b * answer;
    } else {
      op = '+';
      a = 20 + Math.floor(Math.random() * 45);
      b = 15 + Math.floor(Math.random() * 35);
      answer = a + b;
    }
  }

  const set = new Set<number>([answer]);
  while (set.size < 4) {
    const offset = (Math.random() < 0.5 ? -1 : 1) * (1 + Math.floor(Math.random() * 6));
    const cand = Math.max(0, answer + offset);
    set.add(cand);
  }
  const choices = Array.from(set).sort(() => Math.random() - 0.5);

  return { prompt: `${a} ${op} ${b} = ?`, answer, choices };
}

const CHOICE_COLORS: ReadonlyArray<readonly [string, string]> = [
  ['#0EA5E9', '#2563EB'],
  ['#10B981', '#059669'],
  ['#F59E0B', '#D97706'],
  ['#F43F5E', '#E11D48'],
];

const CHOICE_LIPS = ['#1D4ED8', '#047857', '#B45309', '#BE123C'];

export const MathSprintGame: React.FC = () => {
  const router = useRouter();
  const { highScores, recordGameResult } = useBlinzo();

  const [question, setQuestion] = useState<MathQuestion>(() => generateQuestion(0));
  const [timeLeft, setTimeLeft] = useState(TOTAL_SECONDS);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [solved, setSolved] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const cardScale = useSharedValue(1);
  const cardShake = useSharedValue(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const { scheduleTimeout, clearAllTimeouts } = useTimeoutRegistry();

  const stopTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => () => stopTimer(), [stopTimer]);

  const finishGame = useCallback(
    (finalScore: number, totalSolved: number) => {
      stopTimer();
      const coinsEarned = Math.max(10, Math.floor(finalScore / 15));
      if (totalSolved >= 8) setShowConfetti(true);
      AudioService.playEffect(totalSolved >= 8 ? 'victory' : 'gameover');
      recordGameResult({
        gameId: 'mathSprint',
        score: finalScore,
        coinsEarned,
        won: totalSolved >= 8,
      });
      setOverlay({
        visible: true,
        mode: totalSolved >= 8 ? 'victory' : 'gameover',
        coinsEarned,
      });
    },
    [recordGameResult, stopTimer]
  );

  const startTimer = useCallback(() => {
    stopTimer();
    timerRef.current = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          stopTimer();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }, [stopTimer]);

  useEffect(() => {
    if (timeLeft === 0 && !overlay.visible) {
      finishGame(score, solved);
    }
  }, [finishGame, overlay.visible, score, solved, timeLeft]);

  useAppStatePause(() => {
    stopTimer();
    clearAllTimeouts();
    setOverlay({ visible: true, mode: 'paused' });
  }, !overlay.visible);

  const resetGame = (showIntro = false) => {
    stopTimer();
    clearAllTimeouts();
    setQuestion(generateQuestion(0));
    setTimeLeft(TOTAL_SECONDS);
    setScore(0);
    setStreak(0);
    setSolved(0);
    setShowConfetti(false);
    setOverlay({ visible: showIntro, mode: 'intro' });
    if (!showIntro) startTimer();
  };

  const handleAnswer = (choice: number) => {
    if (overlay.visible || timeLeft <= 0) return;

    if (choice === question.answer) {
      const nextStreak = streak + 1;
      const nextSolved = solved + 1;
      const pts = 15 + Math.min(25, nextStreak * 5);
      const nextScore = score + pts;

      setStreak(nextStreak);
      setSolved(nextSolved);
      setScore(nextScore);

      if (nextStreak % 3 === 0) {
        setTimeLeft((t) => Math.min(TOTAL_SECONDS, t + 2));
        setShowConfetti(true);
        scheduleTimeout(() => setShowConfetti(false), 600);
      }

      AudioService.playEffect('coin');
      cardScale.value = withSequence(
        withSpring(1.08, { damping: 10, stiffness: 320 }),
        withSpring(1, { damping: 12, stiffness: 260 })
      );
      setQuestion(generateQuestion(nextSolved));
    } else {
      setStreak(0);
      AudioService.playEffect('gameover');
      cardShake.value = withSequence(
        withTiming(-10, { duration: 50 }),
        withTiming(10, { duration: 50 }),
        withTiming(-6, { duration: 50 }),
        withSpring(0, { damping: 14, stiffness: 300 })
      );
    }
  };

  const cardAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: cardScale.value }, { translateX: cardShake.value }],
  }));

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Math Mania"
          levelLabel={`BEST ${Math.max(highScores.mathSprint, score)}`}
          score={score}
          accentColor={Colors.mintDark}
          onPause={() => {
            stopTimer();
            setOverlay({ visible: true, mode: 'paused' });
          }}
          onRestart={() => resetGame(false)}
        />

        {/* Timer & Streak Card */}
        <View style={[styles.timerCard, Shadows.card]}>
          <View style={styles.timerRow}>
            <View style={styles.timePill}>
              <Ionicons name="time" size={16} color={timeLeft <= 10 ? Colors.coral : Colors.electricBlue} />
              <Text style={[styles.timeText, timeLeft <= 10 ? { color: Colors.coral } : null]}>
                {timeLeft}s
              </Text>
            </View>
            <View style={styles.streakPill}>
              <Ionicons name="flame" size={16} color={Colors.orange} />
              <Text style={styles.streakText}>Streak x{streak}</Text>
            </View>
          </View>
          <AnimatedProgressBar
            progress={timeLeft / TOTAL_SECONDS}
            colors={timeLeft <= 10 ? [Colors.coral, Colors.orange] : [Colors.mint, Colors.cyan]}
            height={10}
          />
        </View>

        <View style={styles.center}>
          <ConfettiBurst active={showConfetti} />

          {/* Animated Question Card */}
          <Animated.View style={[styles.questionCard, Shadows.floating, cardAnimStyle]}>
            <Text style={styles.qBadge}>SOLVED: {solved}</Text>
            <Text style={styles.questionText}>{question.prompt}</Text>
          </Animated.View>

          {/* 2x2 Bouncy Answer Grid */}
          <View style={styles.grid}>
            {question.choices.map((val, idx) => (
              <View key={`${question.prompt}-${val}-${idx}`} style={styles.choiceWrap}>
                <BouncyButton
                  label={`${val}`}
                  size="lg"
                  colors={CHOICE_COLORS[idx % CHOICE_COLORS.length]}
                  lipColor={CHOICE_LIPS[idx % CHOICE_LIPS.length]}
                  onPress={() => handleAnswer(val)}
                />
              </View>
            ))}
          </View>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={
            overlay.mode === 'intro'
              ? 'Math Mania'
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : overlay.mode === 'victory'
                  ? 'Math Genius!'
                  : 'Time’s Up!'
          }
          subtitle={
            overlay.mode === 'intro'
              ? 'Solve as many colorful math puzzles as you can in 45 seconds! Every 3-streak adds +2 bonus seconds.'
              : overlay.mode === 'paused'
                ? 'Take a breather and jump back into the equations.'
                : `Awesome brain boost! You solved ${solved} equations.`
          }
          score={overlay.mode === 'victory' || overlay.mode === 'gameover' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          stars={overlay.mode === 'victory' ? 3 : undefined}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Start Brain Boost'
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
  timerCard: {
    backgroundColor: Colors.surface,
    marginHorizontal: Spacing.lg,
    padding: Spacing.md,
    borderRadius: Radii.lg,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
    gap: Spacing.sm,
  },
  timerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  timePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  timeText: {
    ...Typography.cardTitle,
    color: Colors.electricBlue,
  },
  streakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFF7ED',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  streakText: {
    ...Typography.caption,
    color: Colors.orangeDark,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
  },
  questionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radii.xl,
    paddingVertical: Spacing.xxxl,
    paddingHorizontal: Spacing.xl,
    alignItems: 'center',
    borderWidth: 2.5,
    borderColor: Colors.borderSubtle,
    marginBottom: Spacing.xxl,
  },
  qBadge: {
    ...Typography.badge,
    color: Colors.electricBlue,
    marginBottom: Spacing.sm,
  },
  questionText: {
    fontSize: 38,
    fontWeight: '900',
    color: Colors.textPrimary,
    letterSpacing: 1,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  choiceWrap: {
    width: '47%',
  },
});
