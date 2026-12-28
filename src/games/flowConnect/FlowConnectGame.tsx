import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  GestureResponderEvent,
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
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

const TOTAL_LEVELS = 100;
const PIPE_COLORS = [
  '#FF4D6D', // Neon Pink-Red
  '#38BDF8', // Electric Sky
  '#22C55E', // Neon Green
  '#FACC15', // Electric Gold
  '#E879F9', // Bright Fuchsia
  '#FB923C', // Vibrant Orange
  '#2DD4BF', // Neon Teal
  '#818CF8', // Indigo Glow
  '#A3E635', // Acid Lime
  '#F43F5E', // Crimson Pulse
  '#60A5FA', // Cobalt Blue
  '#C084FC', // Violet Neon
  '#FDE047', // Canary
  '#34D399', // Mint Glow
];

interface CellPt {
  r: number;
  c: number;
}

interface FlowPair {
  id: number;
  color: string;
  a: CellPt;
  b: CellPt;
  solutionPath: CellPt[];
}

interface FlowLevel {
  level: number;
  size: number;
  pairs: FlowPair[];
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cellKey(r: number, c: number): string {
  return `${r},${c}`;
}

/**
 * Deterministic, complex-from-Level-1, 100% GUARANTEED-SOLVABLE Flow Connect generator.
 * Carves disjoint self-avoiding winding paths so every single pair ALWAYS has a valid
 * non-overlapping solution path across Levels 1..100.
 */
const flowLevelCache = new Map<number, FlowLevel>();

function buildFlowLevel(level: number): FlowLevel {
  const clamped = Math.max(1, Math.min(TOTAL_LEVELS, level));
  const cached = flowLevelCache.get(clamped);
  if (cached) return cached;

  // Hard from Level 1, scaling board size & pair count every step up to Level 100
  const size = clamped <= 20 ? 6 : clamped <= 50 ? 7 : clamped <= 80 ? 8 : 9;
  const targetPairs =
    clamped <= 20
      ? Math.min(7, 6 + Math.floor((clamped - 1) / 10))
      : clamped <= 50
        ? Math.min(9, 7 + Math.floor((clamped - 21) / 10))
        : clamped <= 80
          ? Math.min(11, 9 + Math.floor((clamped - 51) / 10))
          : Math.min(13, 11 + Math.floor((clamped - 81) / 7));

  const minPathLen = clamped <= 10 ? 3 : 4;
  const maxPathLen = Math.min(12, size + Math.floor(clamped / 25));

  const DIRS = [
    { r: -1, c: 0 },
    { r: 1, c: 0 },
    { r: 0, c: -1 },
    { r: 0, c: 1 },
  ];

  const attemptCarve = (seed: number): { pairs: FlowPair[]; score: number } => {
    const rand = mulberry32(seed);
    const used = new Set<string>();
    const pairs: FlowPair[] = [];
    let totalCells = 0;
    let totalTurns = 0;

    for (let p = 0; p < targetPairs * 3 && pairs.length < targetPairs; p++) {
      const frees: CellPt[] = [];
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (!used.has(cellKey(r, c))) frees.push({ r, c });
        }
      }
      if (frees.length < minPathLen) break;

      const start = frees[Math.floor(rand() * frees.length)];
      const path: CellPt[] = [start];
      const tempUsed = new Set<string>([cellKey(start.r, start.c)]);
      let curr = start;
      let prevDir: { r: number; c: number } | null = null;
      let turns = 0;
      const desiredLen = minPathLen + Math.floor(rand() * Math.max(2, maxPathLen - minPathLen + 1));

      while (path.length < desiredLen) {
        const cands = DIRS.map((d) => ({
          r: curr.r + d.r,
          c: curr.c + d.c,
          d,
        })).filter(
          (n) =>
            n.r >= 0 &&
            n.r < size &&
            n.c >= 0 &&
            n.c < size &&
            !used.has(cellKey(n.r, n.c)) &&
            !tempUsed.has(cellKey(n.r, n.c))
        );
        if (cands.length === 0) break;

        // Strongly bias turns so pipes weave around each other instead of straight lines
        const turning: typeof cands = prevDir ? cands.filter((c) => c.d.r !== prevDir!.r || c.d.c !== prevDir!.c) : [];
        const pool: typeof cands = turning.length > 0 && rand() < 0.72 ? turning : cands;
        const pick: (typeof cands)[number] = pool[Math.floor(rand() * pool.length)];

        if (prevDir && (pick.d.r !== prevDir.r || pick.d.c !== prevDir.c)) turns++;
        prevDir = pick.d;
        const nextPt = { r: pick.r, c: pick.c };
        tempUsed.add(cellKey(nextPt.r, nextPt.c));
        path.push(nextPt);
        curr = nextPt;
      }

      // Reject trivial adjacent dots (length < minPathLen)
      if (path.length < minPathLen) continue;
      // Avoid endpoints sitting directly adjacent to each other when path is long
      const endDist = Math.abs(path[0].r - path[path.length - 1].r) + Math.abs(path[0].c - path[path.length - 1].c);
      if (path.length >= 4 && endDist === 1 && rand() < 0.7) continue;

      for (const cell of path) used.add(cellKey(cell.r, cell.c));
      totalCells += path.length;
      totalTurns += turns;
      pairs.push({
        id: pairs.length,
        color: PIPE_COLORS[pairs.length % PIPE_COLORS.length],
        a: path[0],
        b: path[path.length - 1],
        solutionPath: path,
      });
    }

