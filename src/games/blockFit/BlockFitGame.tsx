import React, { useCallback, useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { AudioService } from '@/services/audio/audioService';
import { Radii, Shadows, Spacing, Typography } from '@/theme';

const GRID_N = 9;

interface ShapeDef {
  id: string;
  color: string;
  cells: Array<[number, number]>;
}

const SHAPE_LIBRARY: Array<{ color: string; cells: Array<[number, number]> }> = [
  { color: '#0EA5E9', cells: [[0, 0]] },
  { color: '#10B981', cells: [[0, 0], [0, 1]] },
  { color: '#10B981', cells: [[0, 0], [1, 0]] },
  { color: '#F59E0B', cells: [[0, 0], [0, 1], [0, 2]] },
  { color: '#F59E0B', cells: [[0, 0], [1, 0], [2, 0]] },
  { color: '#EC4899', cells: [[0, 0], [0, 1], [1, 0], [1, 1]] },
  { color: '#8B5CF6', cells: [[0, 0], [1, 0], [1, 1]] },
  { color: '#8B5CF6', cells: [[0, 0], [0, 1], [1, 1]] },
  { color: '#EF4444', cells: [[0, 0], [0, 1], [0, 2], [1, 1]] },
  { color: '#06B6D4', cells: [[0, 0], [0, 1], [0, 2], [0, 3]] },
];

let uid = 1;
function drawTray(): ShapeDef[] {
  return Array.from({ length: 3 }, () => {
    const pick = SHAPE_LIBRARY[Math.floor(Math.random() * SHAPE_LIBRARY.length)];
    return { id: `blk_${uid++}`, color: pick.color, cells: pick.cells };
  });
}

function createEmptyBoard(): (string | null)[][] {
  return Array.from({ length: GRID_N }, () => Array(GRID_N).fill(null));
}

function canPlace(board: (string | null)[][], shape: ShapeDef, r0: number, c0: number): boolean {
  for (const [dr, dc] of shape.cells) {
    const r = r0 + dr;
    const c = c0 + dc;
    if (r < 0 || r >= GRID_N || c < 0 || c >= GRID_N) return false;
    if (board[r][c] !== null) return false;
  }
  return true;
}

function anyPlacementExists(board: (string | null)[][], tray: ShapeDef[]): boolean {
  for (const s of tray) {
    for (let r = 0; r < GRID_N; r++) {
      for (let c = 0; c < GRID_N; c++) {
        if (canPlace(board, s, r, c)) return true;
      }
    }
  }
  return false;
}

export const BlockFitGame: React.FC = () => {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { highScores, recordGameResult } = useBlinzo();
  const bestScore = highScores.blockFit ?? 0;

  const [board, setBoard] = useState<(string | null)[][]>(() => createEmptyBoard());
  const [tray, setTray] = useState<ShapeDef[]>(() => drawTray());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    title?: string;
    subtitle?: string;
    score?: number;
    coinsEarned?: number;
  }>({ visible: false, mode: 'paused' });

  const boardPx = Math.min(width - 32, 360);
  const cellPx = Math.floor(boardPx / GRID_N);

  const selectedShape = useMemo(
    () => tray.find((t) => t.id === selectedId) ?? null,
    [selectedId, tray]
  );

  const restart = useCallback(() => {
    setBoard(createEmptyBoard());
    setTray(drawTray());
    setSelectedId(null);
    setScore(0);
    setCombo(0);
    setShowConfetti(false);
    setOverlay({ visible: false, mode: 'paused' });
  }, []);

  const handleCellTap = useCallback(
    (r0: number, c0: number) => {
      if (!selectedShape || overlay.visible) return;
      if (!canPlace(board, selectedShape, r0, c0)) {
        AudioService.playEffect('pop');
        return;
      }

      const nextBoard = board.map((row) => [...row]);
      for (const [dr, dc] of selectedShape.cells) {
        nextBoard[r0 + dr][c0 + dc] = selectedShape.color;
      }

      // Check full rows, cols, and 3x3 boxes
      const rowsToClear: number[] = [];
      const colsToClear: number[] = [];
      const boxesToClear: Array<[number, number]> = [];

      for (let r = 0; r < GRID_N; r++) {
        if (nextBoard[r].every((v) => v !== null)) rowsToClear.push(r);
      }
      for (let c = 0; c < GRID_N; c++) {
        if (nextBoard.every((row) => row[c] !== null)) colsToClear.push(c);
      }
      for (let br = 0; br < 3; br++) {
        for (let bc = 0; bc < 3; bc++) {
          let full = true;
          for (let r = br * 3; r < br * 3 + 3; r++) {
            for (let c = bc * 3; c < bc * 3 + 3; c++) {
              if (nextBoard[r][c] === null) full = false;
            }
          }
          if (full) boxesToClear.push([br, bc]);
        }
      }

      const clearedCount = rowsToClear.length + colsToClear.length + boxesToClear.length;
      for (const r of rowsToClear) nextBoard[r].fill(null);
      for (const c of colsToClear) {
        for (let r = 0; r < GRID_N; r++) nextBoard[r][c] = null;
      }
      for (const [br, bc] of boxesToClear) {
        for (let r = br * 3; r < br * 3 + 3; r++) {
          for (let c = bc * 3; c < bc * 3 + 3; c++) {
            nextBoard[r][c] = null;
          }
        }
      }

      const nextCombo = clearedCount > 0 ? combo + 1 : 0;
      const gained = selectedShape.cells.length * 10 + clearedCount * 100 * Math.max(1, nextCombo);
      const nextScore = score + gained;

      setBoard(nextBoard);
      setScore(nextScore);
      setCombo(nextCombo);
      setSelectedId(null);

      if (clearedCount > 0) {
        AudioService.playEffect('success');
        setShowConfetti(true);
        setTimeout(() => setShowConfetti(false), 900);
      } else {
        AudioService.playEffect('tap');
      }

      let nextTray = tray.filter((t) => t.id !== selectedShape.id);
      if (nextTray.length === 0) {
        nextTray = drawTray();
      }
      setTray(nextTray);

      if (!anyPlacementExists(nextBoard, nextTray)) {
        const coinsEarned = Math.max(5, Math.floor(nextScore / 60));
        AudioService.playEffect('gameover');
        void recordGameResult({
          gameId: 'blockFit',
          score: nextScore,
          coinsEarned,
          won: nextScore >= 300,
        });
        setOverlay({
          visible: true,
          mode: 'gameover',
          title: 'No Moves Left!',
          subtitle: `Great zen run! Score: ${nextScore}`,
          score: nextScore,
          coinsEarned,
        });
      }
    },
    [board, combo, overlay.visible, recordGameResult, score, selectedShape, tray]
  );

  return (
    <View style={styles.root}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} hitSlop={8} style={styles.iconBtn}>
            <Ionicons name="chevron-back" size={24} color="#F8FAFC" />
          </Pressable>
          <View style={styles.scoreWrap}>
            <Text style={styles.scoreLabel}>SCORE</Text>
            <Text style={styles.scoreVal}>{score}</Text>
          </View>
          <View style={styles.scoreWrap}>
            <Text style={styles.scoreLabel}>BEST</Text>
            <Text style={[styles.scoreVal, { color: '#FACC15' }]}>{Math.max(bestScore, score)}</Text>
          </View>
          <Pressable onPress={restart} hitSlop={8} style={styles.iconBtn}>
            <Ionicons name="refresh" size={20} color="#F8FAFC" />
          </Pressable>
        </View>

        <View style={styles.boardWrap}>
          <ConfettiBurst active={showConfetti} />
          <View style={[styles.gridFrame, { width: cellPx * GRID_N + 4, height: cellPx * GRID_N + 4 }, Shadows.floating]}>
            {board.map((row, r) => (
              <View key={r} style={styles.gridRow}>
                {row.map((val, c) => {
                  const boxTint = (Math.floor(r / 3) + Math.floor(c / 3)) % 2 === 0;
                  return (
                    <Pressable
                      key={c}
                      onPress={() => handleCellTap(r, c)}
                      style={[
                        styles.cell,
                        {
                          width: cellPx,
                          height: cellPx,
                          backgroundColor: val ?? (boxTint ? '#1E293B' : '#0F172A'),
                          borderColor: 'rgba(148,163,184,0.22)',
                        },
                      ]}
                    />
                  );
                })}
              </View>
            ))}
          </View>
        </View>

        {/* Shape Tray */}
        <View style={styles.trayRow}>
          {tray.map((shape) => {
            const active = shape.id === selectedId;
            const maxR = Math.max(...shape.cells.map((p) => p[0])) + 1;
            const maxC = Math.max(...shape.cells.map((p) => p[1])) + 1;
            return (
              <Pressable
                key={shape.id}
                onPress={() => {
                  AudioService.playEffect('tap');
                  setSelectedId(active ? null : shape.id);
                }}
                style={[styles.trayCard, active && styles.trayCardActive]}
              >
                <View style={{ width: maxC * 18, height: maxR * 18, position: 'relative' }}>
                  {shape.cells.map(([dr, dc], idx) => (
                    <View
                      key={idx}
                      style={{
                        position: 'absolute',
                        left: dc * 18 + 1,
                        top: dr * 18 + 1,
                        width: 16,
                        height: 16,
                        borderRadius: 4,
                        backgroundColor: shape.color,
                      }}
                    />
                  ))}
                </View>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.hintText}>
          {selectedShape ? 'Now tap a spot on the 9×9 grid to place!' : 'Tap a block below to select it'}
        </Text>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={overlay.title ?? 'Block Fit'}
          subtitle={overlay.subtitle ?? ''}
          score={overlay.score}
          coinsEarned={overlay.coinsEarned}
          primaryLabel="Play Again"
          onPrimary={restart}
          tertiaryLabel="Back to Hub"
          onTertiary={() => router.back()}
        />
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0B1120' },
  safeArea: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.xs,
  },
  iconBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  scoreWrap: { alignItems: 'center' },
  scoreLabel: { fontSize: 10, color: '#64748B', fontWeight: '800' },
  scoreVal: { ...Typography.cardTitle, color: '#F8FAFC', fontSize: 20 },
  boardWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  gridFrame: {
    borderWidth: 2,
    borderColor: '#334155',
    borderRadius: 8,
    overflow: 'hidden',
  },
  gridRow: { flexDirection: 'row' },
  cell: { borderWidth: 0.6 },
  trayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    paddingHorizontal: Spacing.md,
    paddingBottom: 10,
  },
  trayCard: {
    width: 96,
    height: 82,
    borderRadius: Radii.lg,
    backgroundColor: '#1E293B',
    borderWidth: 2,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  trayCardActive: {
    borderColor: '#38BDF8',
    backgroundColor: '#0F2942',
  },
  hintText: {
    ...Typography.caption,
    color: '#94A3B8',
    textAlign: 'center',
    paddingBottom: Spacing.md,
  },
});
