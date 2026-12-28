import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  GestureResponderEvent,
  Modal,
  Platform,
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
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { useTimeoutRegistry } from '@/hooks/useTimeoutRegistry';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';
import { AnimalIcon, ZOO_ANIMALS } from './animals';

const GRID = 6;
const ANIMAL_COUNT = 6;
const TOTAL_LEVELS = 100;

type Board = number[][];

interface MatchGroup {
  cells: Array<[number, number]>;
  animalId: number;
}

interface BurstBubble {
  id: number;
  x: number;
  y: number;
  color: string;
}

function randomAnimal(): number {
  return Math.floor(Math.random() * ANIMAL_COUNT);
}

function findMatches(board: Board): MatchGroup[] {
  const groups: MatchGroup[] = [];
  for (let r = 0; r < GRID; r++) {
    let c = 0;
    while (c < GRID) {
      const val = board[r][c];
      if (val < 0) {
        c++;
        continue;
      }
      let end = c + 1;
      while (end < GRID && board[r][end] === val) end++;
      if (end - c >= 3) {
        const cells: Array<[number, number]> = [];
        for (let k = c; k < end; k++) cells.push([r, k]);
        groups.push({ cells, animalId: val });
      }
      c = end;
    }
  }
  for (let c = 0; c < GRID; c++) {
    let r = 0;
    while (r < GRID) {
      const val = board[r][c];
      if (val < 0) {
        r++;
        continue;
      }
      let end = r + 1;
      while (end < GRID && board[end][c] === val) end++;
      if (end - r >= 3) {
        const cells: Array<[number, number]> = [];
        for (let k = r; k < end; k++) cells.push([k, c]);
        groups.push({ cells, animalId: val });
      }
      r = end;
    }
  }
  return groups;
}

function swapCellsCopy(board: Board, r1: number, c1: number, r2: number, c2: number): Board {
  const next = board.map((r) => [...r]);
  const tmp = next[r1][c1];
  next[r1][c1] = next[r2][c2];
  next[r2][c2] = tmp;
  return next;
}

function createStartingBoard(): Board {
  const b: Board = Array.from({ length: GRID }, () => Array(GRID).fill(0));
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      let id = randomAnimal();
      let tries = 0;
      while (
        tries < 12 &&
        ((c >= 2 && b[r][c - 1] === id && b[r][c - 2] === id) ||
          (r >= 2 && b[r - 1][c] === id && b[r - 2][c] === id))
      ) {
        id = randomAnimal();
        tries++;
      }
      b[r][c] = id;
    }
  }
  return b;
}

function applyGravityAndRefill(board: Board): { next: Board; fellKeys: string[] } {
  const next = board.map((r) => [...r]);
  const fellKeys: string[] = [];
  for (let c = 0; c < GRID; c++) {
    let write = GRID - 1;
    for (let r = GRID - 1; r >= 0; r--) {
      if (next[r][c] >= 0) {
        next[write][c] = next[r][c];
        if (write !== r) {
          next[r][c] = -1;
          fellKeys.push(`${write},${c}`);
        }
        write--;
      }
    }
    while (write >= 0) {
      next[write][c] = randomAnimal();
      fellKeys.push(`${write},${c}`);
      write--;
    }
  }
  return { next, fellKeys };
}

function findHintMove(board: Board): string | null {
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      if (c + 1 < GRID && findMatches(swapCellsCopy(board, r, c, r, c + 1)).length > 0) {
        return `Row ${r + 1}, Col ${c + 1} →`;
      }
      if (r + 1 < GRID && findMatches(swapCellsCopy(board, r, c, r + 1, c)).length > 0) {
        return `Row ${r + 1}, Col ${c + 1} ↓`;
      }
    }
  }
  return null;
}

function getLevelConfig(level: number) {
  // Tuned so every level (~4–5 minutes of relaxed play) progresses steadily
  const target = 4200 + (level - 1) * 450;
  return { target };
}

interface BubblePopFxProps {
  x: number;
  y: number;
  color: string;
}

