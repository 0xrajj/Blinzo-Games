import React, { useCallback, useMemo, useState } from 'react';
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
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Line } from 'react-native-svg';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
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

/** Generates a guaranteed-solvable Eulerian graph by walking a random non-repeating path */
function buildOneLineLevel(level: number): OneLineLevel {
  const rand = mulberry32(level * 9173 + 271);
  const gridN = level <= 8 ? 3 : level <= 25 ? 3 : 4;
  const nodes: NodePt[] = [];
  let nid = 0;
  for (let r = 0; r < gridN; r++) {
    for (let c = 0; c < gridN; c++) {
      // Slight organic jitter so shapes feel unique and handcrafted
      const jx = (rand() - 0.5) * 0.08;
      const jy = (rand() - 0.5) * 0.08;
      nodes.push({
        id: nid++,
        x: Math.max(0.12, Math.min(0.88, 0.16 + (c / (gridN - 1)) * 0.68 + jx)),
        y: Math.max(0.12, Math.min(0.88, 0.16 + (r / (gridN - 1)) * 0.68 + jy)),
      });
    }
  }

  const targetEdges = Math.min(nodes.length * 2 + 2, 5 + Math.floor(level * 0.25));
  const used = new Set<string>();
  const edges: Array<[number, number]> = [];
  const start = Math.floor(rand() * nodes.length);
  const solution: number[] = [start];

  // Build adjacency of nearby pairs (max ~1.6 grid steps)
  const neighbors = (id: number): number[] => {
    const a = nodes[id];
    return nodes
      .filter((b) => {
        if (b.id === id) return false;
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        return d <= (gridN === 3 ? 0.58 : 0.42);
      })
      .map((b) => b.id);
  };

  let curr = start;
  for (let step = 0; step < targetEdges * 3 && edges.length < targetEdges; step++) {
    const cands = neighbors(curr).filter((nb) => !used.has(edgeKey(curr, nb)));
    if (cands.length === 0) break;
    const next = cands[Math.floor(rand() * cands.length)];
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

  const boardSize = Math.min(width - 36, height - 240, 380);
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
    setShowHint(false);
    setShowConfetti(false);
    setOverlay({ visible: false, mode: 'paused' });
  }, []);

  const resetTrace = useCallback(() => {
    setPathNodes([]);
    setUsedEdges(new Set());
    AudioService.playEffect('tap');
  }, []);

  const handleNodeTap = useCallback(
    (nodeId: number) => {
      if (overlay.visible) return;
      if (pathNodes.length === 0) {
        AudioService.playEffect('tap');
        setPathNodes([nodeId]);
        return;
      }
      const last = pathNodes[pathNodes.length - 1];
      if (nodeId === last) return;
      const k = edgeKey(last, nodeId);
      if (!edgeSet.has(k) || usedEdges.has(k)) {
        AudioService.playEffect('pop');
        return;
      }
      const nextEdges = new Set(usedEdges);
      nextEdges.add(k);
      const nextPath = [...pathNodes, nodeId];
      setUsedEdges(nextEdges);
      setPathNodes(nextPath);
      AudioService.playEffect('whoosh');
      void AudioService.playHaptic('light');

      if (nextEdges.size === levelData.edges.length) {
        const coinsEarned = 10 + Math.floor(levelNum / 5) * 2;
        const score = levelNum * 100;
        AudioService.playEffect('victory');
        setShowConfetti(true);
        void recordGameResult({
          gameId: 'oneLine',
          score,
          coinsEarned,
          levelCompleted: levelNum,
          won: true,
        });
        setTimeout(() => {
          setOverlay({
            visible: true,
            mode: 'victory',
            title: `Level ${levelNum} Clear!`,
            subtitle: `Traced ${levelData.name} in one continuous stroke!`,
            score,
            coinsEarned,
          });
        }, 320);
      }
    },
    [edgeSet, levelData.edges.length, levelData.name, levelNum, overlay.visible, pathNodes, recordGameResult, usedEdges]
  );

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
              onPress={() => {
                AudioService.playEffect('tap');
                setShowHint((h) => !h);
              }}
              style={styles.iconBtn}
            >
              <Ionicons name="bulb-outline" size={21} color="#0EA5E9" />
            </Pressable>
            <Pressable onPress={resetTrace} style={styles.iconBtn}>
              <Ionicons name="refresh" size={21} color="#1E293B" />
            </Pressable>
          </View>
        </View>

        <View style={styles.boardWrap}>
          <ConfettiBurst active={showConfetti} />
          <View style={{ width: boardSize, height: boardSize }}>
            <Svg width={boardSize} height={boardSize}>
              {/* Remaining Edges */}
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
                    r={isCurr ? 14 : 11}
                    fill={isCurr ? '#0EA5E9' : isHintStart || isHintNext ? '#F59E0B' : '#1E293B'}
                    stroke="#FFFFFF"
                    strokeWidth={3}
                  />
                );
              })}
            </Svg>

            {/* Touch targets on nodes */}
            {levelData.nodes.map((n) => (
              <Pressable
                key={`hit_${n.id}`}
                onPress={() => handleNodeTap(n.id)}
                style={[
                  styles.nodeHit,
                  {
                    left: n.x * boardSize - 24,
                    top: n.y * boardSize - 24,
                  },
                ]}
              />
            ))}
          </View>
        </View>

        <View style={styles.footer}>
          <Text style={styles.progressText}>
            {usedEdges.size} / {levelData.edges.length} lines traced
          </Text>
          <Text style={styles.hintText}>
            Tap connected dots to cover every line once without repeating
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
