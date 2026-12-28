import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dimensions, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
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

type HoleItem = 'empty' | 'bot' | 'gold' | 'bomb';

const BOARD_W = Math.min(Dimensions.get('window').width - 40, 340);
const HOLE_SIZE = Math.floor((BOARD_W - 44) / 3);
const TOTAL_SEC = 35;

const HATCH_CONTENT: Record<Exclude<HoleItem, 'empty'>, { emoji: string; bg: string }> = {
  bot: { emoji: '🤖', bg: '#BAE6FD' },
  gold: { emoji: '🌟', bg: '#FEF08A' },
  bomb: { emoji: '💣', bg: '#FECDD3' },
};

const HatchCell: React.FC<{ item: HoleItem; onPress: () => void }> = ({ item, onPress }) => {
  const popScale = useSharedValue(item === 'empty' ? 0.2 : 1);

  useEffect(() => {
    popScale.value = withSpring(item === 'empty' ? 0.2 : 1, {
      damping: 11,
      stiffness: 300,
    });
  }, [item, popScale]);

  const popStyle = useAnimatedStyle(() => ({
    transform: [{ scale: popScale.value }],
    opacity: item === 'empty' ? 0 : 1,
  }));

  const cfg = item !== 'empty' ? HATCH_CONTENT[item] : null;

  return (
    <Pressable onPress={onPress} style={[styles.hole, { width: HOLE_SIZE, height: HOLE_SIZE }]}>
      <View style={styles.holePit} />
      {cfg ? (
        <Animated.View style={[styles.popBubble, { backgroundColor: cfg.bg }, popStyle]}>
          <Text style={styles.popEmoji}>{cfg.emoji}</Text>
        </Animated.View>
      ) : null}
    </Pressable>
  );
};