const BubblePopFx: React.FC<BubblePopFxProps> = React.memo(({ x, y, color }) => {
  const scale = useSharedValue(0.3);
  const opacity = useSharedValue(1);

  useEffect(() => {
    scale.value = withTiming(1.65, { duration: 360, easing: Easing.out(Easing.cubic) });
    opacity.value = withTiming(0, { duration: 380, easing: Easing.out(Easing.quad) });
  }, [opacity, scale]);

  const anim = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.bubbleFx,
        { left: x - 28, top: y - 28, borderColor: color },
        anim,
      ]}
    >
      <View style={[styles.bubbleDot, styles.bubbleDotA, { backgroundColor: color }]} />
      <View style={[styles.bubbleDot, styles.bubbleDotB, { backgroundColor: '#FFFFFF' }]} />
      <View style={[styles.bubbleDot, styles.bubbleDotC, { backgroundColor: color }]} />
      <View style={[styles.bubbleDot, styles.bubbleDotD, { backgroundColor: '#FEF08A' }]} />
    </Animated.View>
  );
});

interface PetTileProps {
  row: number;
  col: number;
  animalId: number;
  cellPx: number;
  isPopping: boolean;
  isBlinking: boolean;
  fallTick: number;
  shakeTick: number;
}

const PetTile: React.FC<PetTileProps> = React.memo(
  ({ row, col, animalId, cellPx, isPopping, isBlinking, fallTick, shakeTick }) => {
    const scale = useSharedValue(1);
    const fallY = useSharedValue(0);
    const shakeX = useSharedValue(0);
    const popScale = useSharedValue(1);

    // Gentle staggered living breathing
    useEffect(() => {
      if (animalId < 0) return;
      const delay = ((row * 3 + col * 5) % 8) * 160;
      const t = setTimeout(() => {
        scale.value = withRepeat(
          withSequence(
            withTiming(1.04, { duration: 1350, easing: Easing.inOut(Easing.sin) }),
            withTiming(0.97, { duration: 1350, easing: Easing.inOut(Easing.sin) })
          ),
          -1,
          true
        );
      }, delay);
      return () => clearTimeout(t);
    }, [animalId, col, row, scale]);

    // Smooth gravity drop + springy landing bounce
    useEffect(() => {
      if (fallTick > 0) {
        fallY.value = -cellPx * 0.95;
        fallY.value = withSpring(0, { damping: 12, stiffness: 250 });
        scale.value = withSequence(
          withTiming(0.86, { duration: 90 }),
          withSpring(1.08, { damping: 9, stiffness: 280 }),
          withSpring(1, { damping: 12, stiffness: 240 })
        );
      }
    }, [cellPx, fallTick, fallY, scale]);

    // Bubble-expand pop when matched
    useEffect(() => {
      if (isPopping) {
        popScale.value = withSequence(
          withTiming(1.32, { duration: 140, easing: Easing.out(Easing.back(2)) }),
          withTiming(0.1, { duration: 130, easing: Easing.in(Easing.quad) })
        );
      } else {
        popScale.value = 1;
      }
    }, [isPopping, popScale]);

    // Playful wiggle on non-match swipe
    useEffect(() => {
      if (shakeTick > 0) {
        shakeX.value = withSequence(
          withTiming(-5, { duration: 40 }),
          withTiming(5, { duration: 40 }),
          withTiming(-4, { duration: 40 }),
          withTiming(0, { duration: 40 })
        );
      }
    }, [shakeTick, shakeX]);

    const animStyle = useAnimatedStyle(() => ({
      transform: [
        { translateX: shakeX.value },
        { translateY: fallY.value },
        { scale: isPopping ? popScale.value : scale.value },
      ],
      opacity: isPopping ? 0.85 : 1,
    }));

    const meta = animalId >= 0 ? ZOO_ANIMALS[animalId] : null;
    const iconSize = Math.floor(cellPx * 0.78);

    return (
      <View
        style={[
          styles.tile,
          {
            width: cellPx,
            height: cellPx,
            backgroundColor: isPopping ? '#FEF08A' : meta?.bg ?? '#FFFFFF',
            borderColor: isPopping ? '#F59E0B' : meta?.border ?? '#E2E8F0',
          },
        ]}
      >
        {animalId >= 0 && (
          <Animated.View style={animStyle}>
            <AnimalIcon id={animalId} size={iconSize} blinking={isBlinking} />
          </Animated.View>
        )}
      </View>
    );
  }
);

