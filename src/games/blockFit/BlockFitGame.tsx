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
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

const GRID_N = 9;
const TOTAL_LEVELS = 100;
const DRAG_LIFT_Y = 72; // Lift dragged block above thumb so target cells stay visible

interface ShapeDef {
  id: string;
  color: string;
  cells: Array<[number, number]>;
}

const SHAPE_LIBRARY: Array<{ color: string; cells: Array<[number, number]> }> = [
  { color: '#38BDF8', cells: [[0, 0]] },
  { color: '#22C55E', cells: [[0, 0], [0, 1]] },
  { color: '#22C55E', cells: [[0, 0], [1, 0]] },
  { color: '#FACC15', cells: [[0, 0], [0, 1], [0, 2]] },
  { color: '#FACC15', cells: [[0, 0], [1, 0], [2, 0]] },
  { color: '#E879F9', cells: [[0, 0], [0, 1], [1, 0], [1, 1]] },
  { color: '#818CF8', cells: [[0, 0], [1, 0], [1, 1]] },
  { color: '#818CF8', cells: [[0, 0], [0, 1], [1, 1]] },
  { color: '#818CF8', cells: [[0, 1], [1, 0], [1, 1]] },
  { color: '#FF4D6D', cells: [[0, 0], [0, 1], [0, 2], [1, 1]] },
  { color: '#FB923C', cells: [[0, 0], [1, 0], [2, 0], [2, 1]] },
  { color: '#FB923C', cells: [[0, 0], [0, 1], [0, 2], [1, 0]] },
  { color: '#2DD4BF', cells: [[0, 0], [0, 1], [0, 2], [0, 3]] },
  { color: '#2DD4BF', cells: [[0, 0], [1, 0], [2, 0], [3, 0]] },
  { color: '#A3E635', cells: [[0, 0], [0, 1], [1, 1], [1, 2]] },
  { color: '#F43F5E', cells: [[0, 0], [0, 1], [0, 2], [1, 0], [2, 0]] },
];

const STARTER_COLORS = ['#475569', '#334155', '#3B82F6', '#8B5CF6', '#0EA5E9'];

