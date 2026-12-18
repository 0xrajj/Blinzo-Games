import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  GestureResponderEvent,
  LayoutChangeEvent,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  Line,
  Polyline,
  RadialGradient,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Typography } from '@/theme';

interface Pt {
  x: number;
  y: number;
}

interface FruitOrb {
  id: number;
  x: number;
  y: number;
  color: string;
  r: number;
}

interface SnakeEntity {
  id: number;
  name: string;
  isHuman: boolean;
  color: string;
  stripeColor: string;
  headColor: string;
  x: number;
  y: number;
  angle: number;
  targetAngle: number | null;
  speed: number;
  targetLen: number;
  body: Pt[];
  alive: boolean;
  aiTimer: number;
}

const FRUIT_COLORS = ['#EF4444', '#F97316', '#FACC15', '#EC4899', '#22C55E', '#A855F7'];
const SNAKE_PALETTES = [
  { name: 'You', color: '#0EA5E9', stripe: '#7DD3FC', head: '#BAE6FD' },
  { name: 'Viper', color: '#F43F5E', stripe: '#FDA4AF', head: '#FFE4E6' },
  { name: 'Mamba', color: '#EAB308', stripe: '#FEF08A', head: '#FEF9C3' },
  { name: 'Cobra', color: '#10B981', stripe: '#6EE7B7', head: '#D1FAE5' },
];

const FRUIT_COUNT = 20;
const SEG_STEP = 9;
const MAX_SEGS = 34;

function spawnFruit(id: number, w: number, h: number): FruitOrb {
  return {
    id,
    x: 24 + Math.random() * Math.max(40, w - 48),
    y: 24 + Math.random() * Math.max(40, h - 48),
    color: FRUIT_COLORS[id % FRUIT_COLORS.length],
    r: 6 + (id % 3),
  };
}

function createInitialArena(
  w: number,
  h: number,
  isFriendMode: boolean,
  difficulty: 'easy' | 'medium' | 'hard'
) {
  const aiSpeed = difficulty === 'easy' ? 115 : difficulty === 'hard' ? 165 : 138;
  const spawns: Array<{ x: number; y: number; angle: number }> = [
    { x: w * 0.5, y: h * 0.78, angle: -Math.PI / 2 },
    { x: w * 0.5, y: h * 0.22, angle: Math.PI / 2 },
    { x: w * 0.2, y: h * 0.45, angle: 0 },
    { x: w * 0.8, y: h * 0.45, angle: Math.PI },
  ];

  const snakes: SnakeEntity[] = spawns.map((sp, i) => {
    const pal = SNAKE_PALETTES[i];
    const isHuman = i === 0 || (isFriendMode && i === 1);
    const body: Pt[] = [];
    for (let k = 0; k < 10; k++) {
      body.push({
        x: sp.x - Math.cos(sp.angle) * k * SEG_STEP,
        y: sp.y - Math.sin(sp.angle) * k * SEG_STEP,
      });
    }
    return {
      id: i,
      name: i === 1 && isFriendMode ? 'P2' : pal.name,
      isHuman,
      color: pal.color,
      stripeColor: pal.stripe,
      headColor: pal.head,
      x: sp.x,
      y: sp.y,
      angle: sp.angle,
      targetAngle: null,
      speed: isHuman ? 160 : aiSpeed,
      targetLen: 10,
      body,
      alive: true,
      aiTimer: 0,
    };
  });

  const fruits: FruitOrb[] = [];
  for (let i = 0; i < FRUIT_COUNT; i++) {
    fruits.push(spawnFruit(i + 1, w, h));
  }

  return { snakes, fruits, nextFruitId: FRUIT_COUNT + 1 };
}