export function ZooDokuGame() {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const { recordGameResult, gameProgress, isDark } = useBlinzo();
  const textMain = isDark ? '#FFFFFF' : '#0F172A';
  const textSub = isDark ? '#CBE0E6' : '#475569';
  const surfaceBg = isDark ? 'rgba(22,34,40,0.92)' : 'rgba(255,255,255,0.92)';
  const surfaceBorder = isDark ? '#3D6472' : '#DCE7F5';
  const savedLevel = Math.max(1, gameProgress.zooDoku?.unlockedLevel ?? 1);
  const { scheduleTimeout, clearAllTimeouts } = useTimeoutRegistry();

  const [levelNum, setLevelNum] = useState(savedLevel);
  const [board, setBoard] = useState<Board>(() => createStartingBoard());
  const [score, setScore] = useState(0);
  const [targetScore, setTargetScore] = useState(() => getLevelConfig(savedLevel).target);
  const [combo, setCombo] = useState(0);
  const [selectedCell, setSelectedCell] = useState<{ r: number; c: number } | null>(null);
  const [dragVisual, setDragVisual] = useState<{
    r: number;
    c: number;
    dx: number;
    dy: number;
  } | null>(null);
  const [hintsLeft, setHintsLeft] = useState(3);
  const [poppingKeys, setPoppingKeys] = useState<Set<string>>(new Set());
  const [fallMap, setFallMap] = useState<Record<string, number>>({});
  const [shakeMap, setShakeMap] = useState<Record<string, number>>({});
  const [bubbles, setBubbles] = useState<BurstBubble[]>([]);
  const [blinkKey, setBlinkKey] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const blinkTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const boardFrameRef = useRef<React.ComponentRef<typeof View> | null>(null);
  const boardRectRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const endedRef = useRef(false);
  const scoreRef = useRef(0);
  scoreRef.current = score;

  const swipeRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    row: number;
    col: number;
    axis: 'none' | 'row' | 'col';
    triggered: boolean;
  }>({ active: false, startX: 0, startY: 0, row: 0, col: 0, axis: 'none', triggered: false });

  // Bigger, bold board filling almost full mobile width & vertical play area
  const boardPx = Math.min(width - 12, height - 250, 440);
  const cellPx = Math.floor(boardPx / GRID);
  const exactBoardPx = cellPx * GRID;

  const refreshBoardRect = useCallback(() => {
    boardFrameRef.current?.measureInWindow((x, y) => {
      if (Number.isFinite(x) && Number.isFinite(y)) {
        boardRectRef.current = { x, y };
      }
    });
  }, []);

  const finishRound = useCallback(
    (finalScore: number, won: boolean) => {
      if (endedRef.current) return;
      endedRef.current = true;
      const coinsEarned = won ? 22 + Math.floor(levelNum / 5) * 5 : 6;
      if (won) setShowConfetti(true);
      AudioService.playEffect(won ? 'victory' : 'gameover');
      void AudioService.playHaptic(won ? 'success' : 'medium');
      void recordGameResult({
        gameId: 'zooDoku',
        score: finalScore,
        coinsEarned,
        levelCompleted: won ? levelNum : undefined,
        won,
      });
      scheduleTimeout(() => {
        setOverlay({
          visible: true,
          mode: won ? 'victory' : 'gameover',
          coinsEarned,
        });
      }, 420);
    },
    [levelNum, recordGameResult, scheduleTimeout]
  );

  // Chill mode — no countdown timer! Play at your own pace and chase combos.

  // Random adorable animal blinks
  useEffect(() => {
    if (overlay.visible) return;
    blinkTimerRef.current = setInterval(() => {
      const k = `${Math.floor(Math.random() * GRID)},${Math.floor(Math.random() * GRID)}`;
      setBlinkKey(k);
      scheduleTimeout(() => setBlinkKey((curr) => (curr === k ? null : curr)), 180);
    }, 1150);
    return () => {
      if (blinkTimerRef.current) {
        clearInterval(blinkTimerRef.current);
        blinkTimerRef.current = null;
      }
    };
  }, [overlay.visible, scheduleTimeout]);

  useAppStatePause(() => {
    clearAllTimeouts();
    if (blinkTimerRef.current) {
      clearInterval(blinkTimerRef.current);
      blinkTimerRef.current = null;
    }
    setBusy(false);
    setOverlay((prev) => (prev.visible ? prev : { visible: true, mode: 'paused' }));
  }, !overlay.visible);

  const flashBanner = useCallback(
    (text: string) => {
      setBanner(text);
      scheduleTimeout(() => setBanner(null), 950);
    },
    [scheduleTimeout]
  );

  const loadLevel = useCallback(
    (lvl: number, showIntro = false) => {
      clearAllTimeouts();
      endedRef.current = false;
      const clamped = Math.max(1, Math.min(TOTAL_LEVELS, lvl));
      const cfg = getLevelConfig(clamped);
      setLevelNum(clamped);
      setBoard(createStartingBoard());
      setScore(0);
      setTargetScore(cfg.target);
      setCombo(0);
      setSelectedCell(null);
      setDragVisual(null);
      setHintsLeft(3);
      setPoppingKeys(new Set());
      setFallMap({});
      setShakeMap({});
      setBubbles([]);
      setBanner(null);
      setBusy(false);
      setShowConfetti(false);
      setOverlay({ visible: showIntro, mode: 'intro' });
    },
    [clearAllTimeouts]
  );

  const spawnBubbleBursts = useCallback(
    (cells: Array<{ r: number; c: number; color: string }>) => {
      const created: BurstBubble[] = cells.map((it, idx) => ({
        id: Date.now() + idx + Math.random(),
        x: (it.c + 0.5) * cellPx,
        y: (it.r + 0.5) * cellPx,
        color: it.color,
      }));
      setBubbles((prev) => [...prev.slice(-18), ...created]);
      const ids = new Set(created.map((b) => b.id));
      scheduleTimeout(() => {
        setBubbles((prev) => prev.filter((b) => !ids.has(b.id)));
      }, 420);
    },
    [cellPx, scheduleTimeout]
  );

  const resolveCascades = useCallback(
    (startBoard: Board, runningScore: number, chain = 1) => {
      const groups = findMatches(startBoard);
      if (groups.length === 0) {
        setCombo(0);
        setBusy(false);
        if (runningScore >= targetScore && !endedRef.current) {
          finishRound(runningScore, true);
        }
        return;
      }

      const popSet = new Set<string>();
      const burstItems: Array<{ r: number; c: number; color: string }> = [];
      let matchedTotal = 0;
      let leadAnimal = 0;
      for (const g of groups) {
        leadAnimal = g.animalId;
        const color = ZOO_ANIMALS[g.animalId].border;
        matchedTotal += g.cells.length;
        for (const [r, c] of g.cells) {
          popSet.add(`${r},${c}`);
          burstItems.push({ r, c, color });
        }
      }

      const gained = Math.round(
        (matchedTotal * 10 + (groups.length > 1 ? 20 : 0)) * (1 + (chain - 1) * 0.45)
      );
      const nextScore = runningScore + gained;
      setPoppingKeys(popSet);
      spawnBubbleBursts(burstItems);
      setCombo(chain);
      setScore(nextScore);

      const petName = ZOO_ANIMALS[leadAnimal].name.toUpperCase();
      flashBanner(
        chain >= 2 ? `${petName} ×${chain} COMBO! +${gained}` : `${petName} BUBBLE POP! +${gained}`
      );
      AudioService.playEffect(chain >= 2 ? 'victory' : 'pop');
      void AudioService.playHaptic(chain >= 2 ? 'medium' : 'light');

      scheduleTimeout(() => {
        const cleared = startBoard.map((r) => [...r]);
        for (const k of popSet) {
          const [rr, cc] = k.split(',').map(Number);
          cleared[rr][cc] = -1;
        }
        const { next: refilled, fellKeys } = applyGravityAndRefill(cleared);
        setPoppingKeys(new Set());
        setBoard(refilled);
        setFallMap((prev) => {
          const next = { ...prev };
          for (const k of fellKeys) next[k] = (next[k] ?? 0) + 1;
          return next;
        });

        scheduleTimeout(() => {
          resolveCascades(refilled, nextScore, chain + 1);
        }, 280);
      }, 250);
    },
    [finishRound, flashBanner, scheduleTimeout, spawnBubbleBursts, targetScore]
  );

  const performSwap = useCallback(
    (r1: number, c1: number, r2: number, c2: number) => {
      if (busy || overlay.visible || endedRef.current) return;
      if (r2 < 0 || r2 >= GRID || c2 < 0 || c2 >= GRID) return;
      if (Math.abs(r1 - r2) + Math.abs(c1 - c2) !== 1) return;

      const candidate = swapCellsCopy(board, r1, c1, r2, c2);
      const matches = findMatches(candidate);
      setSelectedCell(null);

      if (matches.length === 0) {
        setShakeMap((prev) => ({
          ...prev,
          [`${r1},${c1}`]: (prev[`${r1},${c1}`] ?? 0) + 1,
          [`${r2},${c2}`]: (prev[`${r2},${c2}`] ?? 0) + 1,
        }));
        flashBanner('NO MATCH!');
        AudioService.playEffect('tap');
        void AudioService.playHaptic('light');
        return;
      }

      setBusy(true);
      setBoard(candidate);
      AudioService.playEffect('whoosh');
      resolveCascades(candidate, score, 1);
    },
    [board, busy, flashBanner, overlay.visible, resolveCascades, score]
  );

  const beginCellDrag = useCallback(
    (row: number, col: number, pageX: number, pageY: number) => {
      if (busy || overlay.visible) return;
      swipeRef.current = {
        active: true,
        startX: pageX,
        startY: pageY,
        row,
        col,
        axis: 'none',
        triggered: false,
      };
      setDragVisual(null);
    },
    [busy, overlay.visible]
  );

  const moveBoardDrag = useCallback(
    (pageX: number, pageY: number) => {
      const sw = swipeRef.current;
      if (!sw.active || sw.triggered || busy || overlay.visible) return;
      const dx = pageX - sw.startX;
      const dy = pageY - sw.startY;
      // Lock strictly to one direction on the single touched animal cube
      if (sw.axis === 'none') {
        if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
          sw.axis = Math.abs(dx) >= Math.abs(dy) ? 'row' : 'col';
          void AudioService.playHaptic('light');
        } else {
          return;
        }
      }
      const triggerPx = Math.max(22, Math.min(38, cellPx * 0.42));
      if (sw.axis === 'row') {
        const clamped = Math.max(-cellPx * 0.72, Math.min(cellPx * 0.72, dx));
        setDragVisual({ r: sw.row, c: sw.col, dx: clamped, dy: 0 });
        if (Math.abs(dx) >= triggerPx) {
          sw.triggered = true;
          setDragVisual(null);
          performSwap(sw.row, sw.col, sw.row, sw.col + (dx > 0 ? 1 : -1));
        }
      } else {
        const clamped = Math.max(-cellPx * 0.72, Math.min(cellPx * 0.72, dy));
        setDragVisual({ r: sw.row, c: sw.col, dx: 0, dy: clamped });
        if (Math.abs(dy) >= triggerPx) {
          sw.triggered = true;
          setDragVisual(null);
          performSwap(sw.row, sw.col, sw.row + (dy > 0 ? 1 : -1), sw.col);
        }
      }
    },
    [busy, cellPx, overlay.visible, performSwap]
  );

  const endBoardDrag = useCallback(() => {
    const sw = swipeRef.current;
    // Also support tap/click-to-swap for easy mouse or finger play!
    if (sw.active && !sw.triggered && !busy && !overlay.visible) {
      if (selectedCell && Math.abs(selectedCell.r - sw.row) + Math.abs(selectedCell.c - sw.col) === 1) {
        performSwap(selectedCell.r, selectedCell.c, sw.row, sw.col);
      } else if (selectedCell && selectedCell.r === sw.row && selectedCell.c === sw.col) {
        setSelectedCell(null);
      } else {
        setSelectedCell({ r: sw.row, c: sw.col });
        void AudioService.playHaptic('light');
      }
    }
    swipeRef.current.active = false;
    swipeRef.current.axis = 'none';
    setDragVisual(null);
  }, [busy, overlay.visible, performSwap, selectedCell]);

  const onMoveEvent = useCallback(
    (e: GestureResponderEvent) => {
      moveBoardDrag(e.nativeEvent.pageX, e.nativeEvent.pageY);
    },
    [moveBoardDrag]
  );

  const onEndEvent = endBoardDrag;

  // Web mouse/trackpad move & release handlers (cell start fires on each hit cell!)
  const webBoardMoveHandlers =
    Platform.OS === 'web'
      ? {
          onPointerMove: (e: { clientX: number; clientY: number }) => {
            moveBoardDrag(e.clientX, e.clientY);
          },
          onPointerUp: endBoardDrag,
          onPointerCancel: endBoardDrag,
          onPointerLeave: endBoardDrag,
        }
      : {};

  const handleHint = useCallback(() => {
    if (busy || overlay.visible || hintsLeft <= 0) return;
    const hint = findHintMove(board);
    if (!hint) {
      setBoard(createStartingBoard());
      flashBanner('FRESH ZOO!');
      return;
    }
    setHintsLeft((h) => h - 1);
    flashBanner(`HINT: ${hint}`);
    AudioService.playEffect('select');
  }, [board, busy, flashBanner, hintsLeft, overlay.visible]);

  const handleShuffle = useCallback(() => {
    if (busy || overlay.visible) return;
    setBoard(createStartingBoard());
    flashBanner('SHUFFLED!');
    AudioService.playEffect('whoosh');
  }, [busy, flashBanner, overlay.visible]);

  const scoreRatio = Math.min(1, score / Math.max(1, targetScore));
  const scorePct = Math.min(100, Number((scoreRatio * 100).toFixed(1)));

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Zoo Slide"
          levelLabel={`LV ${levelNum} / ${TOTAL_LEVELS}`}
          score={score}
          accentColor={Colors.mint}
          onPause={() => setOverlay({ visible: true, mode: 'paused' })}
          onRestart={() => loadLevel(levelNum, false)}
        />

        {/* Relaxing Goal Progress Bar (NO timer!) */}
        <View style={styles.barsWrap}>
          <View style={styles.barHeader}>
            <Text style={[styles.barLabel, { color: textMain }]}>
              GOAL: {score} / {targetScore} ({scorePct}%)
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {combo >= 2 && <Text style={styles.comboPill}>×{combo} CHAIN!</Text>}
              <Pressable
                style={[styles.levelBtn, { backgroundColor: surfaceBg, borderWidth: 1, borderColor: surfaceBorder }]}
                onPress={() => setShowPicker(true)}
              >
                <Ionicons name="grid" size={12} color={textMain} />
                <Text style={[styles.levelBtnText, { color: textMain }]}>100 Levels</Text>
              </Pressable>
            </View>
          </View>
          <View style={[styles.progressTrack, isDark ? { backgroundColor: 'rgba(255,255,255,0.16)' } : null]}>
            <View style={[styles.progressFill, { width: `${scorePct}%` }]} />
          </View>
        </View>

        {/* Reaction Bubble / Tip */}
        <View style={styles.bannerSlot}>
          {banner ? (
            <View style={styles.bannerPill}>
              <Text style={styles.bannerText}>{banner}</Text>
            </View>
          ) : (
            <Text style={[styles.tipText, { color: textSub }]}>
              Swipe or tap any animal to swap with a neighbor!
            </Text>
          )}
        </View>

        {/* Swipable 6×6 Zoo Board with Floating Bubble Pop Effects */}
        <View style={styles.boardOuter}>
          <ConfettiBurst active={showConfetti} />
          <View
            ref={boardFrameRef}
            onLayout={refreshBoardRect}
            {...(webBoardMoveHandlers as Record<string, unknown>)}
            style={[
              styles.boardFrame,
              Shadows.floating,
              { width: exactBoardPx + 8, height: exactBoardPx + 8 },
              Platform.OS === 'web'
                ? ({ cursor: 'grab', userSelect: 'none', touchAction: 'none' } as Record<string, string>)
                : null,
            ]}
          >
            {board.map((rowArr, r) => (
              <View key={r} pointerEvents="none" style={styles.row}>
                {rowArr.map((val, c) => {
                  const k = `${r},${c}`;
                  const isDragged = dragVisual?.r === r && dragVisual?.c === c;
                  const isSelected = selectedCell?.r === r && selectedCell?.c === c;
                  return (
                    <View
                      key={c}
                      style={[
                        isDragged
                          ? {
                              zIndex: 20,
                              transform: [
                                { translateX: dragVisual.dx },
                                { translateY: dragVisual.dy },
                                { scale: 1.08 },
                              ],
                            }
                          : undefined,
                        isSelected
                          ? {
                              zIndex: 10,
                              borderRadius: 10,
                              borderWidth: 2.5,
                              borderColor: '#0EA5E9',
                            }
                          : undefined,
                      ]}
                    >
                      <PetTile
                        row={r}
                        col={c}
                        animalId={val}
                        cellPx={cellPx}
                        isPopping={poppingKeys.has(k)}
                        isBlinking={blinkKey === k}
                        fallTick={fallMap[k] ?? 0}
                        shakeTick={shakeMap[k] ?? 0}
                      />
                    </View>
                  );
                })}
              </View>
            ))}
            {/* Exact per-cell invisible hit overlay — immune to status-bar or border offset bugs! */}
            <View
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: exactBoardPx,
                height: exactBoardPx,
              }}
            >
              {Array.from({ length: GRID }, (_, hr) => (
                <View key={hr} style={styles.row}>
                  {Array.from({ length: GRID }, (_, hc) => (
                    <View
                      key={hc}
                      style={{ width: cellPx, height: cellPx }}
                      onStartShouldSetResponder={() => true}
                      onMoveShouldSetResponder={() => true}
                      onResponderTerminationRequest={() => false}
                      onResponderGrant={(e) => {
                        beginCellDrag(hr, hc, e.nativeEvent.pageX, e.nativeEvent.pageY);
                      }}
                      onResponderMove={onMoveEvent}
                      onResponderRelease={onEndEvent}
                      onResponderTerminate={onEndEvent}
                      {...(Platform.OS === 'web'
                        ? ({
                            onPointerDown: (e: {
                              clientX: number;
                              clientY: number;
                              preventDefault?: () => void;
                            }) => {
                              e.preventDefault?.();
                              beginCellDrag(hr, hc, e.clientX, e.clientY);
                            },
                          } as Record<string, unknown>)
                        : {})}
                    />
                  ))}
                </View>
              ))}
            </View>
            {/* Expanding shimmering bubble-burst ring particles */}
            {bubbles.map((b) => (
              <BubblePopFx key={b.id} x={b.x} y={b.y} color={b.color} />
            ))}
          </View>
        </View>

        {/* Fun Tools Row */}
        <View style={styles.toolsRow}>
          <Pressable
            onPress={handleHint}
            style={[styles.toolBtn, styles.hintBtn, hintsLeft === 0 && styles.disabled]}
          >
            <Ionicons name="bulb" size={18} color="#92400E" />
            <Text style={[styles.toolLabel, { color: '#92400E' }]}>Hint ({hintsLeft})</Text>
          </Pressable>
          <Pressable
            onPress={handleShuffle}
            style={[styles.toolBtn, { backgroundColor: surfaceBg, borderColor: surfaceBorder }]}
          >
            <Ionicons name="shuffle" size={18} color={textMain} />
            <Text style={[styles.toolLabel, { color: textMain }]}>Shuffle</Text>
          </Pressable>
        </View>
      </SafeAreaView>

      {/* 100-Level Picker Modal */}
      <Modal
        visible={showPicker}
        transparent
        animationType="fade"
        onRequestClose={() => setShowPicker(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.pickerCard, { backgroundColor: isDark ? '#162228' : '#FFFFFF' }]}>
            <View style={styles.pickerHeader}>
              <View>
                <Text style={[styles.pickerTitle, { color: textMain }]}>Select Level (1–100)</Text>
                <Text style={{ fontSize: 11, color: textSub, fontWeight: '600', marginTop: 1 }}>
                  Unlocked: {Math.min(TOTAL_LEVELS, savedLevel)} / {TOTAL_LEVELS}
                </Text>
              </View>
              <Pressable onPress={() => setShowPicker(false)}>
                <Ionicons name="close-circle" size={26} color="#64748B" />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.pickerGrid}>
              {Array.from({ length: TOTAL_LEVELS }, (_, idx) => {
                const lvl = idx + 1;
                const locked = lvl > savedLevel;
                const active = lvl === levelNum;
                return (
                  <Pressable
                    key={lvl}
                    disabled={locked}
                    onPress={() => {
                      setShowPicker(false);
                      loadLevel(lvl, false);
                    }}
                    style={[
                      styles.lvlTile,
                      isDark && !active ? { backgroundColor: '#1E2E35' } : null,
                      active && styles.lvlTileActive,
                      locked && { opacity: 0.45 },
                    ]}
                  >
                    {locked ? (
                      <View style={{ alignItems: 'center' }}>
                        <Ionicons name="lock-closed" size={11} color="#94A3B8" />
                        <Text style={{ fontSize: 9, color: '#94A3B8', fontWeight: '700' }}>
                          {lvl}
                        </Text>
                      </View>
                    ) : (
                      <Text
                        style={[
                          styles.lvlText,
                          isDark && !active ? { color: '#F8FAFC' } : null,
                          active && { color: '#FFFFFF' },
                        ]}
                      >
                        {lvl}
                      </Text>
                    )}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <GameOverlayModal
        visible={overlay.visible}
        mode={overlay.mode}
        title={
          overlay.mode === 'victory'
            ? `Level ${levelNum} Clear!`
            : overlay.mode === 'gameover'
            ? 'Time Up!'
            : 'Zoo Slide'
        }
        subtitle={
          overlay.mode === 'intro'
            ? 'Relax — no timer! Swipe rows or columns to burst 3+ cute animals in bubbles & chain huge combos!'
            : overlay.mode === 'victory'
            ? `Scored ${score} / ${targetScore} — ready for the next Zoo level?`
            : `Scored ${score} / ${targetScore} — give it another go!`
        }
        score={score}
        coinsEarned={overlay.coinsEarned}
        stars={overlay.mode === 'victory' ? 3 : undefined}
        primaryLabel={
          overlay.mode === 'paused'
            ? 'Resume'
            : overlay.mode === 'victory'
            ? levelNum < TOTAL_LEVELS
              ? `Level ${levelNum + 1}`
              : 'Play Again'
            : 'Play Now'
        }
        onPrimary={() => {
          if (overlay.mode === 'paused') {
            setOverlay({ visible: false, mode: 'paused' });
          } else if (overlay.mode === 'victory') {
            loadLevel(levelNum < TOTAL_LEVELS ? levelNum + 1 : 1, false);
          } else {
            loadLevel(levelNum, false);
          }
        }}
        secondaryLabel={overlay.mode === 'intro' ? 'Back' : 'Restart'}
        onSecondary={() => {
          if (overlay.mode === 'intro') router.back();
          else loadLevel(levelNum, false);
        }}
      />
    </UniverseBackground>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    justifyContent: 'space-between',
    paddingBottom: Spacing.md,
  },
  barsWrap: {
    paddingHorizontal: Spacing.lg,
    marginTop: 4,
    gap: 4,
  },
  barHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  barLabel: {
    ...Typography.badge,
    fontSize: 11,
    color: '#0F172A',
  },
  timeLabel: {
    ...Typography.badge,
    fontSize: 11,
  },
  levelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.9)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  levelBtnText: {
    ...Typography.badge,
    fontSize: 10,
    color: '#0F172A',
  },
  progressTrack: {
    width: '100%',
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(15,23,42,0.12)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: '#10B981',
  },
  comboPill: {
    ...Typography.badge,
    fontSize: 11,
    color: '#EA580C',
  },
  bannerSlot: {
    minHeight: 30,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
  },
  bannerPill: {
    backgroundColor: '#F59E0B',
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: Radii.pill,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  bannerText: {
    ...Typography.badge,
    fontSize: 12,
    color: '#FFFFFF',
  },
  tipText: {
    ...Typography.caption,
    fontSize: 11,
    color: '#475569',
    textAlign: 'center',
  },
  boardOuter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boardFrame: {
    borderWidth: 4,
    borderColor: '#1E3A8A',
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
  },
  row: {
    flexDirection: 'row',
  },
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  bubbleFx: {
    position: 'absolute',
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 3.5,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  bubbleDot: {
    position: 'absolute',
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  bubbleDotA: { top: -5, left: 22 },
  bubbleDotB: { bottom: -5, right: 18 },
  bubbleDotC: { top: 20, left: -5 },
  bubbleDotD: { top: 18, right: -5 },
  toolsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: Spacing.md,
  },
  toolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.92)',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: Radii.pill,
    borderWidth: 1.5,
    borderColor: '#DCE7F5',
  },
  hintBtn: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
  },
  disabled: {
    opacity: 0.42,
  },
  toolLabel: {
    ...Typography.badge,
    fontSize: 12,
    color: '#0F172A',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  pickerCard: {
    width: '100%',
    maxHeight: '75%',
    backgroundColor: '#FFFFFF',
    borderRadius: Radii.xl,
    padding: Spacing.md,
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  pickerTitle: {
    ...Typography.h3,
    color: '#0F172A',
  },
  pickerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
    paddingBottom: 12,
  },
  lvlTile: {
    width: 48,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lvlTileActive: {
    backgroundColor: Colors.mint,
  },
  lvlText: {
    ...Typography.badge,
    color: '#0F172A',
    fontSize: 13,
  },
});