let uid = 1;
function drawTray(levelNum: number): ShapeDef[] {
  return Array.from({ length: 3 }, () => {
    const poolSize = levelNum <= 10 ? 12 : SHAPE_LIBRARY.length;
    const pick = SHAPE_LIBRARY[Math.floor(Math.random() * poolSize)];
    return { id: `blk_${uid++}`, color: pick.color, cells: pick.cells };
  });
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

function getLevelTarget(levelNum: number): number {
  return 300 + (levelNum - 1) * 90 + Math.floor(levelNum / 10) * 150;
}

function createLevelBoard(levelNum: number): (string | null)[][] {
  const board: (string | null)[][] = Array.from({ length: GRID_N }, () =>
    Array(GRID_N).fill(null)
  );
  if (levelNum === 1) {
    // Classic clean starter cluster for Level 1 so the player sees clear goals right away
    const seedCells: Array<[number, number]> = [
      [2, 2], [2, 3], [2, 5], [2, 6],
      [6, 2], [6, 3], [6, 5], [6, 6],
    ];
    for (const [r, c] of seedCells) board[r][c] = '#334155';
    return board;
  }

  const rand = mulberry32(levelNum * 7919 + 413);
  // Pre-seed starter tiles that scale gently while leaving huge open play space
  const seedCount = Math.min(24, 6 + Math.floor(levelNum * 0.2));
  let placed = 0;
  for (let attempt = 0; attempt < seedCount * 4 && placed < seedCount; attempt++) {
    const r = Math.floor(rand() * GRID_N);
    const c = Math.floor(rand() * GRID_N);
    if (board[r][c] !== null) continue;
    // Never complete a full row/col/box on start
    board[r][c] = STARTER_COLORS[Math.floor(rand() * STARTER_COLORS.length)];
    const rowFull = board[r].every((v) => v !== null);
    const colFull = board.every((row) => row[c] !== null);
    if (rowFull || colFull) {
      board[r][c] = null;
      continue;
    }
    placed++;
  }
  return board;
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

function computeClears(board: (string | null)[][]) {
  const rows: number[] = [];
  const cols: number[] = [];
  const boxes: Array<[number, number]> = [];
  for (let r = 0; r < GRID_N; r++) {
    if (board[r].every((v) => v !== null)) rows.push(r);
  }
  for (let c = 0; c < GRID_N; c++) {
    if (board.every((row) => row[c] !== null)) cols.push(c);
  }
  for (let br = 0; br < 3; br++) {
    for (let bc = 0; bc < 3; bc++) {
      let full = true;
      for (let r = br * 3; r < br * 3 + 3; r++) {
        for (let c = bc * 3; c < bc * 3 + 3; c++) {
          if (board[r][c] === null) full = false;
        }
      }
      if (full) boxes.push([br, bc]);
    }
  }
  return { rows, cols, boxes };
}

interface DragState {
  shape: ShapeDef;
  pageX: number;
  pageY: number;
  anchorRow: number | null;
  anchorCol: number | null;
  valid: boolean;
}

export const BlockFitGame: React.FC = () => {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const { gameProgress, highScores, recordGameResult } = useBlinzo();
  const unlockedLevel = Math.min(
    TOTAL_LEVELS,
    Math.max(1, gameProgress.blockFit?.unlockedLevel ?? 1)
  );
  const bestScore = highScores.blockFit ?? 0;

  const [levelNum, setLevelNum] = useState(() => unlockedLevel);
  const targetScore = useMemo(() => getLevelTarget(levelNum), [levelNum]);

  const [board, setBoard] = useState<(string | null)[][]>(() => createLevelBoard(unlockedLevel));
  const [tray, setTray] = useState<ShapeDef[]>(() => drawTray(unlockedLevel));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [flashCells, setFlashCells] = useState<Set<string>>(() => new Set());
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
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

  const boardWrapRef = useRef<React.ComponentRef<typeof View> | null>(null);
  const boardRectRef = useRef<{ x: number; y: number; size: number }>({ x: 0, y: 0, size: 0 });
  const dragRef = useRef<DragState | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const boardPx = Math.min(width - 28, height - 300, 378);
  const cellPx = Math.floor(boardPx / GRID_N);
  const actualBoardPx = cellPx * GRID_N;

  const selectedShape = useMemo(
    () => tray.find((t) => t.id === selectedId) ?? null,
    [selectedId, tray]
  );

  const updateBoardRect = useCallback(() => {
    boardWrapRef.current?.measureInWindow((x, y, w) => {
      boardRectRef.current = { x, y, size: w || actualBoardPx };
    });
  }, [actualBoardPx]);

  const loadLevel = useCallback((lvl: number) => {
    if (flashTimerRef.current) {
      clearTimeout(flashTimerRef.current);
      flashTimerRef.current = null;
    }
    const clamped = Math.max(1, Math.min(TOTAL_LEVELS, lvl));
    setLevelNum(clamped);
    setBoard(createLevelBoard(clamped));
    setTray(drawTray(clamped));
    setSelectedId(null);
    setDrag(null);
    dragRef.current = null;
    setFlashCells(new Set());
    setScore(0);
    setCombo(0);
    setShowConfetti(false);
    setOverlay({ visible: false, mode: 'paused' });
  }, []);

  const placeShapeAt = useCallback(
    (shape: ShapeDef, r0: number, c0: number) => {
      if (overlay.visible) return false;
      if (!canPlace(board, shape, r0, c0)) {
        AudioService.playEffect('pop');
        return false;
      }

      const nextBoard = board.map((row) => [...row]);
      for (const [dr, dc] of shape.cells) {
        nextBoard[r0 + dr][c0 + dc] = shape.color;
      }

      const { rows, cols, boxes } = computeClears(nextBoard);
      const clearedCount = rows.length + cols.length + boxes.length;

      // Flash clearing cells cleanly before wiping them
      if (clearedCount > 0) {
        const hit = new Set<string>();
        for (const r of rows) for (let c = 0; c < GRID_N; c++) hit.add(`${r},${c}`);
        for (const c of cols) for (let r = 0; r < GRID_N; r++) hit.add(`${r},${c}`);
        for (const [br, bc] of boxes) {
          for (let r = br * 3; r < br * 3 + 3; r++) {
            for (let c = bc * 3; c < bc * 3 + 3; c++) hit.add(`${r},${c}`);
          }
        }
        setFlashCells(hit);
        if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
        flashTimerRef.current = setTimeout(() => {
          setFlashCells(new Set());
          flashTimerRef.current = null;
        }, 280);
      }

      for (const r of rows) nextBoard[r].fill(null);
      for (const c of cols) {
        for (let r = 0; r < GRID_N; r++) nextBoard[r][c] = null;
      }
      for (const [br, bc] of boxes) {
        for (let r = br * 3; r < br * 3 + 3; r++) {
          for (let c = bc * 3; c < bc * 3 + 3; c++) nextBoard[r][c] = null;
        }
      }

      const nextCombo = clearedCount > 0 ? combo + 1 : 0;
      const gained = shape.cells.length * 10 + clearedCount * 110 * Math.max(1, nextCombo);
      const nextScore = score + gained;

      setBoard(nextBoard);
      setScore(nextScore);
      setCombo(nextCombo);
      setSelectedId(null);

      if (clearedCount > 0) {
        AudioService.playEffect('success');
        void AudioService.playHaptic('medium');
        setShowConfetti(true);
        setTimeout(() => setShowConfetti(false), 850);
      } else {
        AudioService.playEffect('tap');
        void AudioService.playHaptic('light');
      }

      let nextTray = tray.filter((t) => t.id !== shape.id);
      if (nextTray.length === 0) {
        nextTray = drawTray(levelNum);
      }
      setTray(nextTray);

      // Check Level Win!
      if (nextScore >= targetScore) {
        const coinsEarned = 14 + Math.floor(levelNum / 5) * 3;
        AudioService.playEffect('victory');
        setShowConfetti(true);
        void recordGameResult({
          gameId: 'blockFit',
          score: nextScore,
          coinsEarned,
          levelCompleted: levelNum,
          won: true,
        });
        setTimeout(() => {
          setOverlay({
            visible: true,
            mode: 'victory',
            title: levelNum >= TOTAL_LEVELS ? 'Block Master!' : `Level ${levelNum} Cleared!`,
            subtitle: `Scored ${nextScore} / ${targetScore} points!`,
            score: nextScore,
            coinsEarned,
          });
        }, 320);
        return true;
      }

      if (!anyPlacementExists(nextBoard, nextTray)) {
        const coinsEarned = Math.max(5, Math.floor(nextScore / 80));
        AudioService.playEffect('gameover');
        void recordGameResult({
          gameId: 'blockFit',
          score: nextScore,
          coinsEarned,
          won: false,
        });
        setOverlay({
          visible: true,
          mode: 'gameover',
          title: 'No Moves Left!',
          subtitle: `Reached ${nextScore} / ${targetScore} on Level ${levelNum}.`,
          score: nextScore,
          coinsEarned,
        });
      }
      return true;
    },
    [board, combo, levelNum, overlay.visible, recordGameResult, score, targetScore, tray]
  );

  // Compute grid anchor cell under finger (shifted up by DRAG_LIFT_Y so thumb never obscures block)
  const computeAnchor = useCallback(
    (shape: ShapeDef, pageX: number, pageY: number) => {
      const rect = boardRectRef.current;
      const maxR = Math.max(...shape.cells.map((p) => p[0])) + 1;
      const maxC = Math.max(...shape.cells.map((p) => p[1])) + 1;
      const centerX = pageX - rect.x;
      const centerY = pageY - DRAG_LIFT_Y - rect.y;
      const c0 = Math.round(centerX / cellPx - maxC / 2);
      const r0 = Math.round(centerY / cellPx - maxR / 2);
      const inBounds = r0 >= 0 && c0 >= 0 && r0 + maxR <= GRID_N && c0 + maxC <= GRID_N;
      if (!inBounds) return { anchorRow: null, anchorCol: null, valid: false };
      return { anchorRow: r0, anchorCol: c0, valid: canPlace(board, shape, r0, c0) };
    },
    [board, cellPx]
  );

  const handleTrayGrant = (shape: ShapeDef, e: GestureResponderEvent) => {
    if (overlay.visible) return;
    updateBoardRect();
    const { pageX, pageY } = e.nativeEvent;
    const anchor = computeAnchor(shape, pageX, pageY);
    const next: DragState = { shape, pageX, pageY, ...anchor };
    dragRef.current = next;
    setDrag(next);
    setSelectedId(shape.id);
    AudioService.playEffect('tap');
  };

  const handleTrayMove = (shape: ShapeDef, e: GestureResponderEvent) => {
    if (overlay.visible || !dragRef.current) return;
    const { pageX, pageY } = e.nativeEvent;
    const anchor = computeAnchor(shape, pageX, pageY);
    const next: DragState = { shape, pageX, pageY, ...anchor };
    dragRef.current = next;
    setDrag(next);
  };

  const handleTrayRelease = () => {
    const curr = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (!curr) return;
    if (curr.anchorRow !== null && curr.anchorCol !== null && curr.valid) {
      placeShapeAt(curr.shape, curr.anchorRow, curr.anchorCol);
    }
  };

  // Pre-compute ghost cells AND which rows/cols/3x3 boxes WILL clear if dropped right now!
  const preview = useMemo(() => {
    const ghost = new Set<string>();
    const willClear = new Set<string>();
    if (!drag || drag.anchorRow === null || drag.anchorCol === null) {
      return { ghost, willClear, valid: false };
    }
    for (const [dr, dc] of drag.shape.cells) {
      ghost.add(`${drag.anchorRow + dr},${drag.anchorCol + dc}`);
    }
    if (drag.valid) {
      const sim = board.map((row) => [...row]);
      for (const [dr, dc] of drag.shape.cells) {
        sim[drag.anchorRow + dr][drag.anchorCol + dc] = drag.shape.color;
      }
      const { rows, cols, boxes } = computeClears(sim);
      for (const r of rows) for (let c = 0; c < GRID_N; c++) willClear.add(`${r},${c}`);
      for (const c of cols) for (let r = 0; r < GRID_N; r++) willClear.add(`${r},${c}`);
      for (const [br, bc] of boxes) {
        for (let r = br * 3; r < br * 3 + 3; r++) {
          for (let c = bc * 3; c < bc * 3 + 3; c++) willClear.add(`${r},${c}`);
        }
      }
    }
    return { ghost, willClear, valid: drag.valid };
  }, [board, drag]);

  const progressPct = Math.min(100, Math.round((score / targetScore) * 100));

  return (
    <LinearGradient colors={['#090D16', '#111827', '#0B1120']} style={styles.root}>
      <SafeAreaView style={styles.safeArea}>
        {/* Top Bar */}
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} hitSlop={8} style={styles.iconBtn}>
            <Ionicons name="chevron-back" size={24} color="#F8FAFC" />
          </Pressable>
          <Pressable
            onPress={() => {
              AudioService.playEffect('tap');
              setShowPicker(true);
            }}
            style={styles.levelPill}
          >
            <Ionicons name="grid" size={13} color="#38BDF8" />
            <Text style={styles.levelText}>LVL {levelNum}</Text>
            <Ionicons name="chevron-down" size={13} color="#94A3B8" />
          </Pressable>
          <View style={styles.scoreWrap}>
            <Text style={styles.scoreLabel}>BEST</Text>
            <Text style={[styles.scoreVal, { color: '#FACC15' }]}>{Math.max(bestScore, score)}</Text>
          </View>
          <Pressable onPress={() => loadLevel(levelNum)} hitSlop={8} style={styles.iconBtn}>
            <Ionicons name="refresh" size={20} color="#F8FAFC" />
          </Pressable>
        </View>

        {/* Level Target Score Progress Bar */}
        <View style={styles.progressSection}>
          <View style={styles.progressLabels}>
            <Text style={styles.scoreTitle}>
              {score} <Text style={styles.targetMuted}>/ {targetScore}</Text>
            </Text>
            {combo >= 2 ? (
              <View style={styles.comboPill}>
                <Text style={styles.comboText}>COMBO x{combo}</Text>
              </View>
            ) : (
              <Text style={styles.pctText}>{progressPct}%</Text>
            )}
          </View>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
          </View>
        </View>

        {/* 9x9 Block Grid */}
        <View style={styles.boardWrap}>
          <ConfettiBurst active={showConfetti} />
          <View
            ref={boardWrapRef}
            collapsable={false}
            onLayout={updateBoardRect}
            style={[
              styles.gridFrame,
              { width: actualBoardPx + 4, height: actualBoardPx + 4 },
              Shadows.floating,
            ]}
          >
            {board.map((row, r) => (
              <View key={r} style={styles.gridRow}>
                {row.map((val, c) => {
                  const key = `${r},${c}`;
                  const isBoxAlt = (Math.floor(r / 3) + Math.floor(c / 3)) % 2 === 0;
                  const isGhost = preview.ghost.has(key);
                  const isWillClear = preview.willClear.has(key);
                  const isFlashing = flashCells.has(key);
                  const fillColor = isFlashing
                    ? '#FEF08A'
                    : isGhost && preview.valid && drag
                      ? drag.shape.color
                      : isGhost && !preview.valid
                        ? '#EF4444'
                        : val ?? (isBoxAlt ? '#172033' : '#0F172A');

                  return (
                    <Pressable
                      key={c}
                      onPress={() => {
                        if (selectedShape) placeShapeAt(selectedShape, r, c);
                      }}
                      style={[
                        styles.cell,
                        {
                          width: cellPx,
                          height: cellPx,
                          backgroundColor: fillColor,
                          opacity: isGhost ? (preview.valid ? 0.58 : 0.45) : 1,
                          borderColor: isWillClear
                            ? '#FACC15'
                            : isGhost
                              ? preview.valid
                                ? '#FFFFFF'
                                : '#FCA5A5'
                              : c % 3 === 2 || r % 3 === 2
                                ? 'rgba(148,163,184,0.34)'
                                : 'rgba(148,163,184,0.12)',
                          borderWidth: isWillClear || isGhost ? 1.8 : 0.6,
                        },
                      ]}
                    >
                      {val || isGhost ? <View style={styles.cellGloss} /> : null}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        </View>

        {/* Draggable Shape Tray */}
        <View style={styles.trayRow}>
          {tray.map((shape) => {
            const active = shape.id === selectedId;
            const isBeingDragged = drag?.shape.id === shape.id;
            const maxR = Math.max(...shape.cells.map((p) => p[0])) + 1;
            const maxC = Math.max(...shape.cells.map((p) => p[1])) + 1;
            return (
              <View
                key={shape.id}
                collapsable={false}
                onStartShouldSetResponder={() => true}
                onMoveShouldSetResponder={() => true}
                onResponderTerminationRequest={() => false}
                onResponderGrant={(e) => handleTrayGrant(shape, e)}
                onResponderMove={(e) => handleTrayMove(shape, e)}
                onResponderRelease={handleTrayRelease}
                onResponderTerminate={handleTrayRelease}
                style={[
                  styles.trayCard,
                  active && styles.trayCardActive,
                  isBeingDragged && { opacity: 0.25, transform: [{ scale: 0.92 }] },
                ]}
              >
                <View pointerEvents="none" style={{ width: maxC * 19, height: maxR * 19, position: 'relative' }}>
                  {shape.cells.map(([dr, dc], idx) => (
                    <View
                      key={idx}
                      style={[
                        styles.trayTile,
                        {
                          left: dc * 19 + 1,
                          top: dr * 19 + 1,
                          backgroundColor: shape.color,
                        },
                      ]}
                    >
                      <View style={styles.cellGloss} />
                    </View>
                  ))}
                </View>
              </View>
            );
          })}
        </View>

        <Text style={styles.hintText}>
          {preview.willClear.size > 0
            ? 'Release to CLEAR highlighted lines!'
            : 'Drag any block up onto the 9×9 grid (or tap to place)'}
        </Text>

        {/* Floating Full-Scale Dragged Block Overlay */}
        {drag ? (() => {
          const maxR = Math.max(...drag.shape.cells.map((p) => p[0])) + 1;
          const maxC = Math.max(...drag.shape.cells.map((p) => p[1])) + 1;
          const w = maxC * cellPx;
          const h = maxR * cellPx;
          return (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: drag.pageX - w / 2,
                top: drag.pageY - DRAG_LIFT_Y - h / 2,
                width: w,
                height: h,
                zIndex: 99,
              }}
            >
              {drag.shape.cells.map(([dr, dc], idx) => (
                <View
                  key={idx}
                  style={[
                    styles.floatingTile,
                    {
                      left: dc * cellPx + 1,
                      top: dr * cellPx + 1,
                      width: cellPx - 2,
                      height: cellPx - 2,
                      backgroundColor: drag.shape.color,
                    },
                  ]}
                >
                  <View style={styles.cellGloss} />
                </View>
              ))}
            </View>
          );
        })() : null}

        {/* 1-100 Level Picker Modal */}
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
                        AudioService.playEffect('tap');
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
                          <Text style={[styles.levelTileSub, num === levelNum && { color: '#E0F2FE' }]}>
                            {getLevelTarget(num)}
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
          title={overlay.title ?? 'Block Fit'}
          subtitle={overlay.subtitle ?? ''}
          score={overlay.score}
          coinsEarned={overlay.coinsEarned}
          stars={3}
          primaryLabel={overlay.mode === 'victory' && levelNum < TOTAL_LEVELS ? 'Next Level' : 'Play Again'}
          onPrimary={() =>
            loadLevel(overlay.mode === 'victory' && levelNum < TOTAL_LEVELS ? levelNum + 1 : levelNum)
          }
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
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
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
  scoreWrap: { alignItems: 'center' },
  scoreLabel: { fontSize: 9, color: '#64748B', fontWeight: '800' },
  scoreVal: { ...Typography.cardTitle, color: '#F8FAFC', fontSize: 16 },
  progressSection: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.xs,
    gap: 5,
  },
  progressLabels: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  scoreTitle: { ...Typography.cardTitle, color: '#F8FAFC', fontSize: 17 },
  targetMuted: { color: '#64748B', fontSize: 13, fontWeight: '700' },
  pctText: { ...Typography.badge, color: '#38BDF8', fontSize: 12 },
  comboPill: {
    backgroundColor: '#F59E0B',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radii.pill,
  },
  comboText: { fontSize: 10, fontWeight: '900', color: '#0F172A' },
  progressTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: '#1E293B',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#38BDF8',
    borderRadius: 4,
  },
  boardWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  gridFrame: {
    borderWidth: 2,
    borderColor: '#334155',
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#0B1220',
  },
  gridRow: { flexDirection: 'row' },
  cell: {
    borderRadius: 3,
    overflow: 'hidden',
  },
  cellGloss: {
    position: 'absolute',
    top: 1,
    left: 1,
    right: 1,
    height: '38%',
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  trayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    paddingHorizontal: Spacing.md,
    paddingBottom: 10,
  },
  trayCard: {
    width: 102,
    height: 88,
    borderRadius: Radii.lg,
    backgroundColor: '#131B2E',
    borderWidth: 1.5,
    borderColor: '#25324B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  trayCardActive: {
    borderColor: '#38BDF8',
    backgroundColor: '#0F2942',
  },
  trayTile: {
    position: 'absolute',
    width: 17,
    height: 17,
    borderRadius: 4,
    overflow: 'hidden',
  },
  floatingTile: {
    position: 'absolute',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.5)',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 8,
    elevation: 14,
  },
  hintText: {
    ...Typography.caption,
    color: '#94A3B8',
    textAlign: 'center',
    paddingBottom: Spacing.md,
    fontSize: 11.5,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.58)',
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
    width: 54,
    height: 48,
    borderRadius: Radii.md,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelTileActive: { backgroundColor: '#0EA5E9' },
  levelTileNum: { ...Typography.badge, color: '#1E293B', fontSize: 13 },
  levelTileSub: { fontSize: 8.5, fontWeight: '700', color: '#64748B', marginTop: -2 },
});
