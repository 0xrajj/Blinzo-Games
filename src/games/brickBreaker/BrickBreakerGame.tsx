import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Dimensions,
  GestureResponderEvent,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, {
  Circle,
  Defs,
  G,
  Line,
  LinearGradient as SvgGrad,
  RadialGradient,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

const { width: WIN_W, height: WIN_H } = Dimensions.get('window');
const STAGE_W = Math.min(WIN_W - 24, 380);
const STAGE_H = Math.max(430, Math.min(520, WIN_H - 220));
const BASE_PADDLE_W = 88;
const PADDLE_H = 15;
const PADDLE_Y = STAGE_H - 36;
const BALL_R = 9.5;

const BRICK_THEMES = [
  { top: '#FB7185', bottom: '#E11D48' },
  { top: '#FB923C', bottom: '#EA580C' },
  { top: '#FACC15', bottom: '#CA8A04' },
  { top: '#34D399', bottom: '#059669' },
  { top: '#38BDF8', bottom: '#0284C7' },
];

interface Brick {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  themeIdx: number;
  hp: number;
  maxHp: number;
  alive: boolean;
}

interface SparkParticle {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  ttl: number;
}

interface PowerCapsule {
  id: number;
  x: number;
  y: number;
  vy: number;
  kind: 'wide' | 'bonus';
}

function buildBricks(levelNum: number): Brick[] {
  const cols = 6;
  const rows = Math.min(6, 3 + levelNum);
  const gap = 6;
  const padX = 12;
  const bw = (STAGE_W - padX * 2 - gap * (cols - 1)) / cols;
  const bh = 21;
  const list: Brick[] = [];
  let id = 1;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const armored = levelNum >= 2 && r === 0;
      list.push({
        id: id++,
        x: padX + c * (bw + gap),
        y: 26 + r * (bh + gap),
        w: bw,
        h: bh,
        themeIdx: r % BRICK_THEMES.length,
        hp: armored ? 2 : 1,
        maxHp: armored ? 2 : 1,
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
  const [paddleX, setPaddleX] = useState((STAGE_W - BASE_PADDLE_W) / 2);
  const [paddleW, setPaddleW] = useState(BASE_PADDLE_W);
  const [ballPos, setBallPos] = useState({ x: STAGE_W / 2, y: PADDLE_Y - BALL_R - 2 });
  const [trail, setTrail] = useState<Array<{ x: number; y: number }>>([]);
  const [bricks, setBricks] = useState<Brick[]>(() => buildBricks(1));
  const [particles, setParticles] = useState<SparkParticle[]>([]);
  const [capsules, setCapsules] = useState<PowerCapsule[]>([]);
  const [combo, setCombo] = useState(0);
  const [lives, setLives] = useState(3);
  const [score, setScore] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);

  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const simRef = useRef({
    paddleX: (STAGE_W - BASE_PADDLE_W) / 2,
    paddleW: BASE_PADDLE_W,
    wideUntil: 0,
    bx: STAGE_W / 2,
    by: PADDLE_Y - BALL_R - 2,
    vx: 3.6,
    vy: -4.4,
    trail: [] as Array<{ x: number; y: number }>,
    bricks: buildBricks(1),
    particles: [] as SparkParticle[],
    capsules: [] as PowerCapsule[],
    combo: 0,
    lives: 3,
    score: 0,
    levelNum: 1,
    nextId: 1000,
    lastFrame: 0,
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
    simRef.current.lastFrame = 0;

    const tick = (now: number) => {
      const s = simRef.current;
      if (!s.playing) return;

      const dt =
        s.lastFrame === 0
          ? 1
          : Math.min(2.0, Math.max(0.4, (now - s.lastFrame) / 16.667));
      s.lastFrame = now;

      // Check Wide Paddle timer
      const desiredW = Date.now() < s.wideUntil ? 124 : BASE_PADDLE_W;
      if (desiredW !== s.paddleW) {
        s.paddleW = desiredW;
        s.paddleX = Math.max(6, Math.min(STAGE_W - s.paddleW - 6, s.paddleX));
        setPaddleW(desiredW);
      }

      if (s.keys.left) {
        s.paddleX = Math.max(6, s.paddleX - 7.2 * dt);
        setPaddleX(s.paddleX);
      }
      if (s.keys.right) {
        s.paddleX = Math.min(STAGE_W - s.paddleW - 6, s.paddleX + 7.2 * dt);
        setPaddleX(s.paddleX);
      }

      s.bx += s.vx * dt;
      s.by += s.vy * dt;
      s.trail = [...s.trail.slice(-5), { x: s.bx, y: s.by }];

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
        s.bx - BALL_R <= s.paddleX + s.paddleW
      ) {
        const hitRatio = (s.bx - (s.paddleX + s.paddleW / 2)) / (s.paddleW / 2);
        const speed = Math.min(8.2, Math.hypot(s.vx, s.vy) * 1.01);
        s.vx = hitRatio * speed * 0.86;
        s.vy = -Math.max(3.4, Math.sqrt(Math.max(4, speed * speed - s.vx * s.vx)));
        s.by = PADDLE_Y - BALL_R - 1;
        s.combo = 0;
        setCombo(0);
        AudioService.playEffect('tap');
      }

      // Accurate Circle-vs-AABB Brick Collisions
      let bricksDirty = false;
      for (const b of s.bricks) {
        if (!b.alive) continue;
        const closestX = Math.max(b.x, Math.min(s.bx, b.x + b.w));
        const closestY = Math.max(b.y, Math.min(s.by, b.y + b.h));
        const dx = s.bx - closestX;
        const dy = s.by - closestY;

        if (dx * dx + dy * dy <= BALL_R * BALL_R) {
          bricksDirty = true;
          // Reflect along dominant axis
          if (Math.abs(dx) > Math.abs(dy)) {
            s.vx = -s.vx;
          } else {
            s.vy = -s.vy;
          }

          b.hp -= 1;
          s.combo += 1;
          setCombo(s.combo);

          const col = BRICK_THEMES[b.themeIdx].top;
          if (b.hp <= 0) {
            b.alive = false;
            const pts = 15 + Math.min(20, s.combo * 2);
            s.score += pts;
            setScore(s.score);
            AudioService.playEffect('pop');

            // Spawn shatter sparks
            for (let k = 0; k < 5; k++) {
              const ang = (Math.PI * 2 * k) / 5 + Math.random() * 0.5;
              s.particles.push({
                id: s.nextId++,
                x: b.x + b.w / 2,
                y: b.y + b.h / 2,
                vx: Math.cos(ang) * (1.8 + Math.random() * 2.2),
                vy: Math.sin(ang) * (1.8 + Math.random() * 2.2),
                color: col,
                ttl: 18,
              });
            }

            // 18% chance to drop a Power Capsule
            if (Math.random() < 0.18) {
              s.capsules.push({
                id: s.nextId++,
                x: b.x + b.w / 2,
                y: b.y + b.h / 2,
                vy: 2.4,
                kind: Math.random() < 0.55 ? 'wide' : 'bonus',
              });
            }
          } else {
            s.score += 5;
            setScore(s.score);
            AudioService.playEffect('tap');
          }
          break;
        }
      }

      // Update Particles
      const hadParticles = s.particles.length > 0;
      s.particles = s.particles
        .map((p) => ({ ...p, x: p.x + p.vx * dt, y: p.y + p.vy * dt, ttl: p.ttl - dt }))
        .filter((p) => p.ttl > 0);

      // Update Power Capsules
      const hadCapsules = s.capsules.length > 0;
      const nextCapsules: PowerCapsule[] = [];
      for (const cap of s.capsules) {
        cap.y += cap.vy * dt;
        const hitPaddle =
          cap.y + 10 >= PADDLE_Y &&
          cap.y - 10 <= PADDLE_Y + PADDLE_H &&
          cap.x + 16 >= s.paddleX &&
          cap.x - 16 <= s.paddleX + s.paddleW;
        if (hitPaddle) {
          if (cap.kind === 'wide') {
            s.wideUntil = Date.now() + 8500;
            AudioService.playEffect('success');
          } else {
            s.score += 50;
            setScore(s.score);
            AudioService.playEffect('coin');
          }
          continue;
        }
        if (cap.y < STAGE_H + 20) nextCapsules.push(cap);
      }
      s.capsules = nextCapsules;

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
        s.combo = 0;
        setCombo(0);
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
        s.bx = s.paddleX + s.paddleW / 2;
        s.by = PADDLE_Y - BALL_R - 4;
        s.vy = -Math.abs(s.vy);
        s.trail = [];
      }

      setBallPos({ x: s.bx, y: s.by });
      setTrail(s.trail);
      if (bricksDirty) {
        setBricks(s.bricks.map((b) => ({ ...b })));
      }
      if (s.particles.length > 0 || hadParticles) {
        setParticles(s.particles);
      }
      if (s.capsules.length > 0 || hadCapsules) {
        setCapsules(s.capsules);
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [recordGameResult, stopLoop]);

  const loadLevel = useCallback(
    (lvl: number, showIntro = false) => {
      stopLoop();
      const midX = (STAGE_W - BASE_PADDLE_W) / 2;
      const newBricks = buildBricks(lvl);
      const speedBoost = 1 + (lvl - 1) * 0.12;
      simRef.current = {
        paddleX: midX,
        paddleW: BASE_PADDLE_W,
        wideUntil: 0,
        bx: STAGE_W / 2,
        by: PADDLE_Y - BALL_R - 2,
        vx: 3.5 * speedBoost,
        vy: -4.4 * speedBoost,
        trail: [],
        bricks: newBricks,
        particles: [],
        capsules: [],
        combo: 0,
        lives: 3,
        score: lvl === 1 ? 0 : simRef.current.score,
        levelNum: lvl,
        nextId: 1000,
        lastFrame: 0,
        playing: !showIntro,
        keys: { left: false, right: false },
      };
      setLevelNum(lvl);
      setPaddleX(midX);
      setPaddleW(BASE_PADDLE_W);
      setBallPos({ x: STAGE_W / 2, y: PADDLE_Y - BALL_R - 2 });
      setTrail([]);
      setBricks(newBricks);
      setParticles([]);
      setCapsules([]);
      setCombo(0);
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
    const w = simRef.current.paddleW;
    const clamped = Math.max(6, Math.min(STAGE_W - w - 6, localX - w / 2));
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
                size={21}
                color={i < lives ? Colors.coral : Colors.textMuted}
              />
            ))}
          </View>
          <View style={styles.comboPill}>
            <Ionicons name="flame" size={13} color={combo > 2 ? '#F59E0B' : Colors.electricBlue} />
            <Text style={styles.comboText}>
              {combo > 1 ? `Combo x${combo}!` : 'Slide to bounce & catch power-ups!'}
            </Text>
          </View>
        </View>

        <View style={styles.stageWrap}>
          <View
            ref={stageRef}
            style={[styles.stage, Shadows.floating]}
            {...(paddleProps as Record<string, unknown>)}
          >
            <LinearGradient
              colors={['#070B14', '#0F172A', '#1E1B4B']}
              start={{ x: 0.2, y: 0 }}
              end={{ x: 0.8, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <ConfettiBurst active={showConfetti} />
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Svg width={STAGE_W} height={STAGE_H}>
                <Defs>
                  <RadialGradient id="brickBall3d" cx="32%" cy="28%" r="70%">
                    <Stop offset="0%" stopColor="#FFFFFF" />
                    <Stop offset="40%" stopColor="#7DD3FC" />
                    <Stop offset="100%" stopColor="#1D4ED8" />
                  </RadialGradient>
                  <SvgGrad id="paddleGrad" x1="0" y1="0" x2="1" y2="0">
                    <Stop offset="0%" stopColor="#0EA5E9" />
                    <Stop offset="50%" stopColor="#38BDF8" />
                    <Stop offset="100%" stopColor="#2563EB" />
                  </SvgGrad>
                  {BRICK_THEMES.map((th, idx) => (
                    <SvgGrad key={idx} id={`brickGrad-${idx}`} x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0%" stopColor={th.top} />
                      <Stop offset="100%" stopColor={th.bottom} />
                    </SvgGrad>
                  ))}
                  <SvgGrad id="armorGrad" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0%" stopColor="#E2E8F0" />
                    <Stop offset="100%" stopColor="#64748B" />
                  </SvgGrad>
                </Defs>

                {/* Subtle Cyber Grid */}
                {[0.25, 0.5, 0.75].map((r) => (
                  <Line
                    key={`vg-${r}`}
                    x1={STAGE_W * r}
                    y1={0}
                    x2={STAGE_W * r}
                    y2={STAGE_H}
                    stroke="rgba(56, 189, 248, 0.08)"
                    strokeWidth={1}
                  />
                ))}

                {/* 3D Beveled Neon Bricks */}
                {bricks
                  .filter((b) => b.alive)
                  .map((b) => (
                    <G key={b.id}>
                      <Rect
                        x={b.x}
                        y={b.y}
                        width={b.w}
                        height={b.h}
                        rx={5}
                        fill={b.hp > 1 ? 'url(#armorGrad)' : `url(#brickGrad-${b.themeIdx})`}
                        stroke={b.hp > 1 ? '#F8FAFC' : 'rgba(255,255,255,0.45)'}
                        strokeWidth={b.hp > 1 ? 1.8 : 1}
                      />
                      <Rect
                        x={b.x + 4}
                        y={b.y + 3}
                        width={Math.max(4, b.w - 8)}
                        height={3.5}
                        rx={2}
                        fill="rgba(255, 255, 255, 0.42)"
                      />
                    </G>
                  ))}

                {/* Power-Up Capsules */}
                {capsules.map((cap) => (
                  <G key={cap.id} transform={`translate(${cap.x}, ${cap.y})`}>
                    <Rect
                      x={-17}
                      y={-9}
                      width={34}
                      height={18}
                      rx={9}
                      fill={cap.kind === 'wide' ? '#10B981' : '#F59E0B'}
                      stroke="#FFFFFF"
                      strokeWidth={1.6}
                    />
                    <SvgText
                      x={0}
                      y={3.5}
                      fontSize="8.5"
                      fontWeight="900"
                      fill="#FFFFFF"
                      textAnchor="middle"
                    >
                      {cap.kind === 'wide' ? 'WIDE' : '+50'}
                    </SvgText>
                  </G>
                ))}

                {/* Shatter Spark Particles */}
                {particles.map((p) => (
                  <Circle
                    key={p.id}
                    cx={p.x}
                    cy={p.y}
                    r={3.2}
                    fill={p.color}
                    opacity={Math.max(0.1, p.ttl / 18)}
                  />
                ))}

                {/* Ball Comet Trail */}
                {trail.map((pt, idx) => (
                  <Circle
                    key={`tr-${idx}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={Math.max(2.5, BALL_R * ((idx + 1) / (trail.length + 2)))}
                    fill="rgba(56, 189, 248, 0.35)"
                  />
                ))}

                {/* 3D Glossy Energy Ball */}
                <G>
                  <Circle cx={ballPos.x} cy={ballPos.y} r={BALL_R + 4} fill="rgba(56, 189, 248, 0.25)" />
                  <Circle
                    cx={ballPos.x}
                    cy={ballPos.y}
                    r={BALL_R}
                    fill="url(#brickBall3d)"
                    stroke="#FFFFFF"
                    strokeWidth={1.6}
                  />
                  <Circle
                    cx={ballPos.x - 3}
                    cy={ballPos.y - 3.5}
                    r={2.8}
                    fill="rgba(255,255,255,0.88)"
                  />
                </G>

                {/* Neon Energy Paddle */}
                <G>
                  <Rect
                    x={paddleX}
                    y={PADDLE_Y}
                    width={paddleW}
                    height={PADDLE_H}
                    rx={7.5}
                    fill="url(#paddleGrad)"
                    stroke="#FFFFFF"
                    strokeWidth={1.8}
                  />
                  <Rect
                    x={paddleX + 8}
                    y={PADDLE_Y + 2.5}
                    width={Math.max(8, paddleW - 16)}
                    height={3}
                    rx={1.5}
                    fill="rgba(255,255,255,0.65)"
                  />
                </G>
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
              ? 'Slide your energy paddle to smash neon bricks! Catch WIDE & +50 capsules and build combos.'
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
    gap: 5,
    backgroundColor: Colors.surface,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
  },
  comboPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.surface,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
  },
  comboText: {
    ...Typography.badge,
    fontSize: 11,
    color: Colors.textPrimary,
  },
  stageWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: Spacing.md,
  },
  stage: {
    width: STAGE_W,
    height: STAGE_H,
    backgroundColor: '#070B14',
    borderRadius: Radii.xl,
    borderWidth: 2.5,
    borderColor: '#38BDF8',
    overflow: 'hidden',
  },
});
