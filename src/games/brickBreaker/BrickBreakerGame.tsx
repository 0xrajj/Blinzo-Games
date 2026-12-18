import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dimensions, GestureResponderEvent, Platform, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, G, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

const STAGE_W = Math.min(Dimensions.get('window').width - 32, 350);
const STAGE_H = 430;
const PADDLE_W = 84;
const PADDLE_H = 14;
const PADDLE_Y = STAGE_H - 34;
const BALL_R = 10;

const ROW_COLORS = ['#FF5A5F', '#FF7A1A', '#FFC800', '#10B981'];

interface Brick {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  alive: boolean;
}

function buildBricks(levelNum: number): Brick[] {
  const cols = 6;
  const rows = Math.min(5, 3 + levelNum);
  const gap = 6;
  const padX = 12;
  const bw = (STAGE_W - padX * 2 - gap * (cols - 1)) / cols;
  const bh = 20;
  const list: Brick[] = [];
  let id = 1;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      list.push({
        id: id++,
        x: padX + c * (bw + gap),
        y: 26 + r * (bh + gap),
        w: bw,
        h: bh,
        color: ROW_COLORS[r % ROW_COLORS.length],
        alive: true,
      });
    }
  }
  return list;
}

export const BrickBreakerGame: React.FC = () => {
  const router = useRouter();
  const { highScores, recordGameResult } = useBlinzo();

  const [levelNum, setLevelNum] = useState(1);
  const [paddleX, setPaddleX] = useState((STAGE_W - PADDLE_W) / 2);
  const [ballPos, setBallPos] = useState({ x: STAGE_W / 2, y: PADDLE_Y - BALL_R - 2 });
  const [bricks, setBricks] = useState<Brick[]>(() => buildBricks(1));
  const [lives, setLives] = useState(3);
  const [score, setScore] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const simRef = useRef({
    paddleX: (STAGE_W - PADDLE_W) / 2,
    bx: STAGE_W / 2,
    by: PADDLE_Y - BALL_R - 2,
    vx: 3.4,
    vy: -4.2,
    bricks: buildBricks(1),
    lives: 3,
    score: 0,
    levelNum: 1,
    playing: false,
    keys: { left: false, right: false },
  });
  const rafRef = useRef<number | null>(null);
  const stageRef = useRef<React.ComponentRef<typeof View> | null>(null);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => () => stopLoop(), [stopLoop]);

  const handleBg = useCallback(() => {
    if (simRef.current.playing) {
      simRef.current.playing = false;
      stopLoop();
      setOverlay({ visible: true, mode: 'paused' });
    }
  }, [stopLoop]);
  useAppStatePause(handleBg, !overlay.visible);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (down: boolean) => (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') simRef.current.keys.left = down;
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') simRef.current.keys.right = down;
    };
    const kd = onKey(true);
    const ku = onKey(false);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    return () => {
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
    };
  }, []);

  const startLoop = useCallback(() => {
    stopLoop();
    const tick = () => {
      const s = simRef.current;
      if (!s.playing) return;

      if (s.keys.left) {
        s.paddleX = Math.max(6, s.paddleX - 6.5);
        setPaddleX(s.paddleX);
      }
      if (s.keys.right) {
        s.paddleX = Math.min(STAGE_W - PADDLE_W - 6, s.paddleX + 6.5);
        setPaddleX(s.paddleX);
      }

      s.bx += s.vx;
      s.by += s.vy;

      // Wall bounce
      if (s.bx - BALL_R < 0) {
        s.bx = BALL_R;
        s.vx = Math.abs(s.vx);
      } else if (s.bx + BALL_R > STAGE_W) {
        s.bx = STAGE_W - BALL_R;
        s.vx = -Math.abs(s.vx);
      }
      if (s.by - BALL_R < 0) {
        s.by = BALL_R;
        s.vy = Math.abs(s.vy);
      }

      // Paddle bounce
      if (
        s.vy > 0 &&
        s.by + BALL_R >= PADDLE_Y &&
        s.by - BALL_R <= PADDLE_Y + PADDLE_H &&
        s.bx + BALL_R >= s.paddleX &&
        s.bx - BALL_R <= s.paddleX + PADDLE_W
      ) {
        const hitRatio = (s.bx - (s.paddleX + PADDLE_W / 2)) / (PADDLE_W / 2);
        const speed = Math.hypot(s.vx, s.vy);
        s.vx = hitRatio * speed * 0.85;
        s.vy = -Math.max(3.2, Math.sqrt(Math.max(4, speed * speed - s.vx * s.vx)));
        s.by = PADDLE_Y - BALL_R - 1;
        AudioService.playEffect('tap');
      }

      // Brick collisions
      for (const b of s.bricks) {
        if (!b.alive) continue;
        if (
          s.bx + BALL_R > b.x &&
          s.bx - BALL_R < b.x + b.w &&
          s.by + BALL_R > b.y &&
          s.by - BALL_R < b.y + b.h
        ) {
          b.alive = false;
          s.vy = -s.vy;
          s.score += 15;
          setScore(s.score);
          AudioService.playEffect('pop');
          break;
        }
      }

      if (s.bricks.every((b) => !b.alive)) {
        s.playing = false;
        stopLoop();
        setBricks([...s.bricks]);
        setShowConfetti(true);
        AudioService.playEffect('victory');
        const coinsEarned = 35 + s.levelNum * 10;
        recordGameResult({
          gameId: 'brickBreaker',
          score: s.score,
          coinsEarned,
          levelCompleted: s.levelNum,
          won: true,
        });
        setOverlay({ visible: true, mode: 'victory', coinsEarned });
        return;
      }

      // Missed bottom
      if (s.by - BALL_R > STAGE_H + 10) {
        s.lives -= 1;
        setLives(s.lives);
        AudioService.playEffect('gameover');
        if (s.lives <= 0) {
          s.playing = false;
          stopLoop();
          const coinsEarned = Math.max(5, Math.floor(s.score / 20));
          recordGameResult({
            gameId: 'brickBreaker',
            score: s.score,
            coinsEarned,
            won: false,
          });
          setOverlay({ visible: true, mode: 'gameover', coinsEarned });
          return;
        }
        s.bx = s.paddleX + PADDLE_W / 2;
        s.by = PADDLE_Y - BALL_R - 4;
        s.vy = -Math.abs(s.vy);
      }

      setBallPos({ x: s.bx, y: s.by });
      setBricks(s.bricks.map((b) => ({ ...b })));
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [recordGameResult, stopLoop]);

  const loadLevel = useCallback(
    (lvl: number, showIntro = false) => {
      stopLoop();
      const midX = (STAGE_W - PADDLE_W) / 2;
      const newBricks = buildBricks(lvl);
      const speedBoost = 1 + (lvl - 1) * 0.14;
      simRef.current = {
        paddleX: midX,
        bx: STAGE_W / 2,
        by: PADDLE_Y - BALL_R - 2,
        vx: 3.3 * speedBoost,
        vy: -4.2 * speedBoost,
        bricks: newBricks,
        lives: 3,
        score: lvl === 1 ? 0 : simRef.current.score,
        levelNum: lvl,
        playing: !showIntro,
        keys: { left: false, right: false },
      };
      setLevelNum(lvl);
      setPaddleX(midX);
      setBallPos({ x: STAGE_W / 2, y: PADDLE_Y - BALL_R - 2 });
      setBricks(newBricks);
      setLives(3);
      if (lvl === 1) setScore(0);
      setShowConfetti(false);
      setOverlay({ visible: showIntro, mode: 'intro' });
      if (!showIntro) startLoop();
    },
    [startLoop, stopLoop]
  );

  const movePaddleTo = (localX: number) => {
    if (!simRef.current.playing) return;
    const clamped = Math.max(6, Math.min(STAGE_W - PADDLE_W - 6, localX - PADDLE_W / 2));
    simRef.current.paddleX = clamped;
    setPaddleX(clamped);
  };

  const paddleProps =
    Platform.OS === 'web'
      ? {
          onPointerMove: (e: {
            clientX: number;
            currentTarget: { getBoundingClientRect: () => { left: number } };
          }) => {
            const rect = e.currentTarget.getBoundingClientRect();
            movePaddleTo(e.clientX - rect.left);
          },
          onPointerDown: (e: {
            clientX: number;
            currentTarget: { getBoundingClientRect: () => { left: number } };
          }) => {
            const rect = e.currentTarget.getBoundingClientRect();
            movePaddleTo(e.clientX - rect.left);
          },
        }
      : {
          onStartShouldSetResponder: () => true,
          onMoveShouldSetResponder: () => true,
          onResponderGrant: (e: GestureResponderEvent) => movePaddleTo(e.nativeEvent.locationX),
          onResponderMove: (e: GestureResponderEvent) => movePaddleTo(e.nativeEvent.locationX),
        };

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Brick Breaker"
          levelLabel={`LVL ${levelNum} • BEST ${Math.max(highScores.brickBreaker, score)}`}
          score={score}
          accentColor={Colors.electricBlue}
          onPause={() => {
            simRef.current.playing = false;
            stopLoop();
            setOverlay({ visible: true, mode: 'paused' });
          }}
          onRestart={() => loadLevel(1, false)}
        />

        <View style={styles.statusRow}>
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
          <Text style={styles.tipText}>Slide left/right to bounce the ball!</Text>
        </View>

        <View style={styles.stageWrap}>
          <View
            ref={stageRef}
            style={[styles.stage, Shadows.floating]}
            {...(paddleProps as Record<string, unknown>)}
          >
            <ConfettiBurst active={showConfetti} />
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Svg width={STAGE_W} height={STAGE_H}>
                <Defs>
                  <RadialGradient id="brickBall3d" cx="32%" cy="28%" r="70%">
                    <Stop offset="0%" stopColor="#FFFFFF" />
                    <Stop offset="40%" stopColor="#38BDF8" />
                    <Stop offset="100%" stopColor="#1D4ED8" />
                  </RadialGradient>
                </Defs>

                {bricks
                  .filter((b) => b.alive)
                  .map((b) => (
                    <Rect
                      key={b.id}
                      x={b.x}
                      y={b.y}
                      width={b.w}
                      height={b.h}
                      rx={5}
                      fill={b.color}
                      stroke="#FFFFFF"
                      strokeWidth={1.5}
                    />
                  ))}

                {/* 3D Glossy Ball */}
                <G>
                  <Circle
                    cx={ballPos.x}
                    cy={ballPos.y}
                    r={BALL_R}
                    fill="url(#brickBall3d)"
                    stroke="#FFFFFF"
                    strokeWidth={1.8}
                  />
                  <Circle
                    cx={ballPos.x - 3}
                    cy={ballPos.y - 3.5}
                    r={2.8}
                    fill="rgba(255,255,255,0.85)"
                  />
                </G>

                {/* Paddle */}
                <Rect
                  x={paddleX}
                  y={PADDLE_Y}
                  width={PADDLE_W}
                  height={PADDLE_H}
                  rx={7}
                  fill={Colors.electricBlue}
                  stroke="#FFFFFF"
                  strokeWidth={2}
                />
              </Svg>
            </View>
          </View>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={
            overlay.mode === 'intro'
              ? 'Brick Breaker Blast'
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : overlay.mode === 'victory'
                  ? 'Wall Smashed!'
                  : 'Game Over!'
          }
          subtitle={
            overlay.mode === 'intro'
              ? 'Slide your paddle left and right to bounce the 3D ball and smash every colorful brick!'
              : overlay.mode === 'paused'
                ? 'Take a breather before the next bounce.'
                : overlay.mode === 'victory'
                  ? `Awesome reflexes! Level ${levelNum} cleared!`
                  : `You scored ${score} points!`
          }
          score={overlay.mode === 'victory' || overlay.mode === 'gameover' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          stars={overlay.mode === 'victory' ? 3 : undefined}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Start Smashing'
              : overlay.mode === 'paused'
                ? 'Resume'
                : overlay.mode === 'victory'
                  ? 'Next Level'
                  : 'Play Again'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro' || overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
              simRef.current.playing = true;
              startLoop();
            } else if (overlay.mode === 'victory') {
              loadLevel(levelNum + 1, false);
            } else {
              loadLevel(1, false);
            }
          }}
          secondaryLabel={overlay.mode === 'paused' ? 'Restart' : undefined}
          onSecondary={overlay.mode === 'paused' ? () => loadLevel(1, false) : undefined}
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
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.sm,
  },
  heartsRow: {
    flexDirection: 'row',
    gap: 4,
  },
  tipText: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  stageWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: Spacing.lg,
  },
  stage: {
    width: STAGE_W,
    height: STAGE_H,
    backgroundColor: '#FFFFFF',
    borderRadius: Radii.xl,
    borderWidth: 2.5,
    borderColor: Colors.borderSubtle,
    overflow: 'hidden',
  },
});
