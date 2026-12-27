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
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

const TOTAL_LEVELS = 100;
const PIPE_COLORS = ['#EF4444', '#3B82F6', '#10B981', '#F59E0B', '#EC4899', '#8B5CF6', '#06B6D4'];

interface CellPt {
  r: number;
  c: number;
}

interface FlowPair {
  id: number;
  color: string;
  a: CellPt;
  b: CellPt;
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

/** Generates a guaranteed-solvable Flow Connect level by carving disjoint random walks */
function buildFlowLevel(level: number): FlowLevel {
  const size = level <= 15 ? 5 : level <= 45 ? 6 : 7;
  const maxPairs = size === 5 ? 5 : size === 6 ? 6 : 7;
  const rand = mulberry32(level * 6271 + 997);

  const used = new Set<string>();
  const pairs: FlowPair[] = [];
  const DIRS = [
    { r: -1, c: 0 },
    { r: 1, c: 0 },
    { r: 0, c: -1 },
    { r: 0, c: 1 },
  ];

  // Carve winding paths from free cells
  for (let p = 0; p < maxPairs; p++) {
    const frees: CellPt[] = [];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!used.has(cellKey(r, c))) frees.push({ r, c });
      }
    }
    if (frees.length < 3) break;
    const start = frees[Math.floor(rand() * frees.length)];
    const path: CellPt[] = [start];
    used.add(cellKey(start.r, start.c));

    const targetLen = 3 + Math.floor(rand() * (size === 5 ? 4 : 6));
    let curr = start;
    while (path.length < targetLen) {
      const cands = DIRS.map((d) => ({ r: curr.r + d.r, c: curr.c + d.c })).filter(
        (n) => n.r >= 0 && n.r < size && n.c >= 0 && n.c < size && !used.has(cellKey(n.r, n.c))
      );
      if (cands.length === 0) break;
      const next = cands[Math.floor(rand() * cands.length)];
      used.add(cellKey(next.r, next.c));
      path.push(next);
      curr = next;
    }

    if (path.length >= 2) {
      pairs.push({
        id: p,
        color: PIPE_COLORS[p % PIPE_COLORS.length],
        a: path[0],
        b: path[path.length - 1],
      });
    }
  }

  return { level, size, pairs };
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

  const boardSize = Math.min(width - 32, height - 240, 380);
  const cellSize = boardSize / levelData.size;

  const endpointMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of levelData.pairs) {
      m.set(cellKey(p.a.r, p.a.c), p.id);
      m.set(cellKey(p.b.r, p.b.c), p.id);
    }
    return m;
  }, [levelData.pairs]);

  const loadLevel = useCallback((num: number) => {
    const clamped = Math.max(1, Math.min(TOTAL_LEVELS, num));
    setLevelNum(clamped);
    setPaths({});
    activePairRef.current = null;
    setShowConfetti(false);
    setOverlay({ visible: false, mode: 'paused' });
  }, []);

  const checkSolved = useCallback(
    (nextPaths: Record<number, CellPt[]>) => {
      const doneCount = levelData.pairs.filter((pair) => {
        const path = nextPaths[pair.id];
        if (!path || path.length < 2) return false;
        const first = path[0];
        const last = path[path.length - 1];
        const matchAB =
          first.r === pair.a.r && first.c === pair.a.c && last.r === pair.b.r && last.c === pair.b.c;
        const matchBA =
          first.r === pair.b.r && first.c === pair.b.c && last.r === pair.a.r && last.c === pair.a.c;
        return matchAB || matchBA;
      }).length;

      if (doneCount === levelData.pairs.length) {
        const coinsEarned = 12 + Math.floor(levelNum / 5) * 2;
        const score = levelNum * 100;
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
            subtitle: `All ${levelData.pairs.length} color pipes connected cleanly!`,
            score,
            coinsEarned,
          });
        }, 320);
      }
    },
    [levelData.pairs, levelNum, recordGameResult]
  );

  const cellFromEvent = (e: GestureResponderEvent): CellPt | null => {
    const c = Math.floor(e.nativeEvent.locationX / cellSize);
    const r = Math.floor(e.nativeEvent.locationY / cellSize);
    if (r < 0 || r >= levelData.size || c < 0 || c >= levelData.size) return null;
    return { r, c };
  };

  const handleTouchStart = (e: GestureResponderEvent) => {
    if (overlay.visible) return;
    const pt = cellFromEvent(e);
    if (!pt) return;
    const endPairId = endpointMap.get(cellKey(pt.r, pt.c));
    if (endPairId !== undefined) {
      activePairRef.current = endPairId;
      const next = { ...pathsRef.current, [endPairId]: [pt] };
      setPaths(next);
      AudioService.playEffect('tap');
      return;
    }
    // Check if tapping along an existing pipe
    for (const [idStr, path] of Object.entries(pathsRef.current)) {
      const idx = path.findIndex((p) => p.r === pt.r && p.c === pt.c);
      if (idx >= 0) {
        const id = Number(idStr);
        activePairRef.current = id;
        setPaths({ ...pathsRef.current, [id]: path.slice(0, idx + 1) });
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
    if (last.r === pt.r && last.c === pt.c) return;
    // Only allow orthogonal adjacent steps
    if (Math.abs(last.r - pt.r) + Math.abs(last.c - pt.c) !== 1) return;

    // Backtracking inside same pipe
    const selfIdx = currPath.findIndex((p) => p.r === pt.r && p.c === pt.c);
    if (selfIdx >= 0) {
      setPaths({ ...pathsRef.current, [id]: currPath.slice(0, selfIdx + 1) });
      return;
    }

    // Cannot enter another color's endpoint
    const endPair = endpointMap.get(cellKey(pt.r, pt.c));
    if (endPair !== undefined && endPair !== id) return;

    // Trim any other pipe we cross
    const next: Record<number, CellPt[]> = {};
    for (const [k, p] of Object.entries(pathsRef.current)) {
      const numK = Number(k);
      if (numK === id) continue;
      const hitIdx = p.findIndex((c) => c.r === pt.r && c.c === pt.c);
      next[numK] = hitIdx >= 0 ? p.slice(0, hitIdx) : p;
    }
    next[id] = [...currPath, pt];
    setPaths(next);
    if (endPair === id) {
      AudioService.playEffect('success');
      activePairRef.current = null;
      checkSolved(next);
    }
  };

  const connectedPairs = levelData.pairs.filter((pair) => {
    const path = paths[pair.id];
    if (!path || path.length < 2) return false;
    const f = path[0];
    const l = path[path.length - 1];
    return (
      (f.r === pair.a.r && f.c === pair.a.c && l.r === pair.b.r && l.c === pair.b.c) ||
      (f.r === pair.b.r && f.c === pair.b.c && l.r === pair.a.r && l.c === pair.a.c)
    );
  }).length;

  return (
    <View style={styles.root}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} hitSlop={8} style={styles.iconBtn}>
            <Ionicons name="chevron-back" size={24} color="#F8FAFC" />
          </Pressable>
          <Pressable onPress={() => setShowPicker(true)} style={styles.levelPill}>
            <Text style={styles.levelText}>LVL {levelNum} • {levelData.size}×{levelData.size}</Text>
            <Ionicons name="chevron-down" size={14} color="#94A3B8" />
          </Pressable>
          <Pressable onPress={() => loadLevel(levelNum)} style={styles.iconBtn}>
            <Ionicons name="refresh" size={20} color="#F8FAFC" />
          </Pressable>
        </View>

        <View style={styles.boardWrap}>
          <ConfettiBurst active={showConfetti} />
          <View
            style={{ width: boardSize, height: boardSize }}
            onStartShouldSetResponder={() => true}
            onMoveShouldSetResponder={() => true}
            onResponderGrant={handleTouchStart}
            onResponderMove={handleTouchMove}
            onResponderRelease={() => {
              activePairRef.current = null;
            }}
          >
            <Svg width={boardSize} height={boardSize}>
              {/* Grid Cells */}
              {Array.from({ length: levelData.size }).map((_, r) =>
                Array.from({ length: levelData.size }).map((__, c) => (
                  <Rect
                    key={`${r}_${c}`}
                    x={c * cellSize + 1}
                    y={r * cellSize + 1}
                    width={cellSize - 2}
                    height={cellSize - 2}
                    rx={6}
                    fill="#1E293B"
                  />
                ))
              )}

              {/* Active Pipes */}
              {levelData.pairs.map((pair) => {
                const path = paths[pair.id];
                if (!path || path.length < 2) return null;
                const d = path
                  .map((p, idx) => {
                    const x = (p.c + 0.5) * cellSize;
                    const y = (p.r + 0.5) * cellSize;
                    return `${idx === 0 ? 'M' : 'L'} ${x} ${y}`;
                  })
                  .join(' ');
                return (
                  <Path
                    key={`p_${pair.id}`}
                    d={d}
                    stroke={pair.color}
                    strokeWidth={cellSize * 0.34}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                );
              })}

              {/* Endpoints */}
              {levelData.pairs.map((pair) => (
                <React.Fragment key={`e_${pair.id}`}>
                  <Circle
                    cx={(pair.a.c + 0.5) * cellSize}
                    cy={(pair.a.r + 0.5) * cellSize}
                    r={cellSize * 0.31}
                    fill={pair.color}
                    stroke="#FFFFFF"
                    strokeWidth={2}
                  />
                  <Circle
                    cx={(pair.b.c + 0.5) * cellSize}
                    cy={(pair.b.r + 0.5) * cellSize}
                    r={cellSize * 0.31}
                    fill={pair.color}
                    stroke="#FFFFFF"
                    strokeWidth={2}
                  />
                </React.Fragment>
              ))}
            </Svg>
          </View>
        </View>

        <View style={styles.footer}>
          <Text style={styles.progressText}>
            {connectedPairs} / {levelData.pairs.length} pairs connected
          </Text>
          <Text style={styles.hintText}>Drag from one colored dot to its matching pair</Text>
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
                        <Text style={[styles.levelTileNum, num === levelNum && { color: '#FFFFFF' }]}>{num}</Text>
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
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0F172A' },
  safeArea: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.xs,
  },
  iconBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  levelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  levelText: { ...Typography.badge, color: '#F8FAFC', fontSize: 12 },
  boardWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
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
  levelTileNum: { ...Typography.badge, color: '#1E293B', fontSize: 14 },
});
