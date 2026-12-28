import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Line, RadialGradient, Stop } from 'react-native-svg';
import { UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { useTimeoutRegistry } from '@/hooks/useTimeoutRegistry';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

function normalizeAngle(deg: number): number {
  let a = deg % 360;
  if (a < 0) a += 360;
  return a;
}

function angleDiff(a: number, b: number): number {
  const d = Math.abs(normalizeAngle(a) - normalizeAngle(b));
  return d > 180 ? 360 - d : d;
}

function pickNextTarget(currentAngle: number, dir: 1 | -1): number {
  const offset = 95 + Math.random() * 175;
  return normalizeAngle(currentAngle + dir * offset);
}

const StaticDialRing = React.memo<{ dialSize: number; cx: number; cy: number; ringR: number }>(
  ({ dialSize, cx, cy, ringR }) => (
    <Svg width={dialSize} height={dialSize} style={StyleSheet.absoluteFill}>
      <Defs>
        <RadialGradient id="lockCenter" cx="40%" cy="35%" r="65%">
          <Stop offset="0%" stopColor="#334155" />
          <Stop offset="100%" stopColor="#0F172A" />
        </RadialGradient>
      </Defs>
      <Circle
        cx={cx}
        cy={cy}
        r={ringR}
        stroke="#334155"
        strokeWidth={22}
        fill="url(#lockCenter)"
      />
      <Circle
        cx={cx}
        cy={cy}
        r={ringR}
        stroke="rgba(148, 163, 184, 0.25)"
        strokeWidth={2}
        fill="none"
      />
    </Svg>
  )
);

export const PulseLockGame: React.FC = () => {
  const router = useRouter();
  const { recordGameResult, selectedDifficulty } = useBlinzo();
  const baseOrbitSpeed =
    selectedDifficulty === 'easy' ? 120 : selectedDifficulty === 'hard' ? 205 : 155;
  const baseHitWindow =
    selectedDifficulty === 'easy' ? 28 : selectedDifficulty === 'hard' ? 19 : 24;
  const { width } = useWindowDimensions();
  const dialSize = Math.min(width - 48, 320);
  const cx = dialSize / 2;
  const cy = dialSize / 2;
  const ringR = dialSize * 0.36;

  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [lives, setLives] = useState(3);
  const [flash, setFlash] = useState<'none' | 'hit' | 'miss'>('none');
  const [showConfetti, setShowConfetti] = useState(false);
  const [dialState, setDialState] = useState({
    needleDeg: 0,
    targetDeg: 135,
    hitWindow: 24,
  });

  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const { scheduleTimeout } = useTimeoutRegistry();
  const simRef = useRef({
    playing: false,
    needleDeg: 0,
    targetDeg: 135,
    dir: 1 as 1 | -1,
    speedDegPerSec: 155,
    hitWindow: 24,
    score: 0,
    streak: 0,
    lives: 3,
    lastTime: 0,
  });

  const rafRef = useRef<number | null>(null);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => () => stopLoop(), [stopLoop]);

  const handleBackgroundPause = useCallback(() => {
    if (simRef.current.playing) {
      simRef.current.playing = false;
      setOverlay({ visible: true, mode: 'paused' });
    }
  }, []);
  useAppStatePause(handleBackgroundPause, !overlay.visible);

  const resetGame = useCallback((showIntro = false) => {
    const startTarget = 120 + Math.random() * 120;
    simRef.current = {
      playing: !showIntro,
      needleDeg: 0,
      targetDeg: startTarget,
      dir: 1,
      speedDegPerSec: baseOrbitSpeed,
      hitWindow: baseHitWindow,
      score: 0,
      streak: 0,
      lives: 3,
      lastTime: 0,
    };
    setScore(0);
    setStreak(0);
    setLives(3);
    setFlash('none');
    setShowConfetti(false);
    setDialState({ needleDeg: 0, targetDeg: startTarget, hitWindow: 24 });
    setOverlay({ visible: showIntro, mode: 'intro' });
  }, []);

  const handleTap = useCallback(() => {
    const s = simRef.current;
    if (!s.playing) return;

    const diff = angleDiff(s.needleDeg, s.targetDeg);
    if (diff <= s.hitWindow) {
      s.streak += 1;
      const pts = 15 + Math.min(s.streak, 12) * 5;
      s.score += pts;
      s.dir = s.dir === 1 ? -1 : 1;
      s.speedDegPerSec = Math.min(340, 155 + s.streak * 9);
      s.hitWindow = Math.max(13, 24 - Math.floor(s.streak / 3));
      s.targetDeg = pickNextTarget(s.needleDeg, s.dir);

      setScore(s.score);
      setStreak(s.streak);
      setFlash('hit');
      scheduleTimeout(() => setFlash('none'), 160);
      AudioService.playEffect(s.streak % 5 === 0 ? 'success' : 'pop');
      if (s.streak === 15) setShowConfetti(true);
    } else {
      s.lives -= 1;
      s.streak = 0;
      setLives(s.lives);
      setStreak(0);
      setFlash('miss');
      scheduleTimeout(() => setFlash('none'), 220);

      if (s.lives <= 0) {
        s.playing = false;
        AudioService.playEffect('gameover');
        const earnedCoins = Math.max(2, Math.floor(s.score / 30));
        recordGameResult({
          gameId: 'pulseLock',
          score: s.score,
          coinsEarned: earnedCoins,
          won: s.score >= 200,
        });
        setOverlay({
          visible: true,
          mode: 'gameover',
          coinsEarned: earnedCoins,
        });
      } else {
        AudioService.playEffect('tap');
      }
    }
  }, [recordGameResult]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Space' || e.key === 'Enter') {
        e.preventDefault();
        handleTap();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleTap]);

  useEffect(() => {
    const loop = (now: number) => {
      const s = simRef.current;
      if (s.playing) {
        if (s.lastTime === 0) s.lastTime = now;
        const dt = Math.min(0.05, (now - s.lastTime) / 1000);
        s.lastTime = now;
        s.needleDeg = normalizeAngle(s.needleDeg + s.dir * s.speedDegPerSec * dt);
        setDialState({
          needleDeg: s.needleDeg,
          targetDeg: s.targetDeg,
          hitWindow: s.hitWindow,
        });
      } else {
        s.lastTime = 0;
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return stopLoop;
  }, [stopLoop]);

  const needleRad = ((dialState.needleDeg - 90) * Math.PI) / 180;
  const targetRad = ((dialState.targetDeg - 90) * Math.PI) / 180;
  const nx = cx + Math.cos(needleRad) * (ringR + 6);
  const ny = cy + Math.sin(needleRad) * (ringR + 6);
  const tx = cx + Math.cos(targetRad) * ringR;
  const ty = cy + Math.sin(targetRad) * ringR;

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Pulse Lock"
          levelLabel={`STREAK ${streak}`}
          score={score}
          accentColor={Colors.coral}
          onPause={() => {
            simRef.current.playing = false;
            setOverlay({ visible: true, mode: 'paused' });
          }}
          onRestart={() => resetGame(false)}
        />

        <Pressable onPress={handleTap} style={styles.fullPlayArea}>
          <View style={styles.heartsRow}>
            {[0, 1, 2].map((i) => (
              <View
                key={i}
                style={[
                  styles.heartDot,
                  { backgroundColor: i < lives ? Colors.coral : '#E2E8F0' },
                ]}
              />
            ))}
          </View>

          <View style={styles.center}>
            <ConfettiBurst active={showConfetti} />
            <View
              pointerEvents="none"
              style={[
                styles.dialCard,
                { width: dialSize, height: dialSize },
                flash === 'hit' && styles.dialHit,
                flash === 'miss' && styles.dialMiss,
                Shadows.floating,
              ]}
            >
              <StaticDialRing dialSize={dialSize} cx={cx} cy={cy} ringR={ringR} />
              <Svg width={dialSize} height={dialSize}>

              {/* Target glow node */}
              <Circle
                cx={tx}
                cy={ty}
                r={18}
                fill="rgba(250, 204, 21, 0.28)"
              />
              <Circle
                cx={tx}
                cy={ty}
                r={12}
                fill="#FACC15"
                stroke="#FFFFFF"
                strokeWidth={2.5}
              />

              {/* Rotating needle */}
              <Line
                x1={cx}
                y1={cy}
                x2={nx}
                y2={ny}
                stroke="#38BDF8"
                strokeWidth={7}
                strokeLinecap="round"
              />
              <Circle cx={nx} cy={ny} r={5} fill="#FFFFFF" />
              <Circle cx={cx} cy={cy} r={22} fill="#1E293B" stroke="#38BDF8" strokeWidth={3} />
            </Svg>

              <View pointerEvents="none" style={styles.centerBadge}>
                <Text style={styles.centerStreak}>{streak}</Text>
                <Text style={styles.centerSub}>STREAK</Text>
              </View>
            </View>

            <Text style={styles.tapInstruction}>
              Tap anywhere on the screen when the blue needle hits the gold node!
            </Text>
          </View>
        </Pressable>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          showDifficulty
          title={
            overlay.mode === 'intro'
              ? 'Pulse Lock'
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : 'Lock Broken!'
          }
          subtitle={
            overlay.mode === 'intro'
              ? 'Tap the screen (or press Space) the exact moment the spinning needle crosses the gold target node. Every hit reverses direction and speeds up!'
              : overlay.mode === 'paused'
                ? 'Take a breather and resume the rhythm.'
                : `Final score: ${score} pts! Ready to beat your streak?`
          }
          score={overlay.mode === 'gameover' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Start Pulse'
              : overlay.mode === 'paused'
                ? 'Resume'
                : 'Try Again'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro' || overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
              simRef.current.playing = true;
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
  fullPlayArea: { flex: 1 },
  heartsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
    marginTop: Spacing.xs,
  },
  heartDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.lg,
  },
  dialCard: {
    borderRadius: 999,
    backgroundColor: '#0F172A',
    borderWidth: 3,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  dialHit: {
    borderColor: Colors.mint,
  },
  dialMiss: {
    borderColor: Colors.coral,
  },
  centerBadge: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerStreak: {
    fontSize: 16,
    fontWeight: '900',
    color: '#FFFFFF',
    lineHeight: 18,
  },
  centerSub: {
    fontSize: 7,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.6,
  },
  tapInstruction: {
    ...Typography.caption,
    color: Colors.textSecondary,
    textAlign: 'center',
    paddingHorizontal: Spacing.xl,
  },
});
