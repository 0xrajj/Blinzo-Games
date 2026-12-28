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
import Svg, { Circle, Line } from 'react-native-svg';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useTimeoutRegistry } from '@/hooks/useTimeoutRegistry';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

const TOTAL_LEVELS = 100;

interface NodePt {
  id: number;
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
}

interface OneLineLevel {
  level: number;
  name: string;
  nodes: NodePt[];
  edges: Array<[number, number]>;
  solution: number[];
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

function edgeKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

const SHAPE_NAMES = [
  'Envelope',
  'Diamond',
  'House',
  'Star',
  'Crown',
  'Hourglass',
  'Crystal',
  'Bridge',
  'Lantern',
  'Web',
];

/** Generates a guaranteed-solvable dense Eulerian graph by walking a non-repeating path */
function buildOneLineLevel(level: number): OneLineLevel {
  const rand = mulberry32(level * 9173 + 271);
  // More dots & higher complexity from Level 1 through Level 100
  const gridN = level <= 20 ? 4 : 5;
  const nodes: NodePt[] = [];
  let nid = 0;
  const pad = gridN === 4 ? 0.13 : 0.1;
  const span = 1 - pad * 2;
  for (let r = 0; r < gridN; r++) {
    for (let c = 0; c < gridN; c++) {
      // Slight organic jitter so shapes feel unique and handcrafted
      const jx = (rand() - 0.5) * (gridN === 4 ? 0.055 : 0.038);
      const jy = (rand() - 0.5) * (gridN === 4 ? 0.055 : 0.038);
      nodes.push({
        id: nid++,
        x: Math.max(0.08, Math.min(0.92, pad + (c / (gridN - 1)) * span + jx)),
        y: Math.max(0.08, Math.min(0.92, pad + (r / (gridN - 1)) * span + jy)),
      });
    }
  }

  const targetEdges = Math.min(
    gridN === 4 ? 26 : 48,
    12 + Math.floor((level - 1) * 0.42)
  );
  const maxLinkDist = gridN === 4 ? 0.44 : 0.34;
  const used = new Set<string>();
  const edges: Array<[number, number]> = [];
  const start = Math.floor(rand() * nodes.length);
  const solution: number[] = [start];

  // Build adjacency of nearby dots (horizontal, vertical & diagonal connections)
  const neighbors = (id: number): number[] => {
    const a = nodes[id];
    return nodes
      .filter((b) => {
        if (b.id === id) return false;
        return Math.hypot(a.x - b.x, a.y - b.y) <= maxLinkDist;
      })
      .map((b) => b.id);
  };

  let curr = start;
  for (let step = 0; step < targetEdges * 6 && edges.length < targetEdges; step++) {
    const cands = neighbors(curr).filter((nb) => !used.has(edgeKey(curr, nb)));
    if (cands.length === 0) break;
    // Slight preference for unvisited dots first so more dots join the shape
    const unvisited = cands.filter((nb) => !solution.includes(nb));
    const pool = unvisited.length > 0 && rand() < 0.72 ? unvisited : cands;
    const next = pool[Math.floor(rand() * pool.length)];
    used.add(edgeKey(curr, next));
    edges.push([curr, next]);
    solution.push(next);
    curr = next;
  }

  // Filter to only nodes actually used in the graph
  const activeIds = new Set<number>();
  for (const [a, b] of edges) {
    activeIds.add(a);
    activeIds.add(b);
  }
  const activeNodes = nodes.filter((n) => activeIds.has(n.id));

  return {
    level,
    name: SHAPE_NAMES[(level - 1) % SHAPE_NAMES.length],
    nodes: activeNodes,
    edges,
    solution,
  };
}

export const OneLineGame: React.FC = () => {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const { gameProgress, recordGameResult } = useBlinzo();
  const unlockedLevel = Math.min(
    TOTAL_LEVELS,
    Math.max(1, gameProgress.oneLine?.unlockedLevel ?? 1)
  );

  const [levelNum, setLevelNum] = useState(() => unlockedLevel);
  const levelData = useMemo(() => buildOneLineLevel(levelNum), [levelNum]);
  const [pathNodes, setPathNodes] = useState<number[]>([]);
  const [usedEdges, setUsedEdges] = useState<Set<string>>(() => new Set());
  const [dragPt, setDragPt] = useState<{ x: number; y: number } | null>(null);
  const [showHint, setShowHint] = useState(false);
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

  const boardSize = Math.min(width - 28, height - 295, 380);
  const previewSize = 76;
  const pathRef = useRef<number[]>(pathNodes);
  pathRef.current = pathNodes;
  const usedRef = useRef<Set<string>>(usedEdges);
  usedRef.current = usedEdges;
  const boardOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const boardViewRef = useRef<React.ComponentRef<typeof View> | null>(null);
  const { scheduleTimeout } = useTimeoutRegistry();
  const nodeMap = useMemo(() => {
    const m = new Map<number, NodePt>();
    for (const n of levelData.nodes) m.set(n.id, n);
    return m;
  }, [levelData.nodes]);

  const edgeSet = useMemo(() => {
    return new Set(levelData.edges.map(([a, b]) => edgeKey(a, b)));
  }, [levelData.edges]);

  const loadLevel = useCallback((num: number) => {
    const clamped = Math.max(1, Math.min(TOTAL_LEVELS, num));
    setLevelNum(clamped);
    setPathNodes([]);
    setUsedEdges(new Set());
    setDragPt(null);
    setShowHint(false);
    setShowConfetti(false);
    setOverlay({ visible: false, mode: 'paused' });
  }, []);

  const resetTrace = useCallback(() => {
    setPathNodes([]);
    setUsedEdges(new Set());
    setDragPt(null);
    AudioService.playEffect('tap');
  }, []);

  const undoStep = useCallback(() => {
    const prev = pathRef.current;
    if (prev.length === 0) return;
    if (prev.length === 1) {
      setPathNodes([]);
      setUsedEdges(new Set());
    } else {
      const removedA = prev[prev.length - 2];
      const removedB = prev[prev.length - 1];
      const nextUsed = new Set(usedRef.current);
      nextUsed.delete(edgeKey(removedA, removedB));
      setUsedEdges(nextUsed);
      setPathNodes(prev.slice(0, -1));
    }
    AudioService.playEffect('tap');
  }, []);

  const stepToNode = useCallback(
    (nodeId: number) => {
      if (overlay.visible) return;
      const currPath = pathRef.current;
      const currUsed = usedRef.current;

      if (currPath.length === 0) {
        AudioService.playEffect('tap');
        const nextP = [nodeId];
        pathRef.current = nextP;
        setPathNodes(nextP);
        return;
      }

      const last = currPath[currPath.length - 1];
      if (nodeId === last) return;

      // Smooth swipe-back undo if user slides back to the previous dot
      if (currPath.length >= 2 && nodeId === currPath[currPath.length - 2]) {
        const nextUsed = new Set(currUsed);
        nextUsed.delete(edgeKey(last, nodeId));
        const nextP = currPath.slice(0, -1);
        usedRef.current = nextUsed;
        pathRef.current = nextP;
        setUsedEdges(nextUsed);
        setPathNodes(nextP);
        AudioService.playEffect('tap');
        return;
      }

      const k = edgeKey(last, nodeId);
      if (!edgeSet.has(k) || currUsed.has(k)) return;

      const nextEdges = new Set(currUsed);
      nextEdges.add(k);
      const nextPath = [...currPath, nodeId];
      usedRef.current = nextEdges;
      pathRef.current = nextPath;
      setUsedEdges(nextEdges);
      setPathNodes(nextPath);
      AudioService.playEffect('whoosh');
      void AudioService.playHaptic('light');

      if (nextEdges.size === levelData.edges.length) {
        setDragPt(null);
        const coinsEarned = 14 + Math.floor(levelNum / 5) * 3;
        const score = levelNum * 120 + levelData.edges.length * 10;
        AudioService.playEffect('victory');
        setShowConfetti(true);
        void recordGameResult({
          gameId: 'oneLine',
          score,
          coinsEarned,
          levelCompleted: levelNum,
          won: true,
        });
        scheduleTimeout(() => {
          setOverlay({
            visible: true,
            mode: 'victory',
            title: `Level ${levelNum} Clear!`,
            subtitle: `Traced ${levelData.name} (${levelData.nodes.length} dots, ${levelData.edges.length} lines)!`,
            score,
            coinsEarned,
          });
        }, 320);
      }
    },
    [edgeSet, levelData.edges.length, levelData.name, levelData.nodes.length, levelNum, overlay.visible, recordGameResult, scheduleTimeout]
  );

  const findNearestNode = useCallback(
    (localX: number, localY: number, maxDist: number): number | null => {
      let bestId: number | null = null;
      let bestD = maxDist;
      for (const n of levelData.nodes) {
        const d = Math.hypot(localX - n.x * boardSize, localY - n.y * boardSize);
        if (d < bestD) {
          bestD = d;
          bestId = n.id;
        }
      }
      return bestId;
    },
    [boardSize, levelData.nodes]
  );

  const toLocalCoords = (e: GestureResponderEvent) => {
    const ox = boardOriginRef.current.x;
    const oy = boardOriginRef.current.y;
    return {
      x: e.nativeEvent.pageX - ox,
      y: e.nativeEvent.pageY - oy,
    };
  };

  const handleTouchStart = (e: GestureResponderEvent) => {
    if (overlay.visible) return;
    const { pageX, pageY, locationX, locationY } = e.nativeEvent;
    // Compute exact board screen origin synchronously (zero async event pooling bugs!)
    if (typeof locationX === 'number' && typeof locationY === 'number') {
      boardOriginRef.current = { x: pageX - locationX, y: pageY - locationY };
    }
    const { x, y } = toLocalCoords(e);
    setDragPt({ x, y });
    const hit = findNearestNode(x, y, 30);
    if (hit !== null) {
      stepToNode(hit);
    }
  };

  const handleTouchMove = (e: GestureResponderEvent) => {
    if (overlay.visible) return;
    const { x, y } = toLocalCoords(e);
    setDragPt({ x, y });
    const hit = findNearestNode(x, y, 28);
    if (hit !== null) {
      stepToNode(hit);
    }
  };

  const handleTouchEnd = () => {
    setDragPt(null);
  };

  const currNodeId = pathNodes.length > 0 ? pathNodes[pathNodes.length - 1] : null;

  return (
    <View style={styles.root}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} hitSlop={8} style={styles.iconBtn}>
            <Ionicons name="chevron-back" size={24} color="#1E293B" />
          </Pressable>
          <Pressable onPress={() => setShowPicker(true)} style={styles.levelPill}>
            <Text style={styles.levelText}>LVL {levelNum} • {levelData.name}</Text>
            <Ionicons name="chevron-down" size={14} color="#64748B" />
          </Pressable>
          <View style={styles.rightBtns}>
            <Pressable
              onPress={undoStep}
              disabled={pathNodes.length === 0}
              style={[styles.iconBtn, pathNodes.length === 0 && { opacity: 0.35 }]}
            >
              <Ionicons name="arrow-undo-outline" size={20} color="#1E293B" />
            </Pressable>
            <Pressable
              onPress={() => {
                AudioService.playEffect('tap');
                setShowHint((h) => !h);
              }}
              style={styles.iconBtn}
            >
              <Ionicons name={showHint ? 'bulb' : 'bulb-outline'} size={21} color={showHint ? '#F59E0B' : '#0EA5E9'} />
            </Pressable>
            <Pressable onPress={resetTrace} style={styles.iconBtn}>
              <Ionicons name="refresh" size={21} color="#1E293B" />
            </Pressable>
          </View>
        </View>

        {/* Suggestion / Target Design Preview Card */}
        <View style={styles.previewRow}>
          <View style={[styles.previewCard, Shadows.card]}>
            <Svg width={previewSize} height={previewSize}>
              {levelData.edges.map(([a, b], idx) => {
                const na = nodeMap.get(a);
                const nb = nodeMap.get(b);
                if (!na || !nb) return null;
                return (
                  <Line
                    key={`pv_${idx}`}
                    x1={na.x * previewSize}
                    y1={na.y * previewSize}
                    x2={nb.x * previewSize}
                    y2={nb.y * previewSize}
                    stroke="#0EA5E9"
                    strokeWidth={2.4}
                    strokeLinecap="round"
                  />
                );
              })}
              {levelData.nodes.map((n) => {
                const isStart = n.id === levelData.solution[0];
                return (
                  <Circle
                    key={`pvn_${n.id}`}
                    cx={n.x * previewSize}
                    cy={n.y * previewSize}
                    r={isStart ? 3.5 : 2.1}
                    fill={isStart ? '#F59E0B' : '#0F172A'}
                  />
                );
              })}
            </Svg>
            <View style={styles.previewMeta}>
              <Text style={styles.previewTitle}>TARGET DESIGN</Text>
              <Text style={styles.previewSub}>
                {levelData.nodes.length} dots • {levelData.edges.length} lines
              </Text>
              <Text style={styles.previewHint}>Swipe dot to dot to match</Text>
            </View>
          </View>
        </View>

        <View style={styles.boardWrap}>
          <ConfettiBurst active={showConfetti} />
          <View
            ref={boardViewRef}
            collapsable={false}
            pointerEvents="box-only"
            onStartShouldSetResponder={() => true}
            onStartShouldSetResponderCapture={() => true}
            onMoveShouldSetResponder={() => true}
            onMoveShouldSetResponderCapture={() => true}
            onResponderTerminationRequest={() => false}
            onResponderGrant={handleTouchStart}
            onResponderMove={handleTouchMove}
            onResponderRelease={handleTouchEnd}
            onResponderTerminate={handleTouchEnd}
            style={{ width: boardSize, height: boardSize }}
          >
            <Svg width={boardSize} height={boardSize} pointerEvents="none">
              {/* Base & Traced Edges */}
              {levelData.edges.map(([a, b], idx) => {
                const na = nodeMap.get(a);
                const nb = nodeMap.get(b);
                if (!na || !nb) return null;
                const done = usedEdges.has(edgeKey(a, b));
                return (
                  <Line
                    key={idx}
                    x1={na.x * boardSize}
                    y1={na.y * boardSize}
                    x2={nb.x * boardSize}
                    y2={nb.y * boardSize}
                    stroke={done ? '#0EA5E9' : '#CBD5E1'}
                    strokeWidth={done ? 9 : 6}
                    strokeLinecap="round"
                  />
                );
              })}

              {/* Golden Dashed Suggestion Line for Next Move when Hint is Active */}
              {showHint &&
              pathNodes.length < levelData.solution.length - 1 ? (() => {
                const sa = nodeMap.get(levelData.solution[pathNodes.length]);
                const sb = nodeMap.get(levelData.solution[pathNodes.length + 1]);
                if (!sa || !sb) return null;
                return (
                  <Line
                    x1={sa.x * boardSize}
                    y1={sa.y * boardSize}
                    x2={sb.x * boardSize}
                    y2={sb.y * boardSize}
                    stroke="#F59E0B"
                    strokeWidth={6}
                    strokeDasharray="8,6"
                    strokeLinecap="round"
                  />
                );
              })() : null}

              {/* Live Finger Drag Elastic Line */}
              {dragPt && currNodeId !== null ? (() => {
                const cn = nodeMap.get(currNodeId);
                if (!cn) return null;
                return (
                  <Line
                    x1={cn.x * boardSize}
                    y1={cn.y * boardSize}
                    x2={dragPt.x}
                    y2={dragPt.y}
                    stroke="rgba(14,165,233,0.6)"
                    strokeWidth={5}
                    strokeDasharray="6,5"
                    strokeLinecap="round"
                  />
                );
              })() : null}

              {/* Nodes */}
              {levelData.nodes.map((n) => {
                const isCurr = currNodeId === n.id;
                const isHintStart = showHint && pathNodes.length === 0 && n.id === levelData.solution[0];
                const isHintNext =
                  showHint &&
                  pathNodes.length > 0 &&
                  pathNodes.length < levelData.solution.length &&
                  n.id === levelData.solution[pathNodes.length];

                return (
                  <Circle
                    key={n.id}
                    cx={n.x * boardSize}
                    cy={n.y * boardSize}
                    r={isCurr ? 13 : isHintStart || isHintNext ? 12.5 : 9.5}
                    fill={isCurr ? '#0EA5E9' : isHintStart || isHintNext ? '#F59E0B' : '#1E293B'}
                    stroke="#FFFFFF"
                    strokeWidth={2.5}
                  />
                );
              })}
            </Svg>
          </View>
        </View>

        <View style={styles.footer}>
          <Text style={styles.progressText}>
            {usedEdges.size} / {levelData.edges.length} lines traced
          </Text>
          <Text style={styles.hintText}>
            Swipe smoothly dot to dot (or tap) • Swipe back to undo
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
          title={overlay.title ?? 'One-Line Connect'}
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
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  safeArea: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.xs,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rightBtns: { flexDirection: 'row', alignItems: 'center' },
  levelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  levelText: { ...Typography.badge, color: '#0F172A', fontSize: 12 },
  previewRow: {
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.xs,
  },
  previewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: Radii.lg,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  previewMeta: { gap: 2 },
  previewTitle: { ...Typography.badge, color: '#0284C7', fontSize: 11, letterSpacing: 0.6 },
  previewSub: { ...Typography.bodyBold, color: '#0F172A', fontSize: 13 },
  previewHint: { ...Typography.caption, color: '#64748B', fontSize: 11 },
  boardWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  nodeHit: { position: 'absolute', width: 48, height: 48, borderRadius: 24 },
  footer: { alignItems: 'center', paddingBottom: Spacing.md, gap: 3 },
  progressText: { ...Typography.badge, color: '#334155', fontSize: 13 },
  hintText: { ...Typography.caption, color: '#94A3B8', fontSize: 11 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.5)',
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
  pickerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
  },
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