    const score =
      pairs.length * 220 +
      totalCells * 18 +
      totalTurns * 28 -
      (pairs.length < Math.max(4, targetPairs - 2) ? 1000 : 0);

    return { pairs, score };
  };

  // Pick the richest, highest-coverage guaranteed-solvable board across 12 deterministic seeds
  let best = attemptCarve(clamped * 6271 + 997);
  for (let t = 1; t < 12; t++) {
    const cand = attemptCarve(clamped * 6271 + 997 + t * 4999);
    if (cand.score > best.score) best = cand;
  }

  const built: FlowLevel = { level: clamped, size, pairs: best.pairs };
  flowLevelCache.set(clamped, built);
  return built;
}

export const FlowConnectGame: React.FC = () => {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const { gameProgress, recordGameResult } = useBlinzo();
  const unlockedLevel = Math.min(
    TOTAL_LEVELS,
    Math.max(1, gameProgress.flowConnect?.unlockedLevel ?? 1)
  );

  const [levelNum, setLevelNum] = useState(() => unlockedLevel);
  const levelData = useMemo(() => buildFlowLevel(levelNum), [levelNum]);
  const [paths, setPaths] = useState<Record<number, CellPt[]>>({});
  const [activePairId, setActivePairId] = useState<number | null>(null);
  const [hintPairId, setHintPairId] = useState<number | null>(null);
  const [hintUsed, setHintUsed] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    title?: string;
    subtitle?: string;
    score?: number;
    coinsEarned?: number;
  }>({ visible: false, mode: 'paused' });

  const activePairRef = useRef<number | null>(null);
  const pathsRef = useRef<Record<number, CellPt[]>>(paths);
  pathsRef.current = paths;
  const boardViewRef = useRef<React.ComponentRef<typeof View> | null>(null);
  const boardOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const boardSize = Math.min(width - 36, height - 295, 384);
  const cellSize = boardSize / levelData.size;

  const isPairConnected = useCallback((pair: FlowPair, map: Record<number, CellPt[]>) => {
    const path = map[pair.id];
    if (!path || path.length < 2) return false;
    const f = path[0];
    const l = path[path.length - 1];
    return (
      (f.r === pair.a.r && f.c === pair.a.c && l.r === pair.b.r && l.c === pair.b.c) ||
      (f.r === pair.b.r && f.c === pair.b.c && l.r === pair.a.r && l.c === pair.a.c)
    );
  }, []);

  const endpointMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of levelData.pairs) {
      m.set(cellKey(p.a.r, p.a.c), p.id);
      m.set(cellKey(p.b.r, p.b.c), p.id);
    }
    return m;
  }, [levelData.pairs]);

  const loadLevel = useCallback((num: number) => {
    if (hintTimerRef.current) {
      clearTimeout(hintTimerRef.current);
      hintTimerRef.current = null;
    }
    const clamped = Math.max(1, Math.min(TOTAL_LEVELS, num));
    setLevelNum(clamped);
    setPaths({});
    pathsRef.current = {};
    activePairRef.current = null;
    setActivePairId(null);
    setHintPairId(null);
    setHintUsed(false);
    setShowConfetti(false);
    setOverlay({ visible: false, mode: 'paused' });
  }, []);

  const handleUseHint = useCallback(() => {
    if (hintUsed || overlay.visible) return;
    const nextPair = levelData.pairs.find((pair) => !isPairConnected(pair, pathsRef.current));
    if (!nextPair) return;
    setHintUsed(true);
    setHintPairId(nextPair.id);
    AudioService.playEffect('select');
    if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    hintTimerRef.current = setTimeout(() => {
      setHintPairId(null);
      hintTimerRef.current = null;
    }, 4500);
  }, [hintUsed, isPairConnected, levelData.pairs, overlay.visible]);

  const checkSolved = useCallback(
    (nextPaths: Record<number, CellPt[]>) => {
      const doneCount = levelData.pairs.filter((pair) => isPairConnected(pair, nextPaths)).length;

      if (doneCount === levelData.pairs.length) {
        const coinsEarned = 14 + Math.floor(levelNum / 5) * 3;
        const score = levelNum * 110 + levelData.pairs.length * 25;
        AudioService.playEffect('victory');
        setShowConfetti(true);
        void recordGameResult({
          gameId: 'flowConnect',
          score,
          coinsEarned,
          levelCompleted: levelNum,
          won: true,
        });
        setTimeout(() => {
          setOverlay({
            visible: true,
            mode: 'victory',
            title: `Level ${levelNum} Flowed!`,
            subtitle: `All ${levelData.pairs.length} neon pipes connected smoothly!`,
            score,
            coinsEarned,
          });
        }, 320);
      }
    },
    [isPairConnected, levelData.pairs, levelNum, recordGameResult]
  );

  const cellFromEvent = (e: GestureResponderEvent): CellPt | null => {
    const localX = e.nativeEvent.pageX - boardOriginRef.current.x;
    const localY = e.nativeEvent.pageY - boardOriginRef.current.y;
    const c = Math.floor(localX / cellSize);
    const r = Math.floor(localY / cellSize);
    if (r < 0 || r >= levelData.size || c < 0 || c >= levelData.size) return null;
    return { r, c };
  };

  const applyStep = (id: number, pt: CellPt) => {
    const currPath = pathsRef.current[id] ?? [];
    if (currPath.length === 0) return false;
    const last = currPath[currPath.length - 1];
    if (last.r === pt.r && last.c === pt.c) return false;
    if (Math.abs(last.r - pt.r) + Math.abs(last.c - pt.c) !== 1) return false;

    // Backtracking inside same pipe
    const selfIdx = currPath.findIndex((p) => p.r === pt.r && p.c === pt.c);
    if (selfIdx >= 0) {
      const updated = { ...pathsRef.current, [id]: currPath.slice(0, selfIdx + 1) };
      pathsRef.current = updated;
      setPaths(updated);
      return true;
    }

    // Cannot enter another color's endpoint
    const endPair = endpointMap.get(cellKey(pt.r, pt.c));
    if (endPair !== undefined && endPair !== id) return false;

    // Trim any other pipe we cross cleanly
    const next: Record<number, CellPt[]> = {};
    for (const [k, p] of Object.entries(pathsRef.current)) {
      const numK = Number(k);
      if (numK === id) continue;
      const hitIdx = p.findIndex((c) => c.r === pt.r && c.c === pt.c);
      next[numK] = hitIdx >= 0 ? p.slice(0, hitIdx) : p;
    }
    next[id] = [...currPath, pt];
    pathsRef.current = next;
    setPaths(next);
    void AudioService.playHaptic('light');

    if (endPair === id) {
      if (hintPairId === id) setHintPairId(null);
      AudioService.playEffect('success');
      activePairRef.current = null;
      setActivePairId(null);
      checkSolved(next);
      return false;
    }
    return true;
  };

  const handleTouchStart = (e: GestureResponderEvent) => {
    if (overlay.visible) return;
    const { pageX, pageY, locationX, locationY } = e.nativeEvent;
    // Compute exact board screen origin synchronously (zero async event pooling bugs!)
    if (typeof locationX === 'number' && typeof locationY === 'number') {
      boardOriginRef.current = { x: pageX - locationX, y: pageY - locationY };
    }
    const pt = cellFromEvent(e);
    if (!pt) return;
    const endPairId = endpointMap.get(cellKey(pt.r, pt.c));
    if (endPairId !== undefined) {
      activePairRef.current = endPairId;
      setActivePairId(endPairId);
      const next = { ...pathsRef.current, [endPairId]: [pt] };
      pathsRef.current = next;
      setPaths(next);
      AudioService.playEffect('tap');
      void AudioService.playHaptic('light');
      return;
    }
    // Resume dragging from any point along an existing pipe
    for (const [idStr, path] of Object.entries(pathsRef.current)) {
      const idx = path.findIndex((p) => p.r === pt.r && p.c === pt.c);
      if (idx >= 0) {
        const id = Number(idStr);
        activePairRef.current = id;
        setActivePairId(id);
        const next = { ...pathsRef.current, [id]: path.slice(0, idx + 1) };
        pathsRef.current = next;
        setPaths(next);
        AudioService.playEffect('tap');
        return;
      }
    }
  };

  const handleTouchMove = (e: GestureResponderEvent) => {
    const id = activePairRef.current;
    if (id === null || overlay.visible) return;
    const pt = cellFromEvent(e);
    if (!pt) return;
    const currPath = pathsRef.current[id] ?? [];
    if (currPath.length === 0) return;
    const last = currPath[currPath.length - 1];
    const dr = pt.r - last.r;
    const dc = pt.c - last.c;
    if (dr === 0 && dc === 0) return;

    // Fast-swipe interpolation so quick drags never drop steps
    if (Math.abs(dr) + Math.abs(dc) === 1) {
      applyStep(id, pt);
    } else if (Math.abs(dr) === 1 && Math.abs(dc) === 1) {
      // Corner-cut through whichever orthogonal cell isn't another endpoint
      const midA = { r: last.r, c: pt.c };
      const midB = { r: pt.r, c: last.c };
      const endA = endpointMap.get(cellKey(midA.r, midA.c));
      const mid = endA === undefined || endA === id ? midA : midB;
      if (applyStep(id, mid)) {
        applyStep(id, pt);
      }
    }
  };

  const handleTouchEnd = () => {
    activePairRef.current = null;
    setActivePairId(null);
  };

  const connectedPairs = levelData.pairs.filter((pair) => isPairConnected(pair, paths)).length;

  const filledCellSet = useMemo(() => {
    const s = new Map<string, string>();
    for (const pair of levelData.pairs) {
      const p = paths[pair.id];
      if (!p) continue;
      for (const cell of p) s.set(cellKey(cell.r, cell.c), pair.color);
    }
    return s;
  }, [levelData.pairs, paths]);

  const fillPct = Math.round((filledCellSet.size / (levelData.size * levelData.size)) * 100);

  return (
    <LinearGradient colors={['#090D16', '#111827', '#0B1120']} style={styles.root}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} hitSlop={8} style={styles.iconBtn}>
            <Ionicons name="chevron-back" size={24} color="#F8FAFC" />
          </Pressable>
          <Pressable onPress={() => setShowPicker(true)} style={styles.levelPill}>
            <Ionicons name="git-network" size={14} color="#38BDF8" />
            <Text style={styles.levelText}>LVL {levelNum} • {levelData.size}×{levelData.size}</Text>
            <Ionicons name="chevron-down" size={14} color="#94A3B8" />
          </Pressable>
          <View style={styles.topRightActions}>
            <Pressable
              onPress={handleUseHint}
              disabled={hintUsed}
              hitSlop={6}
              style={[styles.iconBtn, hintUsed && { opacity: 0.4 }]}
            >
              <Ionicons name="bulb" size={19} color={hintUsed ? '#64748B' : '#FACC15'} />
              {!hintUsed ? (
                <View style={styles.hintDot}>
                  <Text style={styles.hintDotText}>1</Text>
                </View>
              ) : null}
            </Pressable>
            <Pressable onPress={() => loadLevel(levelNum)} style={styles.iconBtn}>
              <Ionicons name="refresh" size={20} color="#F8FAFC" />
            </Pressable>
          </View>
        </View>

        {/* Live Color Pair Progress Bar */}
        <View style={styles.statusStrip}>
          <View style={styles.colorDotsRow}>
            {levelData.pairs.map((pair) => {
              const done = isPairConnected(pair, paths);
              return (
                <View
                  key={`dot_${pair.id}`}
                  style={[
                    styles.statusDot,
                    {
                      backgroundColor: done ? pair.color : 'rgba(255,255,255,0.08)',
                      borderColor: pair.color,
                    },
                  ]}
                >
                  {done ? <Ionicons name="checkmark" size={11} color="#090D16" /> : null}
                </View>
              );
            })}
          </View>
          <View style={styles.fillPill}>
            <Text style={styles.fillText}>{fillPct}% filled</Text>
          </View>
        </View>

        <View style={styles.boardWrap}>
          <ConfettiBurst active={showConfetti} />
          <View style={[styles.boardFrame, Shadows.floating]}>
            <View
              ref={boardViewRef}
              collapsable={false}
              pointerEvents="box-only"
              style={{ width: boardSize, height: boardSize }}
              onStartShouldSetResponder={() => true}
              onStartShouldSetResponderCapture={() => true}
              onMoveShouldSetResponder={() => true}
              onMoveShouldSetResponderCapture={() => true}
              onResponderTerminationRequest={() => false}
              onResponderGrant={handleTouchStart}
              onResponderMove={handleTouchMove}
              onResponderRelease={handleTouchEnd}
              onResponderTerminate={handleTouchEnd}
            >
              <Svg width={boardSize} height={boardSize} pointerEvents="none">
                {/* Grid Cells with Neon Under-Glow when occupied */}
                {Array.from({ length: levelData.size }).map((_, r) =>
                  Array.from({ length: levelData.size }).map((__, c) => {
                    const tint = filledCellSet.get(cellKey(r, c));
                    return (
                      <React.Fragment key={`${r}_${c}`}>
                        <Rect
                          x={c * cellSize + 1.5}
                          y={r * cellSize + 1.5}
                          width={cellSize - 3}
                          height={cellSize - 3}
                          rx={8}
                          fill="#131B2E"
                          stroke="rgba(148,163,184,0.14)"
                          strokeWidth={1}
                        />
                        {tint ? (
                          <Rect
                            x={c * cellSize + 2.5}
                            y={r * cellSize + 2.5}
                            width={cellSize - 5}
                            height={cellSize - 5}
                            rx={7}
                            fill={tint}
                            opacity={0.18}
                          />
                        ) : null}
                      </React.Fragment>
                    );
                  })
                )}

                {/* Hint Dashed Solution Path */}
                {hintPairId !== null ? (() => {
                  const hp = levelData.pairs.find((p) => p.id === hintPairId);
                  if (!hp || hp.solutionPath.length < 2) return null;
                  const d = hp.solutionPath
                    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${(p.c + 0.5) * cellSize} ${(p.r + 0.5) * cellSize}`)
                    .join(' ');
                  return (
                    <Path
                      d={d}
                      stroke={hp.color}
                      strokeWidth={cellSize * 0.22}
                      strokeDasharray="7,7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity={0.62}
                      fill="none"
                    />
                  );
                })() : null}

                {/* 3-Layer Glowing Neon Pipes */}
                {levelData.pairs.map((pair) => {
                  const path = paths[pair.id];
                  if (!path || path.length < 2) return null;
                  const d = path
                    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${(p.c + 0.5) * cellSize} ${(p.r + 0.5) * cellSize}`)
                    .join(' ');
                  return (
                    <React.Fragment key={`p_${pair.id}`}>
                      {/* Outer Glow */}
                      <Path
                        d={d}
                        stroke={pair.color}
                        strokeWidth={cellSize * 0.48}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        opacity={activePairId === pair.id ? 0.34 : 0.24}
                        fill="none"
                      />
                      {/* Saturated Core Pipe */}
                      <Path
                        d={d}
                        stroke={pair.color}
                        strokeWidth={cellSize * 0.31}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        fill="none"
                      />
                      {/* Inner Specular Glass Highlight */}
                      <Path
                        d={d}
                        stroke="#FFFFFF"
                        strokeWidth={cellSize * 0.08}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        opacity={0.45}
                        fill="none"
                      />
                    </React.Fragment>
                  );
                })}

                {/* 3D Glossy Endpoints with Halo Ring */}
                {levelData.pairs.map((pair) => {
                  const done = isPairConnected(pair, paths);
                  const pts = [pair.a, pair.b];
                  return (
                    <React.Fragment key={`e_${pair.id}`}>
                      {pts.map((pt, i) => {
                        const cx = (pt.c + 0.5) * cellSize;
                        const cy = (pt.r + 0.5) * cellSize;
                        return (
                          <React.Fragment key={`ep_${pair.id}_${i}`}>
                            <Circle
                              cx={cx}
                              cy={cy}
                              r={cellSize * 0.38}
                              fill={pair.color}
                              opacity={done || activePairId === pair.id ? 0.32 : 0.16}
                            />
                            <Circle
                              cx={cx}
                              cy={cy}
                              r={cellSize * 0.29}
                              fill={pair.color}
                              stroke="#FFFFFF"
                              strokeWidth={done ? 2.5 : 1.8}
                            />
                            <Circle
                              cx={cx - cellSize * 0.08}
                              cy={cy - cellSize * 0.09}
                              r={cellSize * 0.075}
                              fill="#FFFFFF"
                              opacity={0.62}
                            />
                            {done ? (
                              <Circle cx={cx} cy={cy} r={cellSize * 0.08} fill="#FFFFFF" />
                            ) : null}
                          </React.Fragment>
                        );
                      })}
                    </React.Fragment>
                  );
                })}
              </Svg>
            </View>
          </View>
        </View>

        <View style={styles.footer}>
          <Text style={styles.progressText}>
            {connectedPairs} / {levelData.pairs.length} pairs connected
          </Text>
          <Text style={styles.hintText}>
            Glide smoothly between matching neon orbs • Tap bulb for a hint
          </Text>
        </View>

        <Modal visible={showPicker} transparent animationType="fade" onRequestClose={() => setShowPicker(false)}>
          <Pressable style={styles.modalBackdrop} onPress={() => setShowPicker(false)}>
            <Pressable style={[styles.pickerCard, Shadows.floating]} onPress={(e) => e.stopPropagation()}>
              <View style={styles.pickerHeader}>
                <Text style={styles.pickerTitle}>Select Level (1–100)</Text>
                <Pressable onPress={() => setShowPicker(false)} hitSlop={8}>
                  <Ionicons name="close" size={22} color="#334155" />
                </Pressable>
              </View>
              <ScrollView contentContainerStyle={styles.pickerGrid}>
                {Array.from({ length: TOTAL_LEVELS }, (_, i) => i + 1).map((num) => {
                  const locked = num > unlockedLevel;
                  return (
                    <Pressable
                      key={num}
                      disabled={locked}
                      onPress={() => {
                        setShowPicker(false);
                        loadLevel(num);
                      }}
                      style={[
                        styles.levelTile,
                        num === levelNum && styles.levelTileActive,
                        locked && { opacity: 0.45 },
                      ]}
                    >
                      {locked ? (
                        <Ionicons name="lock-closed" size={14} color="#94A3B8" />
                      ) : (
                        <>
                          <Text style={[styles.levelTileNum, num === levelNum && { color: '#FFFFFF' }]}>{num}</Text>
                          <Text style={[styles.levelTileSize, num === levelNum && { color: '#E0F2FE' }]}>
                            {num <= 20 ? '6×6' : num <= 50 ? '7×7' : num <= 80 ? '8×8' : '9×9'}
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

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={overlay.title ?? 'Flow Connect'}
          subtitle={overlay.subtitle ?? ''}
          score={overlay.score}
          coinsEarned={overlay.coinsEarned}
          stars={3}
          primaryLabel={levelNum < TOTAL_LEVELS ? 'Next Level' : 'Play Again'}
          onPrimary={() => loadLevel(levelNum < TOTAL_LEVELS ? levelNum + 1 : 1)}
          secondaryLabel="Levels"
          onSecondary={() => {
            setOverlay((o) => ({ ...o, visible: false }));
            setShowPicker(true);
          }}
          tertiaryLabel="Back to Hub"
          onTertiary={() => router.back()}
        />
      </SafeAreaView>
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  safeArea: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.xs,
  },
  topRightActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hintDot: {
    position: 'absolute',
    top: -3,
    right: -3,
    width: 15,
    height: 15,
    borderRadius: 8,
    backgroundColor: '#FACC15',
    borderWidth: 1.5,
    borderColor: '#090D16',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hintDotText: { fontSize: 9, fontWeight: '900', color: '#090D16' },
  levelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  levelText: { ...Typography.badge, color: '#F8FAFC', fontSize: 12 },
  statusStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
  },
  colorDotsRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  statusDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fillPill: {
    backgroundColor: 'rgba(56,189,248,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(56,189,248,0.35)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  fillText: { ...Typography.badge, color: '#38BDF8', fontSize: 11 },
  boardWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  boardFrame: {
    backgroundColor: '#0B1220',
    borderRadius: Radii.xl,
    borderWidth: 2,
    borderColor: '#25324B',
    padding: 8,
  },
  footer: { alignItems: 'center', paddingBottom: Spacing.md, gap: 3 },
  progressText: { ...Typography.badge, color: '#E2E8F0', fontSize: 13 },
  hintText: { ...Typography.caption, color: '#64748B', fontSize: 11 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  pickerCard: {
    width: '100%',
    maxWidth: 360,
    maxHeight: '78%',
    backgroundColor: '#FFFFFF',
    borderRadius: Radii.xl,
    padding: Spacing.lg,
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  pickerTitle: { ...Typography.cardTitle, color: Colors.textPrimary },
  pickerGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  levelTile: {
    width: 52,
    height: 46,
    borderRadius: Radii.md,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelTileActive: { backgroundColor: '#0EA5E9' },
  levelTileNum: { ...Typography.badge, color: '#1E293B', fontSize: 13 },
  levelTileSize: { fontSize: 8.5, fontWeight: '700', color: '#64748B', marginTop: -2 },
});