export const WhackSparkyGame: React.FC = () => {
  const router = useRouter();
  const { highScores, recordGameResult } = useBlinzo();

  const [holes, setHoles] = useState<HoleItem[]>(Array(9).fill('empty'));
  const [timeLeft, setTimeLeft] = useState(TOTAL_SEC);
  const [lives, setLives] = useState(3);
  const [score, setScore] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const secTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const spawnTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopTimers = useCallback(() => {
    if (secTimerRef.current) clearInterval(secTimerRef.current);
    if (spawnTimerRef.current) clearInterval(spawnTimerRef.current);
    secTimerRef.current = null;
    spawnTimerRef.current = null;
  }, []);

  useEffect(() => () => stopTimers(), [stopTimers]);

  useAppStatePause(() => {
    stopTimers();
    setOverlay({ visible: true, mode: 'paused' });
  }, !overlay.visible);

  const endGame = useCallback(
    (finalScore: number, won: boolean) => {
      stopTimers();
      const coinsEarned = Math.max(5, Math.floor(finalScore / 15));
      if (won) setShowConfetti(true);
      AudioService.playEffect(won ? 'victory' : 'gameover');
      recordGameResult({
        gameId: 'whackSparky',
        score: finalScore,
        coinsEarned,
        won,
      });
      setOverlay({
        visible: true,
        mode: won ? 'victory' : 'gameover',
        coinsEarned,
      });
    },
    [recordGameResult, stopTimers]
  );

  const startTimers = useCallback(() => {
    stopTimers();
    secTimerRef.current = setInterval(() => {
      setTimeLeft((t) => (t <= 1 ? 0 : t - 1));
    }, 1000);

    spawnTimerRef.current = setInterval(() => {
      setHoles(() => {
        const next: HoleItem[] = Array(9).fill('empty');
        const count = Math.random() < 0.45 ? 2 : 1;
        for (let i = 0; i < count; i++) {
          const idx = Math.floor(Math.random() * 9);
          const roll = Math.random();
          next[idx] = roll < 0.22 ? 'bomb' : roll < 0.38 ? 'gold' : 'bot';
        }
        return next;
      });
    }, 760);
  }, [stopTimers]);

  useEffect(() => {
    if (timeLeft === 0 && !overlay.visible) {
      endGame(score, score >= 100);
    }
  }, [endGame, overlay.visible, score, timeLeft]);

  const resetGame = (showIntro = false) => {
    stopTimers();
    setHoles(Array(9).fill('empty'));
    setTimeLeft(TOTAL_SEC);
    setLives(3);
    setScore(0);
    setShowConfetti(false);
    setOverlay({ visible: showIntro, mode: 'intro' });
    if (!showIntro) startTimers();
  };

  const handleTapHole = (idx: number) => {
    if (overlay.visible || timeLeft <= 0) return;
    const item = holes[idx];
    if (item === 'empty') return;

    setHoles((prev) => prev.map((v, i) => (i === idx ? 'empty' : v)));

    if (item === 'bomb') {
      AudioService.playEffect('gameover');
      const nextLives = lives - 1;
      setLives(nextLives);
      if (nextLives <= 0) {
        endGame(score, false);
      }
    } else {
      const pts = item === 'gold' ? 25 : 10;
      AudioService.playEffect(item === 'gold' ? 'coin' : 'pop');
      setScore((s) => s + pts);
    }
  };

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Whack-a-Sparky"
          levelLabel={`BEST ${Math.max(highScores.whackSparky, score)}`}
          score={score}
          accentColor={Colors.orange}
          onPause={() => {
            stopTimers();
            setOverlay({ visible: true, mode: 'paused' });
          }}
          onRestart={() => resetGame(false)}
        />

        <View style={styles.topInfo}>
          <View style={styles.heartsRow}>
            {[0, 1, 2].map((i) => (
              <Ionicons
                key={i}
                name={i < lives ? 'heart' : 'heart-outline'}
                size={22}
                color={i < lives ? Colors.coral : Colors.textMuted}
              />
            ))}
          </View>
          <Text style={styles.timeText}>Time: {timeLeft}s</Text>
        </View>

        <View style={styles.barWrap}>
          <AnimatedProgressBar
            progress={timeLeft / TOTAL_SEC}
            colors={timeLeft <= 8 ? [Colors.coral, Colors.orange] : [Colors.orange, Colors.yellow]}
          />
        </View>

        <View style={styles.center}>
          <ConfettiBurst active={showConfetti} />
          <View style={[styles.board, Shadows.floating]}>
            {holes.map((item, idx) => (
              <HatchCell key={idx} item={item} onPress={() => handleTapHole(idx)} />
            ))}
          </View>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={
            overlay.mode === 'intro'
              ? 'Whack-a-Sparky'
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : overlay.mode === 'victory'
                  ? 'Lightning Reflexes!'
                  : 'Time’s Up!'
          }
          subtitle={
            overlay.mode === 'intro'
              ? 'Tap 🤖 (+10) and 🌟 (+25) popping out of hatches! Never tap 💣 Bombs!'
              : overlay.mode === 'paused'
                ? 'Ready to tap more bots?'
                : `Great speed! You scored ${score} points.`
          }
          score={overlay.mode === 'victory' || overlay.mode === 'gameover' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          stars={overlay.mode === 'victory' ? 3 : undefined}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Start Tapping'
              : overlay.mode === 'paused'
                ? 'Resume'
                : 'Play Again'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro' || overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
              startTimers();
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
  topInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    marginBottom: 6,
  },
  heartsRow: {
    flexDirection: 'row',
    gap: 4,
  },
  timeText: {
    ...Typography.caption,
    color: Colors.textPrimary,
  },
  barWrap: {
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.sm,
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
    padding: 14,
    borderWidth: 2.5,
    borderColor: Colors.borderSubtle,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
  },
  hole: {
    borderRadius: Radii.lg,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#CBD5E1',
  },
  holePit: {
    position: 'absolute',
    bottom: 8,
    width: '72%',
    height: 16,
    borderRadius: 99,
    backgroundColor: '#94A3B8',
  },
  popBubble: {
    width: '82%',
    height: '82%',
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  popEmoji: {
    fontSize: 38,
  },
});
