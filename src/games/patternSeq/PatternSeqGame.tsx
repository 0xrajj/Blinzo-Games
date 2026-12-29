import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
} from 'react-native-reanimated';
import { UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

const PADS = [
  { id: 0, label: 'Fox', emoji: '🦊', color: '#FF5A5F', lip: '#B91C1C', glow: '#FECDD3' },
  { id: 1, label: 'Star', emoji: '⭐', color: '#FFC800', lip: '#B45309', glow: '#FEF08A' },
  { id: 2, label: 'Frog', emoji: '🐸', color: '#10B981', lip: '#047857', glow: '#A7F3D0' },
  { id: 3, label: 'Whale', emoji: '🐳', color: '#0EA5E9', lip: '#0369A1', glow: '#BAE6FD' },
] as const;

interface AnimatedPadProps {
  pad: (typeof PADS)[number];
  lit: boolean;
  disabled: boolean;
  onPress: () => void;
}

const AnimatedSequencePad: React.FC<AnimatedPadProps> = ({ pad, lit, disabled, onPress }) => {
  const scale = useSharedValue(1);

  useEffect(() => {
    if (lit) {
      scale.value = withSequence(
        withSpring(1.1, { damping: 9, stiffness: 320 }),
        withSpring(1, { damping: 12, stiffness: 250 })
      );
    }
  }, [lit, scale]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View style={[styles.padWrap, animStyle]}>
      <Pressable
        disabled={disabled}
        onPress={onPress}
        style={[
          styles.pad,
          Shadows.card,
          {
            backgroundColor: lit ? pad.glow : pad.color,
            borderBottomColor: pad.lip,
            borderColor: lit ? '#FFFFFF' : 'rgba(255,255,255,0.45)',
          },
        ]}
      >
        <Text style={styles.padEmoji}>{pad.emoji}</Text>
        <Text style={[styles.padLabel, lit ? { color: Colors.textDark } : null]}>{pad.label}</Text>
      </Pressable>
    </Animated.View>
  );
};

export const PatternSeqGame: React.FC = () => {
  const router = useRouter();
  const { highScores, recordGameResult } = useBlinzo();

  const [sequence, setSequence] = useState<number[]>(() => [
    Math.floor(Math.random() * 4),
    Math.floor(Math.random() * 4),
  ]);
  const [userStep, setUserStep] = useState(0);
  const [litPad, setLitPad] = useState<number | null>(null);
  const [phase, setPhase] = useState<'watch' | 'play'>('watch');
  const [round, setRound] = useState(1);
  const [score, setScore] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
  }, []);

  useEffect(() => () => clearTimers(), [clearTimers]);

  useAppStatePause(() => {
    clearTimers();
    setLitPad(null);
    setOverlay({ visible: true, mode: 'paused' });
  }, !overlay.visible);

  const playSequence = useCallback(
    (seq: number[]) => {
      clearTimers();
      setPhase('watch');
      setUserStep(0);
      setLitPad(null);

      seq.forEach((padId, idx) => {
        const startAt = 380 + idx * 540;
        const t1 = setTimeout(() => {
          setLitPad(padId);
          AudioService.playEffect('tap');
        }, startAt);
        const t2 = setTimeout(() => {
          setLitPad(null);
        }, startAt + 340);
        timersRef.current.push(t1, t2);
      });

      const doneAt = 380 + seq.length * 540 + 80;
      const tDone = setTimeout(() => {
        setPhase('play');
      }, doneAt);
      timersRef.current.push(tDone);
    },
    [clearTimers]
  );

  const startNewGame = useCallback(
    (showIntro = false) => {
      clearTimers();
      const firstSeq = [Math.floor(Math.random() * 4), Math.floor(Math.random() * 4)];
      setSequence(firstSeq);
      setRound(1);
      setScore(0);
      setUserStep(0);
      setLitPad(null);
      setShowConfetti(false);
      setOverlay({ visible: showIntro, mode: 'intro' });
      if (!showIntro) playSequence(firstSeq);
    },
    [clearTimers, playSequence]
  );

  const handlePadPress = (padId: number) => {
    if (overlay.visible || phase !== 'play') return;

    setLitPad(padId);
    const t = setTimeout(() => setLitPad(null), 200);
    timersRef.current.push(t);

    if (sequence[userStep] === padId) {
      AudioService.playEffect('success');
      const nextStep = userStep + 1;
      setUserStep(nextStep);

      if (nextStep === sequence.length) {
        const nextRound = round + 1;
        const nextScore = score + sequence.length * 20;
        setScore(nextScore);
        setRound(nextRound);
        setShowConfetti(true);
        AudioService.playEffect('victory');

        // Event handler (not render) — safe random pad selection
        // eslint-disable-next-line react-hooks/purity
        const nextSeq = [...sequence, Math.floor(Math.random() * 4)];
        setSequence(nextSeq);
        const tNext = setTimeout(() => {
          setShowConfetti(false);
          playSequence(nextSeq);
        }, 700);
        timersRef.current.push(tNext);
      }
    } else {
      AudioService.playEffect('gameover');
      const coinsEarned = Math.max(5, Math.floor(score / 15));
      recordGameResult({
        gameId: 'patternSeq',
        score,
        coinsEarned,
        won: round >= 4,
      });
      setOverlay({ visible: true, mode: 'gameover', coinsEarned });
    }
  };

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Sequence Genius"
          levelLabel={`ROUND ${round} • BEST ${Math.max(highScores.patternSeq, score)}`}
          score={score}
          accentColor={Colors.orange}
          onPause={() => {
            clearTimers();
            setOverlay({ visible: true, mode: 'paused' });
          }}
          onRestart={() => startNewGame(false)}
        />

        <View style={styles.statusWrap}>
          <View
            style={[
              styles.statusPill,
              { backgroundColor: phase === 'watch' ? '#FEF3C7' : '#D1FAE5' },
            ]}
          >
            <Text
              style={[
                styles.statusText,
                { color: phase === 'watch' ? '#B45309' : Colors.mintDark },
              ]}
            >
              {phase === 'watch'
                ? 'WATCH THE PATTERN...'
                : `YOUR TURN! (${userStep}/${sequence.length})`}
            </Text>
          </View>
        </View>

        <View style={styles.center}>
          <ConfettiBurst active={showConfetti} />
          <View style={styles.padGrid}>
            {PADS.map((pad) => (
              <AnimatedSequencePad
                key={pad.id}
                pad={pad}
                lit={litPad === pad.id}
                disabled={phase !== 'play' || overlay.visible}
                onPress={() => handlePadPress(pad.id)}
              />
            ))}
          </View>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={
            overlay.mode === 'intro'
              ? 'Sequence Genius'
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : 'Wrong Sequence!'
          }
          subtitle={
            overlay.mode === 'intro'
              ? 'Watch the glowing animal pads light up in order, then tap them back in the exact same sequence!'
              : overlay.mode === 'paused'
                ? 'Ready to replay the pattern?'
                : `Great focus! You reached Round ${round} with ${score} points.`
          }
          score={overlay.mode === 'gameover' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Watch Pattern'
              : overlay.mode === 'paused'
                ? 'Resume'
                : 'Play Again'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro') {
              setOverlay((o) => ({ ...o, visible: false }));
              playSequence(sequence);
            } else if (overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
              playSequence(sequence);
            } else {
              startNewGame(false);
            }
          }}
          secondaryLabel={overlay.mode === 'paused' ? 'Restart' : undefined}
          onSecondary={overlay.mode === 'paused' ? () => startNewGame(false) : undefined}
          tertiaryLabel={overlay.mode !== 'intro' ? 'Back to Hub' : undefined}
          onTertiary={overlay.mode !== 'intro' ? () => router.back() : undefined}
        />
      </SafeAreaView>
    </UniverseBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  statusWrap: {
    alignItems: 'center',
    marginTop: Spacing.sm,
  },
  statusPill: {
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: Radii.pill,
  },
  statusText: {
    ...Typography.badge,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
  },
  padGrid: {
    width: '100%',
    maxWidth: 320,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  padWrap: {
    width: '47%',
    aspectRatio: 1,
  },
  pad: {
    flex: 1,
    borderRadius: Radii.xl,
    borderWidth: 2,
    borderBottomWidth: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  padEmoji: {
    fontSize: 44,
  },
  padLabel: {
    ...Typography.cardTitle,
    color: '#FFFFFF',
    marginTop: 6,
  },
});
