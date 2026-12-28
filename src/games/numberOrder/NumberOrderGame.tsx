import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dimensions, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { useTimeoutRegistry } from '@/hooks/useTimeoutRegistry';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

const BOARD_W = Math.min(Dimensions.get('window').width - 40, 340);
const TILE_SIZE = Math.floor((BOARD_W - 38) / 4);

function createShuffledNumbers(): number[] {
  const arr = Array.from({ length: 16 }, (_, i) => i + 1);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

interface NumberTileProps {
  num: number;
  done: boolean;
  wrongTick: number;
  onPress: () => void;
}

const AnimatedNumberTile: React.FC<NumberTileProps> = ({
  num,
  done,
  wrongTick,
  onPress,
}) => {
  const scale = useSharedValue(1);
  const shake = useSharedValue(0);

  useEffect(() => {
    if (done) {
      scale.value = withSequence(
        withSpring(1.12, { damping: 10, stiffness: 320 }),
        withSpring(0.96, { damping: 12, stiffness: 260 })
      );
    } else {
      scale.value = 1;
    }
  }, [done, scale]);

  useEffect(() => {
    if (wrongTick > 0) {
      shake.value = withSequence(
        withTiming(-6, { duration: 45 }),
        withTiming(6, { duration: 45 }),
        withSpring(0, { damping: 14, stiffness: 300 })
      );
    }
  }, [shake, wrongTick]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }, { translateX: shake.value }],
  }));

  return (
    <Animated.View style={animStyle}>
      <Pressable
        onPress={onPress}
        style={[
          styles.tile,
          Shadows.button,
          { width: TILE_SIZE, height: TILE_SIZE },
          done ? styles.tileDone : null,
        ]}
      >
        <Text style={[styles.tileText, done ? styles.tileTextDone : null]}>{num}</Text>
      </Pressable>
    </Animated.View>
  );
};

export const NumberOrderGame: React.FC = () => {
  const router = useRouter();
  const { highScores, recordGameResult } = useBlinzo();

  const [numbers, setNumbers] = useState<number[]>(() => createShuffledNumbers());
  const [nextExpected, setNextExpected] = useState(1);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [wrongTicks, setWrongTicks] = useState<Record<number, number>>({});
  const [score, setScore] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const { scheduleTimeout, clearAllTimeouts } = useTimeoutRegistry();

  const stopTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => () => stopTimer(), [stopTimer]);

  const startTimer = useCallback(() => {
    stopTimer();
    timerRef.current = setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
  }, [stopTimer]);

  useAppStatePause(() => {
    stopTimer();
    clearAllTimeouts();
    setOverlay({ visible: true, mode: 'paused' });
  }, !overlay.visible);

  const resetGame = (showIntro = false) => {
    stopTimer();
    clearAllTimeouts();
    setNumbers(createShuffledNumbers());
    setNextExpected(1);
    setElapsedSec(0);
    setWrongTicks({});
    setScore(0);
    setShowConfetti(false);
    setOverlay({ visible: showIntro, mode: 'intro' });
    if (!showIntro) startTimer();
  };

  const handleTap = (num: number) => {
    if (overlay.visible || num < nextExpected) return;

    if (num === nextExpected) {
      AudioService.playEffect('success');
      const nextScore = score + 15;
      setScore(nextScore);

      if (num === 16) {
        stopTimer();
        const speedBonus = Math.max(20, (40 - elapsedSec) * 6);
        const finalScore = nextScore + speedBonus;
        setScore(finalScore);
        setNextExpected(17);
        setShowConfetti(true);
        AudioService.playEffect('victory');
        recordGameResult({
          gameId: 'numberOrder',
          score: finalScore,
          coinsEarned: 35,
          won: true,
        });
        scheduleTimeout(() => {
          setOverlay({ visible: true, mode: 'victory', coinsEarned: 35 });
        }, 350);
      } else {
        setNextExpected(num + 1);
      }
    } else {
      AudioService.playEffect('gameover');
      setWrongTicks((prev) => ({ ...prev, [num]: (prev[num] ?? 0) + 1 }));
    }
  };

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Number Rush"
          levelLabel={`BEST ${Math.max(highScores.numberOrder, score)}`}
          score={score}
          accentColor={Colors.electricBlue}
          onPause={() => {
            stopTimer();
            setOverlay({ visible: true, mode: 'paused' });
          }}
          onRestart={() => resetGame(false)}
        />

        <View style={styles.statusRow}>
          <View style={styles.nextPill}>
            <Text style={styles.nextText}>
              {nextExpected <= 16 ? `FIND: ${nextExpected}` : 'DONE!'}
            </Text>
          </View>
          <View style={styles.timePill}>
            <Text style={styles.timeText}>Time: {elapsedSec}s</Text>
          </View>
        </View>

        <View style={styles.center}>
          <ConfettiBurst active={showConfetti} />
          <View style={[styles.board, Shadows.floating]}>
            {numbers.map((num) => (
              <AnimatedNumberTile
                key={num}
                num={num}
                done={num < nextExpected}
                wrongTick={wrongTicks[num] ?? 0}
                onPress={() => handleTap(num)}
              />
            ))}
          </View>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={
            overlay.mode === 'intro'
              ? 'Number Rush 1-16'
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : 'Super Fast!'
          }
          subtitle={
            overlay.mode === 'intro'
              ? 'Scan the 4×4 board and tap numbers 1 through 16 in order as quickly as you can!'
              : overlay.mode === 'paused'
                ? 'Ready to keep counting?'
                : `Awesome focus! You cleared 1–16 in ${elapsedSec} seconds.`
          }
          score={overlay.mode === 'victory' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          stars={overlay.mode === 'victory' ? 3 : undefined}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Start Rush'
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
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    marginTop: Spacing.xs,
  },
  nextPill: {
    backgroundColor: Colors.yellow,
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  nextText: {
    ...Typography.badge,
    color: Colors.textDark,
  },
  timePill: {
    backgroundColor: Colors.surface,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
  },
  timeText: {
    ...Typography.caption,
    color: Colors.textPrimary,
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
    padding: 10,
    borderWidth: 2.5,
    borderColor: Colors.borderSubtle,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    justifyContent: 'center',
  },
  tile: {
    borderRadius: Radii.md,
    backgroundColor: Colors.electricBlue,
    borderBottomWidth: 4,
    borderBottomColor: '#1D4ED8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileDone: {
    backgroundColor: '#D1FAE5',
    borderBottomColor: Colors.mint,
  },
  tileText: {
    fontSize: 24,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  tileTextDone: {
    color: Colors.mintDark,
  },
});