function normalizeAngleDiff(target: number, current: number): number {
  let d = target - current;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

const StaticArenaBg = React.memo<{ w: number; h: number }>(({ w, h }) => (
  <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
    <Defs>
      <RadialGradient id="snakeArenaBg" cx="50%" cy="50%" r="72%">
        <Stop offset="0%" stopColor="#0F2E2A" />
        <Stop offset="65%" stopColor="#081C1B" />
        <Stop offset="100%" stopColor="#030D0E" />
      </RadialGradient>
    </Defs>
    <Rect x={0} y={0} width={w} height={h} fill="url(#snakeArenaBg)" />
    {Array.from({ length: Math.ceil(w / 48) }).map((_, i) => (
      <Line
        key={`vg-${i}`}
        x1={i * 48}
        y1={0}
        x2={i * 48}
        y2={h}
        stroke="rgba(52, 211, 153, 0.06)"
        strokeWidth={1}
      />
    ))}
    {Array.from({ length: Math.ceil(h / 48) }).map((_, i) => (
      <Line
        key={`hg-${i}`}
        x1={0}
        y1={i * 48}
        x2={w}
        y2={i * 48}
        stroke="rgba(52, 211, 153, 0.06)"
        strokeWidth={1}
      />
    ))}
    <Rect
      x={4}
      y={4}
      width={Math.max(10, w - 8)}
      height={Math.max(10, h - 8)}
      rx={14}
      fill="none"
      stroke="rgba(52, 211, 153, 0.32)"
      strokeWidth={3}
    />
  </Svg>
));

export const SnakeArenaGame: React.FC = () => {
  const router = useRouter();
  const { recordGameResult, selectedPlayMode, selectedDifficulty } = useBlinzo();
  const isFriendMode = selectedPlayMode === 'friend';

  const [size, setSize] = useState({ w: 360, h: 540 });
  const sizeRef = useRef({ w: 360, h: 540 });

  const [score, setScore] = useState(0);
  const [aliveCount, setAliveCount] = useState(4);
  const [p1Length, setP1Length] = useState(10);
  const [showConfetti, setShowConfetti] = useState(false);
  const [renderState, setRenderState] = useState<{
    snakes: SnakeEntity[];
    fruits: FruitOrb[];
  }>(() => {
    const init = createInitialArena(360, 540, isFriendMode, selectedDifficulty);
    return { snakes: init.snakes, fruits: init.fruits };
  });

  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    title?: string;
    subtitle?: string;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const simRef = useRef({
    playing: false,
    ...createInitialArena(360, 540, isFriendMode, selectedDifficulty),
    score: 0,
    lastScoreUi: 0,
    lastAliveUi: 4,
    lastLenUi: 10,
    growthTimer: 0,
    lastTime: 0,
  });

  const keysRef = useRef<Record<string, boolean>>({});
  const pointerDownRef = useRef(false);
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

  const resetArena = useCallback(
    (showIntro = false) => {
      const { w, h } = sizeRef.current;
      const fresh = createInitialArena(w, h, isFriendMode, selectedDifficulty);
      simRef.current = {
        playing: !showIntro,
        ...fresh,
        score: 0,
        lastScoreUi: 0,
        lastAliveUi: fresh.snakes.length,
        lastLenUi: 10,
        growthTimer: 0,
        lastTime: 0,
      };
      setScore(0);
      setAliveCount(fresh.snakes.length);
      setP1Length(10);
      setShowConfetti(false);
      setRenderState({ snakes: fresh.snakes, fruits: fresh.fruits });
      setOverlay({ visible: showIntro, mode: 'intro' });
    },
    [isFriendMode, selectedDifficulty]
  );

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onDown = (e: KeyboardEvent) => {
      keysRef.current[e.key.toLowerCase()] = true;
    };
    const onUp = (e: KeyboardEvent) => {
      keysRef.current[e.key.toLowerCase()] = false;
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, []);

  useEffect(() => {
    const tick = (now: number) => {
      const s = simRef.current;
      const { w, h } = sizeRef.current;

      if (s.playing) {
        if (s.lastTime === 0) s.lastTime = now;
        const dt = Math.min(0.04, (now - s.lastTime) / 1000);
        s.lastTime = now;

        // Time-to-time passive growth
        s.growthTimer += dt;
        if (s.growthTimer >= 4.5) {
          s.growthTimer = 0;
          for (const sn of s.snakes) {
            if (sn.alive && sn.targetLen < MAX_SEGS) sn.targetLen += 1;
          }
        }

        // Keyboard steering
        if (keysRef.current['a'] || (!isFriendMode && keysRef.current['arrowleft'])) {
          s.snakes[0].angle -= 5.0 * dt;
          s.snakes[0].targetAngle = null;
        }
        if (keysRef.current['d'] || (!isFriendMode && keysRef.current['arrowright'])) {
          s.snakes[0].angle += 5.0 * dt;
          s.snakes[0].targetAngle = null;
        }
        if (isFriendMode && s.snakes[1]?.alive) {
          if (keysRef.current['arrowleft']) {
            s.snakes[1].angle -= 5.0 * dt;
            s.snakes[1].targetAngle = null;
          }
          if (keysRef.current['arrowright']) {
            s.snakes[1].angle += 5.0 * dt;
            s.snakes[1].targetAngle = null;
          }
        }

        for (const sn of s.snakes) {
          if (!sn.alive) continue;

          if (sn.isHuman) {
            if (sn.targetAngle !== null) {
              const diff = normalizeAngleDiff(sn.targetAngle, sn.angle);
              sn.angle += Math.max(-9 * dt, Math.min(9 * dt, diff * 0.45));
            }
          } else {
            sn.aiTimer -= dt;
            if (sn.x < 42 || sn.x > w - 42 || sn.y < 42 || sn.y > h - 42) {
              sn.targetAngle = Math.atan2(h / 2 - sn.y, w / 2 - sn.x);
            } else if (sn.aiTimer <= 0) {
              sn.aiTimer = 0.35 + Math.random() * 0.45;
              let bestFruit: FruitOrb | null = null;
              let bestD = 999999;
              for (const f of s.fruits) {
                const d = (f.x - sn.x) ** 2 + (f.y - sn.y) ** 2;
                if (d < bestD) {
                  bestD = d;
                  bestFruit = f;
                }
              }
              if (bestFruit) {
                sn.targetAngle = Math.atan2(bestFruit.y - sn.y, bestFruit.x - sn.x);
              }
            }
            if (sn.targetAngle !== null) {
              const diff = normalizeAngleDiff(sn.targetAngle, sn.angle);
              sn.angle += Math.max(-4.5 * dt, Math.min(4.5 * dt, diff * 0.25));
            }
          }

          sn.x += Math.cos(sn.angle) * sn.speed * dt;
          sn.y += Math.sin(sn.angle) * sn.speed * dt;

          if (sn.x < 12) {
            sn.x = 12;
            sn.angle = Math.PI - sn.angle;
          } else if (sn.x > w - 12) {
            sn.x = w - 12;
            sn.angle = Math.PI - sn.angle;
          }
          if (sn.y < 12) {
            sn.y = 12;
            sn.angle = -sn.angle;
          } else if (sn.y > h - 12) {
            sn.y = h - 12;
            sn.angle = -sn.angle;
          }

          // Smooth continuous head + segment trail regardless of FPS!
          sn.body[0] = { x: sn.x, y: sn.y };
          if (sn.body.length < 2 || Math.hypot(sn.x - sn.body[1].x, sn.y - sn.body[1].y) >= SEG_STEP) {
            sn.body.unshift({ x: sn.x, y: sn.y });
            while (sn.body.length > sn.targetLen) {
              sn.body.pop();
            }
          }

          // Eat fruits!
          for (let fi = 0; fi < s.fruits.length; fi++) {
            const f = s.fruits[fi];
            if (Math.hypot(sn.x - f.x, sn.y - f.y) < 16 + f.r) {
              s.fruits[fi] = spawnFruit(s.nextFruitId++, w, h);
              if (sn.targetLen < MAX_SEGS) sn.targetLen += 2;
              if (sn.id === 0) {
                s.score += 10;
                AudioService.playEffect('coin');
              }
            }
          }
        }

        // Snake-bites-snake collision check
        for (const attacker of s.snakes) {
          if (!attacker.alive) continue;
          for (const target of s.snakes) {
            if (!target.alive || target.id === attacker.id) continue;
            let hitBody = false;
            for (let k = 1; k < target.body.length; k++) {
              const seg = target.body[k];
              if (Math.hypot(attacker.x - seg.x, attacker.y - seg.y) < 15) {
                hitBody = true;
                break;
              }
            }
            if (hitBody) {
              attacker.alive = false;
              if (target.id === 0) {
                s.score += 50;
              }
              AudioService.playEffect('pop');
              break;
            }
          }
        }

        const aliveSnakes = s.snakes.filter((sn) => sn.alive);
        if (s.score !== s.lastScoreUi) {
          s.lastScoreUi = s.score;
          setScore(s.score);
        }
        if (aliveSnakes.length !== s.lastAliveUi) {
          s.lastAliveUi = aliveSnakes.length;
          setAliveCount(aliveSnakes.length);
        }
        if (s.snakes[0].targetLen !== s.lastLenUi) {
          s.lastLenUi = s.snakes[0].targetLen;
          setP1Length(s.snakes[0].targetLen);
        }

        setRenderState({
          snakes: s.snakes.map((sn) => ({ ...sn, body: [...sn.body] })),
          fruits: [...s.fruits],
        });

        const p1Alive = s.snakes[0].alive;
        const p2Alive = isFriendMode ? s.snakes[1].alive : false;

        if (!p1Alive && !p2Alive) {
          s.playing = false;
          AudioService.playEffect('gameover');
          const coins = Math.max(3, Math.floor(s.score / 20));
          recordGameResult({
            gameId: 'snakeArena',
            score: s.score,
            coinsEarned: coins,
            won: false,
          });
          setOverlay({
            visible: true,
            mode: 'gameover',
            title: 'Bitten!',
            subtitle: `You grew to length ${s.snakes[0].targetLen} and scored ${s.score} pts!`,
            coinsEarned: coins,
          });
        } else if (aliveSnakes.length === 1) {
          s.playing = false;
          const winner = aliveSnakes[0];
          const finalScore = s.score + 120;
          setScore(finalScore);
          setShowConfetti(true);
          AudioService.playEffect('victory');
          recordGameResult({
            gameId: 'snakeArena',
            score: finalScore,
            coinsEarned: 35,
            won: true,
          });
          setOverlay({
            visible: true,
            mode: 'victory',
            title: `${winner.name} Rules the Arena!`,
            subtitle: `Last snake standing at length ${winner.targetLen}!`,
            coinsEarned: 35,
          });
        }
      } else {
        s.lastTime = 0;
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return stopLoop;
  }, [isFriendMode, recordGameResult, stopLoop]);

  const steerAt = (x: number, y: number) => {
    const s = simRef.current;
    if (!s.playing) return;
    const { h } = sizeRef.current;

    if (isFriendMode && y < h / 2 && s.snakes[1]?.alive) {
      const sn = s.snakes[1];
      const ang = Math.atan2(y - sn.y, x - sn.x);
      sn.targetAngle = ang;
      sn.angle += normalizeAngleDiff(ang, sn.angle) * 0.45;
    } else if (s.snakes[0]?.alive) {
      const sn = s.snakes[0];
      const ang = Math.atan2(y - sn.y, x - sn.x);
      sn.targetAngle = ang;
      sn.angle += normalizeAngleDiff(ang, sn.angle) * 0.45;
    }
  };

  const handleTouch = (e: GestureResponderEvent) => {
    const touches = e.nativeEvent.touches?.length
      ? e.nativeEvent.touches
      : [e.nativeEvent];
    for (const t of touches) {
      steerAt(t.locationX, t.locationY);
    }
  };

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 120 && height > 220) {
      sizeRef.current = { w: width, h: height };
      setSize({ w: width, h: height });
      if (!simRef.current.playing && simRef.current.score === 0) {
        const fresh = createInitialArena(width, height, isFriendMode, selectedDifficulty);
        simRef.current.snakes = fresh.snakes;
        simRef.current.fruits = fresh.fruits;
        simRef.current.nextFruitId = fresh.nextFruitId;
        setRenderState({ snakes: fresh.snakes, fruits: fresh.fruits });
      }
    }
  };

  return (
    <View style={styles.root}>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Snake Arena"
          levelLabel={`LEN ${p1Length} • ${aliveCount} ALIVE`}
          score={score}
          accentColor={Colors.mint}
          onPause={() => {
            simRef.current.playing = false;
            setOverlay({ visible: true, mode: 'paused' });
          }}
          onRestart={() => resetArena(false)}
        />

        <View
          style={styles.fullArena}
          onLayout={onLayout}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={handleTouch}
          onResponderMove={handleTouch}
          {...(Platform.OS === 'web'
            ? ({
                onPointerDown: (e: { nativeEvent: { offsetX: number; offsetY: number } }) => {
                  pointerDownRef.current = true;
                  steerAt(e.nativeEvent.offsetX, e.nativeEvent.offsetY);
                },
                onPointerMove: (e: { nativeEvent: { offsetX: number; offsetY: number } }) => {
                  if (!pointerDownRef.current) return;
                  steerAt(e.nativeEvent.offsetX, e.nativeEvent.offsetY);
                },
                onPointerUp: () => {
                  pointerDownRef.current = false;
                },
              } as Record<string, unknown>)
            : {})}
        >
          <ConfettiBurst active={showConfetti} />
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <StaticArenaBg w={size.w} h={size.h} />
            <Svg width={size.w} height={size.h}>
              {/* Detailed Glossy Fruits with Glow & Green Leaf */}
              {renderState.fruits.map((f) => (
                <React.Fragment key={f.id}>
                  <Circle cx={f.x} cy={f.y} r={f.r + 4} fill={f.color} opacity={0.22} />
                  <Circle
                    cx={f.x}
                    cy={f.y}
                    r={f.r}
                    fill={f.color}
                    stroke="#FFFFFF"
                    strokeWidth={1.3}
                  />
                  <Ellipse
                    cx={f.x + 2}
                    cy={f.y - f.r - 1.5}
                    rx={3.2}
                    ry={1.8}
                    fill="#22C55E"
                  />
                  <Circle
                    cx={f.x - f.r * 0.32}
                    cy={f.y - f.r * 0.32}
                    r={f.r * 0.28}
                    fill="rgba(255,255,255,0.7)"
                  />
                </React.Fragment>
              ))}

              {/* Detailed Patterned Snakes with Directional Eyes, Tongue & Name */}
              {renderState.snakes.map((sn) => {
                if (!sn.alive || sn.body.length === 0) return null;
                const strokeW = Math.min(24, 14 + sn.targetLen * 0.12);
                const headR = strokeW * 0.58;
                const pts = sn.body.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
                const cosA = Math.cos(sn.angle);
                const sinA = Math.sin(sn.angle);
                const perpX = -sinA;
                const perpY = cosA;

                const eyeFwd = headR * 0.28;
                const eyeSpread = headR * 0.48;
                const eye1X = sn.x + cosA * eyeFwd + perpX * eyeSpread;
                const eye1Y = sn.y + sinA * eyeFwd + perpY * eyeSpread;
                const eye2X = sn.x + cosA * eyeFwd - perpX * eyeSpread;
                const eye2Y = sn.y + sinA * eyeFwd - perpY * eyeSpread;

                return (
                  <React.Fragment key={sn.id}>
                    {/* Outer Glow */}
                    <Polyline
                      points={pts}
                      fill="none"
                      stroke={sn.color}
                      strokeWidth={strokeW + 6}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity={0.22}
                    />
                    {/* Main Snake Body */}
                    <Polyline
                      points={pts}
                      fill="none"
                      stroke={sn.color}
                      strokeWidth={strokeW}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {/* Dorsal Pattern Stripes */}
                    <Polyline
                      points={pts}
                      fill="none"
                      stroke={sn.stripeColor}
                      strokeWidth={strokeW * 0.42}
                      strokeDasharray="4 10"
                      strokeLinecap="round"
                      opacity={0.75}
                    />
                    {/* Cute Tongue */}
                    <Line
                      x1={sn.x + cosA * headR}
                      y1={sn.y + sinA * headR}
                      x2={sn.x + cosA * (headR + 7)}
                      y2={sn.y + sinA * (headR + 7)}
                      stroke="#FB7185"
                      strokeWidth={2.2}
                      strokeLinecap="round"
                    />
                    {/* Expressive Snake Head */}
                    <Circle
                      cx={sn.x}
                      cy={sn.y}
                      r={headR}
                      fill={sn.headColor}
                      stroke={sn.color}
                      strokeWidth={2.8}
                    />
                    {/* Eyes & Pupils looking forward */}
                    <Circle cx={eye1X} cy={eye1Y} r={3.6} fill="#FFFFFF" />
                    <Circle cx={eye2X} cy={eye2Y} r={3.6} fill="#FFFFFF" />
                    <Circle cx={eye1X + cosA * 1.2} cy={eye1Y + sinA * 1.2} r={1.8} fill="#0F172A" />
                    <Circle cx={eye2X + cosA * 1.2} cy={eye2Y + sinA * 1.2} r={1.8} fill="#0F172A" />
                    {/* Floating Name Tag */}
                    <SvgText
                      x={sn.x}
                      y={sn.y - headR - 6}
                      fontSize="10"
                      fontWeight="800"
                      fill="#FFFFFF"
                      textAnchor="middle"
                    >
                      {sn.name}
                    </SvgText>
                  </React.Fragment>
                );
              })}
            </Svg>

            <View style={styles.hintPill}>
              <Text style={styles.hintText}>
                {isFriendMode
                  ? 'P2 (Top) vs P1 (Bottom) • Make rivals hit your body!'
                  : 'Touch or drag anywhere to steer!'}
              </Text>
            </View>
          </View>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          showDifficulty
          title={overlay.title ?? (overlay.mode === 'intro' ? 'Snake Arena' : 'Game Paused')}
          subtitle={
            overlay.subtitle ??
            (overlay.mode === 'intro'
              ? isFriendMode
                ? 'Full-screen 2-Player + Bot Snake Battle! Eat fruits to grow bigger. Any snake that bites another snake’s body is eliminated!'
                : 'Slither across the whole screen! Eat glowing fruits to grow larger over time and cut off rival snakes so they crash into your body!'
              : 'Ready to slither back into the arena?')
          }
          score={overlay.mode === 'gameover' || overlay.mode === 'victory' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          stars={overlay.mode === 'victory' ? 3 : undefined}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Enter Arena'
              : overlay.mode === 'paused'
                ? 'Resume'
                : 'Play Again'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro' || overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
              simRef.current.playing = true;
            } else {
              resetArena(false);
            }
          }}
          secondaryLabel={overlay.mode === 'paused' ? 'Restart' : undefined}
          onSecondary={overlay.mode === 'paused' ? () => resetArena(false) : undefined}
          tertiaryLabel={overlay.mode !== 'intro' ? 'Back to Hub' : undefined}
          onTertiary={overlay.mode !== 'intro' ? () => router.back() : undefined}
        />
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  safeArea: { flex: 1 },
  fullArena: {
    flex: 1,
    width: '100%',
    backgroundColor: '#020617',
  },
  hintPill: {
    position: 'absolute',
    bottom: 12,
    alignSelf: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  hintText: {
    ...Typography.caption,
    color: '#E0F2FE',
    fontSize: 11,
  },
});
