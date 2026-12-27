import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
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
  Polygon,
  Polyline,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

type Dir = 'up' | 'down' | 'left' | 'right';
type MirrorKind = '/' | '\\';

interface MirrorCell {
  row: number;
  col: number;
  kind: MirrorKind;
}

interface LaserLevel {
  id: number;
  name: string;
  gridSize: number;
  emitter: { row: number; col: number; dir: Dir };
  target: { row: number; col: number };
  walls: Array<{ row: number; col: number }>;
  mirrors: MirrorCell[];
  baseCoins: number;
}

function mulberry32LB(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mirrorForTurn(inDir: Dir, outDir: Dir): MirrorKind {
  // '/' reflects: right<->up, left<->down
  // '\' reflects: right<->down, left<->up
  if (
    (inDir === 'right' && outDir === 'up') ||
    (inDir === 'up' && outDir === 'right') ||
    (inDir === 'left' && outDir === 'down') ||
    (inDir === 'down' && outDir === 'left')
  ) {
    return '/';
  }
  return '\\';
}

const LB_NAMES = [
  'Prism Gate',
  'Neon Turn',
  'Optic Vault',
  'Mirror Maze',
  'Beam Shift',
  'Crystal Loop',
  'Laser Arc',
  'Photon Grid',
  'Star Array',
  'Apex Lens',
];

const LASER_LEVELS: LaserLevel[] = [];

// Deterministically generate complex, 100% guaranteed-solvable Levels 1..100
for (let id = 1; id <= 100; id++) {
  const rand = mulberry32LB(id * 8273 + 509);
  const gridSize = id <= 35 ? 6 : id <= 70 ? 7 : 8;
  const targetCorners = Math.min(9, 5 + Math.floor(id / 22));

  let emitter = { row: gridSize - 1, col: 0, dir: 'right' as Dir };
  let target = { row: 0, col: gridSize - 1 };
  let mirrors: MirrorCell[] = [];
  const walls: Array<{ row: number; col: number }> = [];

  for (let attempt = 0; attempt < 25; attempt++) {
    const startSide = Math.floor(rand() * 4);
    const eRow = startSide === 0 ? gridSize - 1 : startSide === 1 ? 0 : Math.floor(rand() * gridSize);
    const eCol = startSide === 2 ? 0 : startSide === 3 ? gridSize - 1 : Math.floor(rand() * gridSize);
    const eDir: Dir =
      startSide === 0 ? 'up' : startSide === 1 ? 'down' : startSide === 2 ? 'right' : 'left';

    const pathSet = new Set<string>([`${eRow},${eCol}`]);
    const cornerMirrors: MirrorCell[] = [];
    let r = eRow;
    let c = eCol;
    let dir: Dir = eDir;
    let ok = true;

    for (let seg = 0; seg <= targetCorners; seg++) {
      const dr = dir === 'up' ? -1 : dir === 'down' ? 1 : 0;
      const dc = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;

      // Collect free cells along current ray
      const freeSteps: Array<{ r: number; c: number }> = [];
      let rr = r + dr;
      let cc = c + dc;
      while (rr >= 0 && rr < gridSize && cc >= 0 && cc < gridSize) {
        if (pathSet.has(`${rr},${cc}`)) break;
        freeSteps.push({ r: rr, c: cc });
        rr += dr;
        cc += dc;
      }
      if (freeSteps.length === 0) {
        ok = false;
        break;
      }

      const pick =
        seg === targetCorners
          ? freeSteps[freeSteps.length - 1]
          : freeSteps[Math.floor(rand() * freeSteps.length)];

      // Mark traversed cells along segment
      let tr = r + dr;
      let tc = c + dc;
      while (tr !== pick.r || tc !== pick.c) {
        pathSet.add(`${tr},${tc}`);
        tr += dr;
        tc += dc;
      }
      pathSet.add(`${pick.r},${pick.c}`);
      r = pick.r;
      c = pick.c;

      if (seg < targetCorners) {
        const perp: Dir[] = dir === 'left' || dir === 'right' ? ['up', 'down'] : ['left', 'right'];
        const nextDir = perp[Math.floor(rand() * perp.length)];
        const exactKind = mirrorForTurn(dir, nextDir);
        // Scramble initial mirror orientation randomly so player must solve it
        const scrambled: MirrorKind =
          rand() < 0.72 ? (exactKind === '/' ? '\\' : '/') : exactKind;
        cornerMirrors.push({ row: r, col: c, kind: scrambled });
        dir = nextDir;
      }
    }

    if (ok && cornerMirrors.length >= 2 && (r !== eRow || c !== eCol)) {
      emitter = { row: eRow, col: eCol, dir: eDir };
      target = { row: r, col: c };
      mirrors = cornerMirrors;

      // Sprinkle non-blocking walls strictly off the beam path
      const wallTarget = Math.min(4, 1 + Math.floor(id / 25));
      for (let w = 0; w < wallTarget * 6 && walls.length < wallTarget; w++) {
        const wr = Math.floor(rand() * gridSize);
        const wc = Math.floor(rand() * gridSize);
        if (pathSet.has(`${wr},${wc}`)) continue;
        if (walls.some((it) => it.row === wr && it.col === wc)) continue;
        walls.push({ row: wr, col: wc });
      }
      break;
    }
  }

  LASER_LEVELS.push({
    id,
    name: `${LB_NAMES[(id - 5) % LB_NAMES.length]} ${Math.floor((id - 1) / 10) + 1}`,
    gridSize,
    emitter,
    target,
    walls,
    mirrors,
    baseCoins: 25 + Math.floor(id / 5) * 5,
  });
}

const DELTA: Record<Dir, { dr: number; dc: number }> = {
  up: { dr: -1, dc: 0 },
  down: { dr: 1, dc: 0 },
  left: { dr: 0, dc: -1 },
  right: { dr: 0, dc: 1 },
};

function reflect(dir: Dir, mirror: MirrorKind): Dir {
  if (mirror === '/') {
    if (dir === 'right') return 'up';
    if (dir === 'up') return 'right';
    if (dir === 'left') return 'down';
    return 'left';
  }
  if (dir === 'right') return 'down';
  if (dir === 'down') return 'right';
  if (dir === 'left') return 'up';
  return 'left';
}

const OpticGridLines = React.memo(
  ({ gridSize, cellSize, gridPx }: { gridSize: number; cellSize: number; gridPx: number }) => (
    <>
      {Array.from({ length: gridSize + 1 }).map((_, i) => (
        <React.Fragment key={i}>
          <Line
            x1={i * cellSize}
            y1={0}
            x2={i * cellSize}
            y2={gridPx}
            stroke="rgba(56, 189, 248, 0.16)"
            strokeWidth={1}
          />
          <Line
            x1={0}
            y1={i * cellSize}
            x2={gridPx}
            y2={i * cellSize}
            stroke="rgba(56, 189, 248, 0.16)"
            strokeWidth={1}
          />
        </React.Fragment>
      ))}
    </>
  )
);

export const LaserBounceGame: React.FC = () => {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const { gameProgress, recordGameResult } = useBlinzo();
  const unlocked = Math.min(LASER_LEVELS.length, gameProgress.laserBounce.unlockedLevel);

  const [levelIdx, setLevelIdx] = useState(() => Math.max(0, unlocked - 1));
  const level = LASER_LEVELS[levelIdx] ?? LASER_LEVELS[0];

  const [mirrors, setMirrors] = useState<MirrorCell[]>(level.mirrors);
  const [moves, setMoves] = useState(0);
  const [score, setScore] = useState(0);
  const [showPicker, setShowPicker] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const [pulsePhase, setPulsePhase] = useState(1); // 0..1 continuous step-by-step light pulse
  const [pulseTick, setPulseTick] = useState(0);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });
  const rafRef = useRef<number | null>(null);
  const winLockRef = useRef(false);
  const winTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const boardW = Math.min(width - 14, height - 245, 440);
  const cellSize = Math.floor(boardW / level.gridSize);

  const triggerBeamReplay = useCallback(() => {
    setPulsePhase(0);
    setPulseTick((t) => t + 1);
  }, []);

  const loadLevel = useCallback(
    (idx: number, showIntro = false) => {
      if (winTimerRef.current) {
        clearTimeout(winTimerRef.current);
        winTimerRef.current = null;
      }
      winLockRef.current = false;
      const lvl = LASER_LEVELS[idx] ?? LASER_LEVELS[0];
      setLevelIdx(idx);
      setMirrors(lvl.mirrors.map((m) => ({ ...m })));
      setMoves(0);
      setShowConfetti(false);
      setOverlay({ visible: showIntro, mode: 'intro' });
      triggerBeamReplay();
    },
    [triggerBeamReplay]
  );

  const trace = useMemo(() => {
    const points: Array<{ x: number; y: number }> = [];
    const center = (r: number, c: number) => ({
      x: c * cellSize + cellSize / 2,
      y: r * cellSize + cellSize / 2,
    });

    let r = level.emitter.row;
    let c = level.emitter.col;
    let dir = level.emitter.dir;
    points.push(center(r, c));

    let hitTarget = false;
    const seen = new Set<string>();

    for (let step = 0; step < 40; step++) {
      const stateKey = `${r},${c},${dir}`;
      if (seen.has(stateKey)) break;
      seen.add(stateKey);

      r += DELTA[dir].dr;
      c += DELTA[dir].dc;

      if (r < 0 || r >= level.gridSize || c < 0 || c >= level.gridSize) {
        const prev = points[points.length - 1];
        points.push({
          x: prev.x + DELTA[dir].dc * (cellSize * 0.55),
          y: prev.y + DELTA[dir].dr * (cellSize * 0.55),
        });
        break;
      }

      if (level.walls.some((w) => w.row === r && w.col === c)) {
        const prev = points[points.length - 1];
        points.push({
          x: prev.x + DELTA[dir].dc * (cellSize * 0.45),
          y: prev.y + DELTA[dir].dr * (cellSize * 0.45),
        });
        break;
      }

      points.push(center(r, c));

      if (level.target.row === r && level.target.col === c) {
        hitTarget = true;
        break;
      }

      const m = mirrors.find((item) => item.row === r && item.col === c);
      if (m) {
        dir = reflect(dir, m.kind);
      }
    }

    return {
      points,
      pointsStr: points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
      hitTarget,
    };
  }, [cellSize, level, mirrors]);

  const handleToggleMirror = (row: number, col: number) => {
    if (overlay.visible || winLockRef.current) return;
    const idx = mirrors.findIndex((m) => m.row === row && m.col === col);
    if (idx === -1) return;

    AudioService.playEffect('tap');
    setMoves((mv) => mv + 1);
    const nextMirrors = mirrors.map((m, i) =>
      i === idx ? { ...m, kind: (m.kind === '/' ? '\\' : '/') as MirrorKind } : m
    );
    setMirrors(nextMirrors);
    triggerBeamReplay();

    // Check win on next state synchronously using trace logic
    let r = level.emitter.row;
    let c = level.emitter.col;
    let dir = level.emitter.dir;
    let won = false;
    const seen = new Set<string>();
    for (let step = 0; step < 40; step++) {
      const k = `${r},${c},${dir}`;
      if (seen.has(k)) break;
      seen.add(k);
      r += DELTA[dir].dr;
      c += DELTA[dir].dc;
      if (r < 0 || r >= level.gridSize || c < 0 || c >= level.gridSize) break;
      if (level.walls.some((w) => w.row === r && w.col === c)) break;
      if (level.target.row === r && level.target.col === c) {
        won = true;
        break;
      }
      const m = nextMirrors.find((item) => item.row === r && item.col === c);
      if (m) dir = reflect(dir, m.kind);
    }

    if (won) {
      winLockRef.current = true;
      const earned = score + 100 + level.id * 35;
      setScore(earned);
      triggerBeamReplay();
      recordGameResult({
        gameId: 'laserBounce',
        score: earned,
        coinsEarned: level.baseCoins,
        levelCompleted: level.id,
        won: true,
      });

      // Wait for the FULL final green laser beam to finish stepping through every mirror!
      let segCount = 1;
      let tr = level.emitter.row;
      let tc = level.emitter.col;
      let tdir = level.emitter.dir;
      const vseen = new Set<string>();
      for (let s = 0; s < 40; s++) {
        const k = `${tr},${tc},${tdir}`;
        if (vseen.has(k)) break;
        vseen.add(k);
        tr += DELTA[tdir].dr;
        tc += DELTA[tdir].dc;
        segCount++;
        if (tr === level.target.row && tc === level.target.col) break;
        const mm = nextMirrors.find((it) => it.row === tr && it.col === tc);
        if (mm) tdir = reflect(tdir, mm.kind);
      }
      const revealMs = Math.max(900, Math.min(2400, segCount * 320)) + 260;

      if (winTimerRef.current) clearTimeout(winTimerRef.current);
      winTimerRef.current = setTimeout(() => {
        setShowConfetti(true);
        AudioService.playEffect('victory');
        setOverlay({
          visible: true,
          mode: 'victory',
          coinsEarned: level.baseCoins,
        });
        winTimerRef.current = null;
      }, revealMs);
    }
  };

  // Smooth step-by-step photon light travel animation along the laser path
  useEffect(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const segCount = Math.max(1, trace.points.length - 1);
    const durationMs = Math.max(550, Math.min(2200, segCount * 320));
    const start = Date.now();

    const step = () => {
      const elapsed = Date.now() - start;
      // Continuously replay a subtle photon pulse after initial beam draw completes
      const p = (elapsed % (durationMs + 450)) / durationMs;
      setPulsePhase(Math.min(1, p));
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [pulseTick, trace.points.length]);

  const partialBeam = useMemo(() => {
    const pts = trace.points;
    if (pts.length < 2) return { dStr: trace.pointsStr, head: pts[0] ?? { x: 0, y: 0 }, bounces: [] as Array<{ x: number; y: number }> };

    const cum: number[] = [0];
    for (let i = 1; i < pts.length; i++) {
      cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    }
    const total = Math.max(1, cum[cum.length - 1]);
    const targetDist = total * Math.max(0.02, Math.min(1, pulsePhase));

    const out: Array<{ x: number; y: number }> = [pts[0]];
    const bounces: Array<{ x: number; y: number }> = [];
    for (let i = 1; i < pts.length; i++) {
      if (cum[i] <= targetDist) {
        out.push(pts[i]);
        if (i < pts.length - 1) bounces.push(pts[i]);
      } else {
        const segLen = Math.max(1e-4, cum[i] - cum[i - 1]);
        const frac = (targetDist - cum[i - 1]) / segLen;
        out.push({
          x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * frac,
          y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * frac,
        });
        break;
      }
    }
    return {
      dStr: out.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
      head: out[out.length - 1],
      bounces,
    };
  }, [pulsePhase, trace.points, trace.pointsStr]);

  const gridPx = cellSize * level.gridSize;
  const hasNext = levelIdx < LASER_LEVELS.length - 1;

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Laser Bounce"
          levelLabel={`LVL ${level.id} • ${level.name}`}
          score={score}
          accentColor={Colors.electricBlue}
          onPause={() => setOverlay({ visible: true, mode: 'paused' })}
          onRestart={() => loadLevel(levelIdx, false)}
        />

        {/* Level Selector & Moves Telemetry */}
        <View style={styles.topBar}>
          <Pressable
            onPress={() => {
              AudioService.playEffect('select');
              setShowPicker(true);
            }}
            style={styles.lvlPillActive}
          >
            <Text style={[styles.lvlPillText, { color: '#FFFFFF' }]}>
              Levels ({unlocked}/{LASER_LEVELS.length}) ▾
            </Text>
          </Pressable>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Pressable
              onPress={() => {
                AudioService.playEffect('tap');
                triggerBeamReplay();
              }}
              style={[styles.movesBadge, { borderColor: '#38BDF8', borderWidth: 1 }]}
            >
              <Ionicons name="play-circle" size={14} color="#38BDF8" />
              <Text style={[styles.movesText, { color: '#38BDF8' }]}>REPLAY</Text>
            </Pressable>
            <View style={styles.movesBadge}>
              <Ionicons name="git-compare-outline" size={13} color={Colors.cyanLight} />
              <Text style={styles.movesText}>MOVES {moves}</Text>
            </View>
          </View>
        </View>

        <Modal visible={showPicker} transparent animationType="fade" onRequestClose={() => setShowPicker(false)}>
          <Pressable
            style={{
              flex: 1,
              backgroundColor: 'rgba(15,23,42,0.6)',
              alignItems: 'center',
              justifyContent: 'center',
              padding: Spacing.lg,
            }}
            onPress={() => setShowPicker(false)}
          >
            <Pressable
              style={[
                {
                  width: '100%',
                  maxWidth: 360,
                  maxHeight: '78%',
                  backgroundColor: '#FFFFFF',
                  borderRadius: Radii.xl,
                  padding: Spacing.lg,
                },
                Shadows.floating,
              ]}
              onPress={(e) => e.stopPropagation()}
            >
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: Spacing.md,
                }}
              >
                <Text style={{ ...Typography.cardTitle, color: Colors.textPrimary }}>
                  Select Level (1–100)
                </Text>
                <Pressable onPress={() => setShowPicker(false)} hitSlop={8}>
                  <Ionicons name="close" size={22} color="#334155" />
                </Pressable>
              </View>
              <ScrollView
                contentContainerStyle={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  gap: 8,
                  justifyContent: 'center',
                }}
              >
                {LASER_LEVELS.map((lvl, idx) => {
                  const locked = idx + 1 > unlocked;
                  return (
                    <Pressable
                      key={lvl.id}
                      disabled={locked}
                      onPress={() => {
                        setShowPicker(false);
                        AudioService.playEffect('select');
                        loadLevel(idx, false);
                      }}
                      style={{
                        width: 52,
                        height: 46,
                        borderRadius: Radii.md,
                        backgroundColor: idx === levelIdx ? '#0EA5E9' : '#F1F5F9',
                        alignItems: 'center',
                        justifyContent: 'center',
                        opacity: locked ? 0.45 : 1,
                      }}
                    >
                      {locked ? (
                        <Ionicons name="lock-closed" size={14} color="#94A3B8" />
                      ) : (
                        <>
                          <Text
                            style={{
                              ...Typography.badge,
                              fontSize: 13,
                              color: idx === levelIdx ? '#FFFFFF' : '#1E293B',
                            }}
                          >
                            {lvl.id}
                          </Text>
                          <Text
                            style={{
                              fontSize: 8.5,
                              fontWeight: '700',
                              color: idx === levelIdx ? '#E0F2FE' : '#64748B',
                              marginTop: -2,
                            }}
                          >
                            {lvl.gridSize}×{lvl.gridSize}
                          </Text>
                        </>
                      )}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </Pressable>
          </Pressable>
        </Modal>

        <Text style={styles.tipText}>
          Tap mirror tiles to flip (/ or \) and guide the laser into the crystal!
        </Text>

        <View style={styles.boardCenter}>
          <ConfettiBurst active={showConfetti} />
          <View style={[styles.board, Shadows.floating, { width: gridPx, height: gridPx }]}>
            <LinearGradient
              colors={['#090D16', '#0F172A', '#1E1B4B']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <Svg width={gridPx} height={gridPx} style={StyleSheet.absoluteFill}>
              <Defs>
                <RadialGradient id="emitterGrad" cx="35%" cy="30%" r="70%">
                  <Stop offset="0%" stopColor="#7DD3FC" />
                  <Stop offset="55%" stopColor="#2563EB" />
                  <Stop offset="100%" stopColor="#1E3A8A" />
                </RadialGradient>
                <RadialGradient id="crystalGrad" cx="35%" cy="30%" r="70%">
                  <Stop offset="0%" stopColor="#FFFFFF" />
                  <Stop offset="45%" stopColor={trace.hitTarget ? '#FACC15' : '#34D399'} />
                  <Stop offset="100%" stopColor={trace.hitTarget ? '#D97706' : '#059669'} />
                </RadialGradient>
              </Defs>

              {/* Memoized Sci-Fi Optic Grid Lines */}
              <OpticGridLines gridSize={level.gridSize} cellSize={cellSize} gridPx={gridPx} />

              {/* Faint Guide Track showing full path */}
              <Polyline
                points={trace.pointsStr}
                fill="none"
                stroke={trace.hitTarget ? 'rgba(16, 185, 129, 0.22)' : 'rgba(244, 63, 94, 0.18)'}
                strokeWidth={4}
                strokeDasharray="5 7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {/* Step-by-Step Animated Multi-Layer Neon Laser Beam */}
              <Polyline
                points={partialBeam.dStr}
                fill="none"
                stroke={trace.hitTarget ? 'rgba(16, 185, 129, 0.30)' : 'rgba(244, 63, 94, 0.32)'}
                strokeWidth={16}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <Polyline
                points={partialBeam.dStr}
                fill="none"
                stroke={trace.hitTarget ? '#10B981' : '#F43F5E'}
                strokeWidth={7.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <Polyline
                points={partialBeam.dStr}
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {/* Traveling Photon Light Pulse Orb */}
              <Circle
                cx={partialBeam.head.x}
                cy={partialBeam.head.y}
                r={12}
                fill={trace.hitTarget ? 'rgba(52, 211, 153, 0.45)' : 'rgba(251, 113, 133, 0.45)'}
              />
              <Circle
                cx={partialBeam.head.x}
                cy={partialBeam.head.y}
                r={5.5}
                fill="#FFFFFF"
              />

              {/* Reflection Node Sparks (light up as the beam reaches each mirror!) */}
              {partialBeam.bounces.map((pt, idx) => (
                <Circle
                  key={`node-${idx}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={5.5}
                  fill="#FDE047"
                  opacity={0.95}
                />
              ))}

              {/* 3D Emitter Cannon */}
              {(() => {
                const ex = level.emitter.col * cellSize + cellSize / 2;
                const ey = level.emitter.row * cellSize + cellSize / 2;
                const nx = DELTA[level.emitter.dir].dc;
                const ny = DELTA[level.emitter.dir].dr;
                return (
                  <G>
                    <Circle cx={ex} cy={ey} r={cellSize * 0.38} fill="rgba(37, 99, 235, 0.28)" />
                    <Line
                      x1={ex}
                      y1={ey}
                      x2={ex + nx * (cellSize * 0.36)}
                      y2={ey + ny * (cellSize * 0.36)}
                      stroke="#94A3B8"
                      strokeWidth={10}
                      strokeLinecap="round"
                    />
                    <Circle
                      cx={ex}
                      cy={ey}
                      r={cellSize * 0.3}
                      fill="url(#emitterGrad)"
                      stroke="#BAE6FD"
                      strokeWidth={2}
                    />
                    <Circle
                      cx={ex + nx * (cellSize * 0.26)}
                      cy={ey + ny * (cellSize * 0.26)}
                      r={4.5}
                      fill="#FACC15"
                    />
                  </G>
                );
              })()}

              {/* Faceted Crystal Target */}
              {(() => {
                const tx = level.target.col * cellSize + cellSize / 2;
                const ty = level.target.row * cellSize + cellSize / 2;
                const cr = cellSize * 0.34;
                return (
                  <G>
                    <Circle
                      cx={tx}
                      cy={ty}
                      r={cr + 8}
                      fill={trace.hitTarget ? 'rgba(250, 204, 21, 0.32)' : 'rgba(16, 185, 129, 0.24)'}
                    />
                    <Polygon
                      points={`${tx},${ty - cr} ${tx + cr * 0.72},${ty - cr * 0.72} ${tx + cr},${ty} ${tx + cr * 0.72},${ty + cr * 0.72} ${tx},${ty + cr} ${tx - cr * 0.72},${ty + cr * 0.72} ${tx - cr},${ty} ${tx - cr * 0.72},${ty - cr * 0.72}`}
                      fill="url(#crystalGrad)"
                      stroke="#FFFFFF"
                      strokeWidth={2}
                    />
                    <Circle cx={tx - 3} cy={ty - 3} r={cr * 0.24} fill="rgba(255,255,255,0.8)" />
                  </G>
                );
              })()}
            </Svg>

            {/* Interactive Overlay Cells for Walls & Mirrors */}
            {Array.from({ length: level.gridSize }).map((_, row) =>
              Array.from({ length: level.gridSize }).map((__, col) => {
                const isWall = level.walls.some((w) => w.row === row && w.col === col);
                const mirror = mirrors.find((m) => m.row === row && m.col === col);
                if (!isWall && !mirror) return null;

                return (
                  <Pressable
                    key={`${row}-${col}`}
                    onPress={() => mirror && handleToggleMirror(row, col)}
                    style={({ pressed }) => [
                      styles.cellOverlay,
                      {
                        left: col * cellSize + 4,
                        top: row * cellSize + 4,
                        width: cellSize - 8,
                        height: cellSize - 8,
                      },
                      isWall ? styles.wallCell : styles.mirrorCell,
                      pressed && mirror ? { transform: [{ scale: 0.94 }] } : null,
                    ]}
                  >
                    {isWall ? (
                      <Ionicons name="shield" size={22} color="#94A3B8" />
                    ) : (
                      <View
                        style={[
                          styles.mirrorBar,
                          {
                            transform: [
                              { rotate: mirror?.kind === '/' ? '-45deg' : '45deg' },
                            ],
                          },
                        ]}
                      >
                        <View style={styles.mirrorShine} />
                      </View>
                    )}
                  </Pressable>
                );
              })
            )}
          </View>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={
            overlay.mode === 'intro'
              ? 'Laser Bounce'
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : 'Crystal Energized!'
          }
          subtitle={
            overlay.mode === 'intro'
              ? 'Tap the blue mirror tiles to flip them between / and \\ until the laser beam strikes the green crystal!'
              : overlay.mode === 'paused'
                ? 'Resume or restart this mirror puzzle.'
                : `Brilliant optics! You solved "${level.name}".`
          }
          score={overlay.mode === 'victory' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          stars={overlay.mode === 'victory' ? 3 : undefined}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Start Puzzle'
              : overlay.mode === 'paused'
                ? 'Resume'
                : hasNext
                  ? 'Next Level'
                  : 'Play Again'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro' || overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
            } else {
              loadLevel(hasNext ? levelIdx + 1 : 0, false);
            }
          }}
          secondaryLabel={
            overlay.mode === 'paused' || overlay.mode === 'victory' ? 'Replay Level' : undefined
          }
          onSecondary={
            overlay.mode === 'paused' || overlay.mode === 'victory'
              ? () => loadLevel(levelIdx, false)
              : undefined
          }
          tertiaryLabel={overlay.mode !== 'intro' ? 'Back to Hub' : undefined}
          onTertiary={overlay.mode !== 'intro' ? () => router.back() : undefined}
        />
      </SafeAreaView>
    </UniverseBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.xs,
  },
  levelPills: {
    flexDirection: 'row',
    gap: 6,
  },
  lvlPill: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: Colors.surface,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lvlPillActive: {
    backgroundColor: Colors.electricBlue,
    borderColor: Colors.electricBlue,
  },
  lvlPillLocked: {
    opacity: 0.55,
  },
  lvlPillText: {
    ...Typography.badge,
    fontSize: 12,
    color: Colors.textPrimary,
  },
  movesBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.surface,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  movesText: {
    ...Typography.badge,
    fontSize: 11,
    color: Colors.textPrimary,
  },
  tipText: {
    ...Typography.caption,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginBottom: Spacing.sm,
    paddingHorizontal: Spacing.md,
  },
  boardCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  board: {
    backgroundColor: '#090D16',
    borderRadius: Radii.xl,
    borderWidth: 2.5,
    borderColor: '#38BDF8',
    overflow: 'hidden',
  },
  cellOverlay: {
    position: 'absolute',
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wallCell: {
    backgroundColor: '#1E293B',
    borderWidth: 1.5,
    borderBottomWidth: 3.5,
    borderColor: '#475569',
  },
  mirrorCell: {
    backgroundColor: 'rgba(14, 165, 233, 0.16)',
    borderWidth: 1.5,
    borderColor: 'rgba(56, 189, 248, 0.65)',
  },
  mirrorBar: {
    width: '80%',
    height: 8,
    borderRadius: Radii.pill,
    backgroundColor: '#38BDF8',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  mirrorShine: {
    height: 2.5,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
  },
});
