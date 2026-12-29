import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import Svg, { Circle, G, Line, Path, Polygon } from 'react-native-svg';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';
import {
  ArrowDir,
  ArrowEntity,
  DIR_DELTA,
  findBlocker,
  getArrowOutLevel,
  TOTAL_ARROW_OUT_LEVELS,
} from './levels';

const MAX_LIVES = 3;
const STARS_STORAGE_KEY = 'blinzo.arrowOutStars';
const REVIVE_COST = 20;

type BoardThemeKey = 'classic' | 'midnight' | 'pastel';

const BOARD_THEMES: Record<
  BoardThemeKey,
  {
    label: string;
    bg: string;
    arrow: string;
    grid: string;
    divider: string;
    text: string;
    subText: string;
    exit: string;
    pillBg: string;
    pillBorder: string;
  }
> = {
  classic: {
    label: 'Classic',
    bg: '#FFFFFF',
    arrow: '#1E293B',
    grid: '#E2E8F0',
    divider: '#F1F5F9',
    text: '#0F172A',
    subText: '#64748B',
    exit: '#0EA5E9',
    pillBg: '#F8FAFC',
    pillBorder: '#E2E8F0',
  },
  midnight: {
    label: 'Midnight',
    bg: '#0F172A',
    arrow: '#E2E8F0',
    grid: '#1E293B',
    divider: '#1E293B',
    text: '#F8FAFC',
    subText: '#94A3B8',
    exit: '#38BDF8',
    pillBg: '#1E293B',
    pillBorder: '#334155',
  },
  pastel: {
    label: 'Color',
    bg: '#FFFBF5',
    arrow: '#1E293B',
    grid: '#EDE9DF',
    divider: '#F3EFE6',
    text: '#1E293B',
    subText: '#78716C',
    exit: '#0EA5E9',
    pillBg: '#FFF7ED',
    pillBorder: '#FED7AA',
  },
};

const PASTEL_ARROW_COLORS = [
  '#1E293B',
  '#0369A1',
  '#047857',
  '#B45309',
  '#9D174D',
  '#4338CA',
];

const THEME_ORDER: BoardThemeKey[] = ['classic', 'midnight', 'pastel'];

interface FlyingExit {
  arrow: ArrowEntity;
  progress: number; // 0..1
}

interface CollisionBump {
  arrowId: string;
  blockerId: string;
  dir: ArrowDir;
  hitPoint: { r: number; c: number };
  stepsToHit: number;
  progress: number; // 0..1..0
}

interface Point2D {
  x: number;
  y: number;
}

/**
 * Samples a continuous slice [startS, endS] along a polyline track (in pixel space).
 * Returns the SVG path string plus head position and unit tangent direction.
 */
function samplePolylineSlice(
  track: Point2D[],
  startS: number,
  endS: number
): { d: string; head: Point2D; ux: number; uy: number } | null {
  if (track.length < 2 || endS <= startS + 0.5) return null;

  const cum: number[] = [0];
  for (let i = 1; i < track.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(track[i].x - track[i - 1].x, track[i].y - track[i - 1].y));
  }
  const total = cum[cum.length - 1];
  const s0 = Math.max(0, Math.min(total, startS));
  const s1 = Math.max(s0, Math.min(total, endS));
  if (s1 <= s0 + 0.5) return null;

  const interpAt = (s: number): { pt: Point2D; segIdx: number } => {
    for (let i = 1; i < cum.length; i++) {
      if (s <= cum[i] || i === cum.length - 1) {
        const segLen = Math.max(1e-5, cum[i] - cum[i - 1]);
        const t = Math.max(0, Math.min(1, (s - cum[i - 1]) / segLen));
        return {
          pt: {
            x: track[i - 1].x + (track[i].x - track[i - 1].x) * t,
            y: track[i - 1].y + (track[i].y - track[i - 1].y) * t,
          },
          segIdx: i - 1,
        };
      }
    }
    return { pt: track[track.length - 1], segIdx: track.length - 2 };
  };

  const a = interpAt(s0);
  const b = interpAt(s1);
  const pts: Point2D[] = [a.pt];
  for (let i = a.segIdx + 1; i <= b.segIdx; i++) {
    if (cum[i] > s0 + 0.1 && cum[i] < s1 - 0.1) {
      pts.push(track[i]);
    }
  }
  pts.push(b.pt);

  const d = pts
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const prev = pts[pts.length - 2];
  const head = pts[pts.length - 1];
  const dx = head.x - prev.x;
  const dy = head.y - prev.y;
  const len = Math.max(1e-5, Math.hypot(dx, dy));

  return { d, head, ux: dx / len, uy: dy / len };
}

function buildArrowHeadFromTangent(
  head: Point2D,
  ux: number,
  uy: number,
  cellSize: number
): string {
  const nx = -uy;
  const ny = ux;
  const tip = Math.max(5.5, cellSize * 0.36);
  const halfBase = Math.max(3.6, cellSize * 0.24);
  const back = Math.max(2, cellSize * 0.08);

  const p1x = head.x + ux * tip;
  const p1y = head.y + uy * tip;
  const p2x = head.x - ux * back + nx * halfBase;
  const p2y = head.y - uy * back + ny * halfBase;
  const p3x = head.x - ux * back - nx * halfBase;
  const p3y = head.y - uy * back - ny * halfBase;

  return `${p1x.toFixed(1)},${p1y.toFixed(1)} ${p2x.toFixed(1)},${p2y.toFixed(1)} ${p3x.toFixed(1)},${p3y.toFixed(1)}`;
}

function buildExtendedTrack(
  cells: ArrowEntity['cells'],
  dir: ArrowDir,
  extraPx: number,
  cellSize: number,
  offsetX: number,
  offsetY: number
): { track: Point2D[]; bodyLen: number } {
  const track: Point2D[] = cells.map((pt) => ({
    x: offsetX + (pt.c + 0.5) * cellSize,
    y: offsetY + (pt.r + 0.5) * cellSize,
  }));
  let bodyLen = 0;
  for (let i = 1; i < track.length; i++) {
    bodyLen += Math.hypot(track[i].x - track[i - 1].x, track[i].y - track[i - 1].y);
  }
  const head = track[track.length - 1];
  const d = DIR_DELTA[dir];
  track.push({
    x: head.x + d.c * extraPx,
    y: head.y + d.r * extraPx,
  });
  return { track, bodyLen };
}

function buildPolylinePath(
  cells: ArrowEntity['cells'],
  cellSize: number,
  offsetX: number,
  offsetY: number
): string {
  if (cells.length === 0) return '';
  const pts = cells.map((pt) => ({
    x: offsetX + (pt.c + 0.5) * cellSize,
    y: offsetY + (pt.r + 0.5) * cellSize,
  }));
  if (pts.length === 2) {
    return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} L ${pts[1].x.toFixed(1)} ${pts[1].y.toFixed(1)}`;
  }

  // Smooth rounded quadratic Bézier curves at every 90-degree corner
  const cornerR = Math.min(cellSize * 0.3, cellSize * 0.45);
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const next = pts[i + 1];
    const len1 = Math.max(1e-4, Math.hypot(curr.x - prev.x, curr.y - prev.y));
    const len2 = Math.max(1e-4, Math.hypot(next.x - curr.x, next.y - curr.y));
    const r = Math.min(cornerR, len1 * 0.45, len2 * 0.45);
    const sx = curr.x - ((curr.x - prev.x) / len1) * r;
    const sy = curr.y - ((curr.y - prev.y) / len1) * r;
    const ex = curr.x + ((next.x - curr.x) / len2) * r;
    const ey = curr.y + ((next.y - curr.y) / len2) * r;
    d += ` L ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
  }
  const last = pts[pts.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

function buildArrowHeadPoints(
  head: { r: number; c: number },
  dir: ArrowDir,
  cellSize: number,
  offsetX: number,
  offsetY: number
): string {
  const cx = offsetX + (head.c + 0.5) * cellSize;
  const cy = offsetY + (head.r + 0.5) * cellSize;
  const tip = Math.max(5.5, cellSize * 0.36);
  const halfBase = Math.max(3.6, cellSize * 0.24);
  const back = Math.max(2, cellSize * 0.08);

  switch (dir) {
    case 'R':
      return `${cx + tip},${cy} ${cx - back},${cy - halfBase} ${cx - back},${cy + halfBase}`;
    case 'L':
      return `${cx - tip},${cy} ${cx + back},${cy - halfBase} ${cx + back},${cy + halfBase}`;
    case 'D':
      return `${cx},${cy + tip} ${cx - halfBase},${cy - back} ${cx + halfBase},${cy - back}`;
    case 'U':
      return `${cx},${cy - tip} ${cx - halfBase},${cy + back} ${cx + halfBase},${cy + back}`;
  }
}

/** Distance from point (px, py) to line segment (x1, y1)-(x2, y2). */
function distToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export const ArrowOutGame: React.FC = () => {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const { gameProgress, recordGameResult, coins, addCoins } = useBlinzo();
  const unlockedLevel = Math.min(
    TOTAL_ARROW_OUT_LEVELS,
    Math.max(1, gameProgress.arrowOut?.unlockedLevel ?? 1)
  );

  const [levelNum, setLevelNum] = useState(() => unlockedLevel);
  const levelData = useMemo(() => getArrowOutLevel(levelNum), [levelNum]);

  const [themeKey, setThemeKey] = useState<BoardThemeKey>('classic');
  const [showGrid, setShowGrid] = useState(true);
  const [streak, setStreak] = useState(0);
  const [bestStars, setBestStars] = useState<Record<number, number>>({});
  const theme = BOARD_THEMES[themeKey];

  useEffect(() => {
    AsyncStorage.getItem(STARS_STORAGE_KEY)
      .then((raw) => {
        if (raw) {
          const parsed = JSON.parse(raw) as unknown;
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            setBestStars(parsed as Record<number, number>);
          }
        }
      })
      .catch(() => {});
  }, []);

  const saveLevelStars = useCallback((lvl: number, stars: number) => {
    setBestStars((prev) => {
      if ((prev[lvl] ?? 0) >= stars) return prev;
      const next = { ...prev, [lvl]: stars };
      void AsyncStorage.setItem(STARS_STORAGE_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const [remaining, setRemaining] = useState<ArrowEntity[]>(() => levelData.arrows);
  const [lives, setLives] = useState(MAX_LIVES);
  const [flyingExits, setFlyingExits] = useState<FlyingExit[]>([]);
  const [bump, setBump] = useState<CollisionBump | null>(null);
  const [hintId, setHintId] = useState<string | null>(null);
  const [showPicker, setShowPicker] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    title?: string;
    subtitle?: string;
    score?: number;
    coinsEarned?: number;
    stars?: number;
  }>({ visible: false, mode: 'paused' });

  const shakeX = useSharedValue(0);
  const zoomScale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const panX = useSharedValue(0);
  const panY = useSharedValue(0);
  const savedPanX = useSharedValue(0);
  const savedPanY = useSharedValue(0);
  const [zoomLabel, setZoomLabel] = useState(1);

  const shakeStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: shakeX.value + panX.value },
      { translateY: panY.value },
      { scale: zoomScale.value },
    ],
  }));

  const resetZoom = useCallback(() => {
    zoomScale.value = withSpring(1, { damping: 18, stiffness: 280 });
    savedScale.value = 1;
    panX.value = withSpring(0, { damping: 18, stiffness: 280 });
    panY.value = withSpring(0, { damping: 18, stiffness: 280 });
    savedPanX.value = 0;
    savedPanY.value = 0;
    setZoomLabel(1);
  }, [panX, panY, savedPanX, savedPanY, savedScale, zoomScale]);

  const applyZoomStep = useCallback(
    (delta: number) => {
      const next = Math.max(1, Math.min(3, Math.round((zoomLabel + delta) * 2) / 2));
      zoomScale.value = withSpring(next, { damping: 18, stiffness: 300 });
      savedScale.value = next;
      if (next <= 1.01) {
        panX.value = withSpring(0, { damping: 18, stiffness: 280 });
        panY.value = withSpring(0, { damping: 18, stiffness: 280 });
        savedPanX.value = 0;
        savedPanY.value = 0;
      }
      setZoomLabel(next);
      AudioService.playEffect('tap');
    },
    [panX, panY, savedPanX, savedPanY, savedScale, zoomLabel, zoomScale]
  );

  const rafIdsRef = useRef<number[]>([]);
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remainingRef = useRef(remaining);
  remainingRef.current = remaining;
  const livesRef = useRef(lives);
  livesRef.current = lives;

  const stopAllAnims = useCallback(() => {
    for (const id of rafIdsRef.current) cancelAnimationFrame(id);
    rafIdsRef.current = [];
    if (hintTimerRef.current) {
      clearTimeout(hintTimerRef.current);
      hintTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => stopAllAnims();
  }, [stopAllAnims]);

  const loadLevel = useCallback(
    (num: number) => {
      stopAllAnims();
      const clamped = Math.max(1, Math.min(TOTAL_ARROW_OUT_LEVELS, num));
      const data = getArrowOutLevel(clamped);
      setLevelNum(clamped);
      setRemaining(data.arrows);
      setLives(MAX_LIVES);
      setStreak(0);
      setFlyingExits([]);
      setBump(null);
      setHintId(null);
      setShowConfetti(false);
      setOverlay({ visible: false, mode: 'paused' });
      resetZoom();
    },
    [resetZoom, stopAllAnims]
  );

  // Board geometry
  const canvasSize = Math.min(width - 24, height - 210, 420);
  const cellSize = canvasSize / Math.max(levelData.rows, levelData.cols);
  const boardW = cellSize * levelData.cols;
  const boardH = cellSize * levelData.rows;
  const offsetX = (canvasSize - boardW) / 2;
  const offsetY = (canvasSize - boardH) / 2;
  const strokeW = Math.max(2.0, Math.min(3.6, cellSize * 0.16));

  // Pre-compute static SVG geometry for every arrow and horizontal/vertical guide grid
  const gridGuidePath = useMemo(() => {
    const parts: string[] = [];
    // Horizontal lines through the exact center of every row
    for (let r = 0; r < levelData.rows; r++) {
      const y = (offsetY + (r + 0.5) * cellSize).toFixed(1);
      parts.push(`M ${offsetX.toFixed(1)} ${y} L ${(offsetX + boardW).toFixed(1)} ${y}`);
    }
    // Vertical lines through the exact center of every column
    for (let c = 0; c < levelData.cols; c++) {
      const x = (offsetX + (c + 0.5) * cellSize).toFixed(1);
      parts.push(`M ${x} ${offsetY.toFixed(1)} L ${x} ${(offsetY + boardH).toFixed(1)}`);
    }
    return parts.join(' ');
  }, [boardH, boardW, cellSize, levelData.cols, levelData.rows, offsetX, offsetY]);

  const arrowGeomMap = useMemo(() => {
    const map = new Map<string, { pathD: string; headPts: string }>();
    for (const arrow of levelData.arrows) {
      const head = arrow.cells[arrow.cells.length - 1];
      map.set(arrow.id, {
        pathD: buildPolylinePath(arrow.cells, cellSize, offsetX, offsetY),
        headPts: buildArrowHeadPoints(head, arrow.dir, cellSize, offsetX, offsetY),
      });
    }
    return map;
  }, [cellSize, levelData.arrows, offsetX, offsetY]);

  // Smooth UI-thread Pinch-to-Zoom + Pan gestures
  const composedGesture = useMemo(() => {
    const pinch = Gesture.Pinch()
      .onUpdate((e) => {
        'worklet';
        const next = Math.max(1, Math.min(3, savedScale.value * e.scale));
        zoomScale.value = next;
      })
      .onEnd(() => {
        'worklet';
        savedScale.value = zoomScale.value;
        if (zoomScale.value <= 1.05) {
          zoomScale.value = withSpring(1, { damping: 18, stiffness: 280 });
          savedScale.value = 1;
          panX.value = withSpring(0, { damping: 18, stiffness: 280 });
          panY.value = withSpring(0, { damping: 18, stiffness: 280 });
          savedPanX.value = 0;
          savedPanY.value = 0;
        }
      });

    const pan = Gesture.Pan()
      .minDistance(6)
      .onUpdate((e) => {
        'worklet';
        if (zoomScale.value <= 1.02) return;
        const maxPan = ((zoomScale.value - 1) * canvasSize) / 2;
        panX.value = Math.max(-maxPan, Math.min(maxPan, savedPanX.value + e.translationX));
        panY.value = Math.max(-maxPan, Math.min(maxPan, savedPanY.value + e.translationY));
      })
      .onEnd(() => {
        'worklet';
        savedPanX.value = panX.value;
        savedPanY.value = panY.value;
      });

    return Gesture.Simultaneous(pinch, pan);
  }, [canvasSize, panX, panY, savedPanX, savedPanY, savedScale, zoomScale]);

  const triggerBoardShake = useCallback(() => {
    shakeX.value = withSequence(
      withTiming(-7, { duration: 40 }),
      withTiming(7, { duration: 45 }),
      withTiming(-5, { duration: 45 }),
      withTiming(4, { duration: 45 }),
      withTiming(0, { duration: 45 })
    );
  }, [shakeX]);

  const animateArrowExit = useCallback(
    (arrow: ArrowEntity, onDone?: () => void) => {
      const startTime = Date.now();
      const duration = Math.min(720, 420 + arrow.cells.length * 28);

      setFlyingExits((prev) => [...prev, { arrow, progress: 0 }]);

      const tick = () => {
        const t = Math.min(1, (Date.now() - startTime) / duration);
        // Smooth snake acceleration curving from tail to head until completely off-board
        const eased = Math.pow(t, 1.25);
        setFlyingExits((prev) =>
          prev.map((item) =>
            item.arrow.id === arrow.id ? { ...item, progress: eased } : item
          )
        );
        if (t < 1) {
          const raf = requestAnimationFrame(tick);
          rafIdsRef.current.push(raf);
        } else {
          setFlyingExits((prev) => prev.filter((item) => item.arrow.id !== arrow.id));
          onDone?.();
        }
      };

      const raf = requestAnimationFrame(tick);
      rafIdsRef.current.push(raf);
    },
    []
  );

  const animateCollisionBump = useCallback(
    (
      arrowId: string,
      blockerId: string,
      dir: ArrowDir,
      hitPoint: { r: number; c: number },
      stepsToHit: number
    ) => {
      const startTime = Date.now();
      const duration = 360;

      const tick = () => {
        const t = Math.min(1, (Date.now() - startTime) / duration);
        // Slide forward cleanly into blocker, briefly hold impact, then pull back
        const pulse =
          t < 0.38
            ? t / 0.38
            : t < 0.52
              ? 1
              : 1 - (t - 0.52) / 0.48;
        setBump({ arrowId, blockerId, dir, hitPoint, stepsToHit, progress: pulse });
        if (t < 1) {
          const raf = requestAnimationFrame(tick);
          rafIdsRef.current.push(raf);
        } else {
          setBump(null);
        }
      };

      const raf = requestAnimationFrame(tick);
      rafIdsRef.current.push(raf);
    },
    []
  );

  const handleArrowTap = useCallback(
    (arrow: ArrowEntity) => {
      if (overlay.visible || bump) return;

      const blocker = findBlocker(
        arrow,
        remainingRef.current,
        levelData.rows,
        levelData.cols
      );

      if (blocker) {
        // Blocked! Remove 1 life and bump visibly against the blocker
        AudioService.playEffect('gameover');
        void AudioService.playHaptic('error');
        triggerBoardShake();
        animateCollisionBump(
          arrow.id,
          blocker.blockerId,
          arrow.dir,
          blocker.hitPoint,
          blocker.stepsToHit
        );

        const nextLives = Math.max(0, livesRef.current - 1);
        setLives(nextLives);
        setStreak(0);
        setHintId(null);

        if (nextLives === 0) {
          setTimeout(() => {
            void recordGameResult({
              gameId: 'arrowOut',
              score: (levelNum - 1) * 100 + (levelData.arrows.length - remainingRef.current.length) * 10,
              coinsEarned: 0,
              won: false,
            });
            setOverlay({
              visible: true,
              mode: 'gameover',
              title: 'Out of Lives!',
              subtitle: `You ran out of hearts on Level ${levelNum} (${levelData.shape}). Try again!`,
              score: (levelData.arrows.length - remainingRef.current.length) * 10,
            });
          }, 420);
        }
        return;
      }

      // Clear path! Slide arrow smoothly along its own curve until completely off-board
      AudioService.playEffect('whoosh');
      void AudioService.playHaptic('light');
      setHintId(null);
      setStreak((s) => s + 1);

      const nextRemaining = remainingRef.current.filter((a) => a.id !== arrow.id);
      setRemaining(nextRemaining);

      if (nextRemaining.length === 0) {
        // For the last arrow, let it finish exiting completely outside before showing Win!
        animateArrowExit(arrow, () => {
          const heartsLeft = livesRef.current;
          const isPerfect = heartsLeft === MAX_LIVES;
          const coinsEarned =
            10 + Math.floor(levelNum / 5) * 2 + heartsLeft * 3 + (isPerfect ? 5 : 0);
          const score = levelNum * 100 + heartsLeft * 50;
          saveLevelStars(levelNum, heartsLeft);
          AudioService.playEffect('victory');
          setShowConfetti(true);

          void recordGameResult({
            gameId: 'arrowOut',
            score,
            coinsEarned,
            levelCompleted: levelNum,
            won: true,
          });

          setTimeout(() => {
            setOverlay({
              visible: true,
              mode: 'victory',
              title:
                levelNum >= TOTAL_ARROW_OUT_LEVELS
                  ? 'Master Complete!'
                  : isPerfect
                    ? `PERFECT! Level ${levelNum}`
                    : `Level ${levelNum} Clear!`,
              subtitle:
                levelNum >= TOTAL_ARROW_OUT_LEVELS
                  ? 'Amazing! You cleared all 200 Arrow Out levels!'
                  : `Cleared the ${levelData.shape} maze with ${heartsLeft} ${heartsLeft === 1 ? 'heart' : 'hearts'} left!`,
              score,
              coinsEarned,
              stars: heartsLeft,
            });
          }, 160);
        });
      } else {
        animateArrowExit(arrow);
      }
    },
    [
      animateArrowExit,
      animateCollisionBump,
      bump,
      levelData.arrows.length,
      levelData.cols,
      levelData.rows,
      levelData.shape,
      levelNum,
      overlay.visible,
      recordGameResult,
      triggerBoardShake,
    ]
  );

  const handleBoardPress = useCallback(
    (e: GestureResponderEvent) => {
      if (overlay.visible || bump || remaining.length === 0) return;
      const { locationX, locationY } = e.nativeEvent;
      const maxHitDist = Math.max(14, cellSize * 0.52);

      let closestArrow: ArrowEntity | null = null;
      let closestDist = maxHitDist;

      for (const arrow of remaining) {
        for (let i = 0; i < arrow.cells.length - 1; i++) {
          const p1 = arrow.cells[i];
          const p2 = arrow.cells[i + 1];
          const x1 = offsetX + (p1.c + 0.5) * cellSize;
          const y1 = offsetY + (p1.r + 0.5) * cellSize;
          const x2 = offsetX + (p2.c + 0.5) * cellSize;
          const y2 = offsetY + (p2.r + 0.5) * cellSize;
          const d = distToSegment(locationX, locationY, x1, y1, x2, y2);
          if (d < closestDist) {
            closestDist = d;
            closestArrow = arrow;
          }
        }
      }

      if (closestArrow) {
        handleArrowTap(closestArrow);
      }
    },
    [bump, cellSize, handleArrowTap, offsetX, offsetY, overlay.visible, remaining]
  );

  const handleHint = useCallback(() => {
    if (overlay.visible || remaining.length === 0) return;
    const free = remaining.find(
      (a) => findBlocker(a, remaining, levelData.rows, levelData.cols) === null
    );
    if (!free) return;
    AudioService.playEffect('tap');
    setHintId(free.id);
    if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    hintTimerRef.current = setTimeout(() => setHintId(null), 1900);
  }, [levelData.cols, levelData.rows, overlay.visible, remaining]);

  const clearedCount = levelData.arrows.length - remaining.length;

  return (
    <View style={[styles.root, { backgroundColor: theme.bg }]}>
      <SafeAreaView style={styles.safeArea}>
        {/* Minimalist Top Bar */}
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} hitSlop={8} style={styles.iconBtn}>
            <Ionicons name="chevron-back" size={24} color={theme.text} />
          </Pressable>

          <Pressable
            onPress={() => {
              AudioService.playEffect('tap');
              setShowPicker(true);
            }}
            style={[
              styles.levelPill,
              { backgroundColor: theme.pillBg, borderColor: theme.pillBorder },
            ]}
          >
            <Text style={[styles.levelText, { color: theme.text }]}>
              LVL {levelNum}
            </Text>
            <Text style={[styles.shapeText, { color: theme.subText }]}>• {levelData.shape}</Text>
            <Ionicons name="chevron-down" size={14} color={theme.subText} />
          </Pressable>

          <View style={styles.rightActions}>
            <Pressable
              onPress={() => {
                AudioService.playEffect('tap');
                setShowGrid((g) => !g);
              }}
              hitSlop={6}
              style={styles.iconBtn}
            >
              <Ionicons
                name="grid-outline"
                size={18}
                color={showGrid ? theme.exit : theme.subText}
              />
            </Pressable>
            <Pressable
              onPress={() => {
                AudioService.playEffect('tap');
                const nextIdx = (THEME_ORDER.indexOf(themeKey) + 1) % THEME_ORDER.length;
                setThemeKey(THEME_ORDER[nextIdx]);
              }}
              hitSlop={6}
              style={styles.iconBtn}
            >
              <Ionicons name="color-palette-outline" size={19} color={theme.text} />
            </Pressable>
            <Pressable onPress={handleHint} hitSlop={6} style={styles.iconBtn}>
              <Ionicons name="bulb-outline" size={20} color={theme.exit} />
            </Pressable>
            <Pressable
              onPress={() => {
                AudioService.playEffect('tap');
                loadLevel(levelNum);
              }}
              hitSlop={6}
              style={styles.iconBtn}
            >
              <Ionicons name="refresh" size={20} color={theme.text} />
            </Pressable>
          </View>
        </View>

        {/* Centered 3 Red Hearts + Live Combo Streak */}
        <View style={styles.heartsRow}>
          {Array.from({ length: MAX_LIVES }).map((_, idx) => {
            const active = idx < lives;
            return (
              <Ionicons
                key={idx}
                name={active ? 'heart' : 'heart-outline'}
                size={26}
                color={active ? '#FF4D6D' : theme.subText}
              />
            );
          })}
          {streak >= 3 ? (
            <View style={styles.comboPill}>
              <Text style={styles.comboText}>🔥 {streak}x</Text>
            </View>
          ) : null}
        </View>

        <View style={[styles.divider, { backgroundColor: theme.divider }]} />

        {/* Center Pure-White Arrow Maze Canvas (Pinch to Zoom & Pan) */}
        <View style={styles.canvasWrap}>
          <ConfettiBurst active={showConfetti} />

          <GestureDetector gesture={composedGesture}>
            <Animated.View style={shakeStyle}>
              <Pressable
                onPress={handleBoardPress}
                style={{ width: canvasSize, height: canvasSize }}
              >
                <Svg width={canvasSize} height={canvasSize}>
                {/* Horizontal & Vertical Pointer Guide Lines (toggleable) */}
                {showGrid ? (
                  <Path
                    d={gridGuidePath}
                    stroke={theme.grid}
                    strokeWidth={0.85}
                    strokeOpacity={0.9}
                    fill="none"
                  />
                ) : null}

                {/* Dashed Pointer Ray for Hinted or Colliding Arrow */}
                {hintId ? (() => {
                  const ha = remaining.find((a) => a.id === hintId);
                  if (!ha) return null;
                  const hd = ha.cells[ha.cells.length - 1];
                  const d = DIR_DELTA[ha.dir];
                  const sx = offsetX + (hd.c + 0.5) * cellSize;
                  const sy = offsetY + (hd.r + 0.5) * cellSize;
                  const ex = sx + d.c * canvasSize;
                  const ey = sy + d.r * canvasSize;
                  return (
                    <Line
                      x1={sx}
                      y1={sy}
                      x2={ex}
                      y2={ey}
                      stroke="#0EA5E9"
                      strokeWidth={1.6}
                      strokeDasharray="4 4"
                      opacity={0.75}
                    />
                  );
                })() : null}

                {bump ? (() => {
                  const ba = remaining.find((a) => a.id === bump.arrowId);
                  if (!ba) return null;
                  const hd = ba.cells[ba.cells.length - 1];
                  const sx = offsetX + (hd.c + 0.5) * cellSize;
                  const sy = offsetY + (hd.r + 0.5) * cellSize;
                  const ex = offsetX + (bump.hitPoint.c + 0.5) * cellSize;
                  const ey = offsetY + (bump.hitPoint.r + 0.5) * cellSize;
                  return (
                    <Line
                      x1={sx}
                      y1={sy}
                      x2={ex}
                      y2={ey}
                      stroke="#EF4444"
                      strokeWidth={1.8}
                      strokeDasharray="4 3"
                      opacity={0.85}
                    />
                  );
                })() : null}

                {/* Remaining Arrows */}
                {remaining.map((arrow, arrowIdx) => {
                  const isBumped = bump?.arrowId === arrow.id;
                  const isBlocker = bump?.blockerId === arrow.id;
                  const isHint = hintId === arrow.id;

                  const baseArrowColor =
                    themeKey === 'pastel'
                      ? PASTEL_ARROW_COLORS[arrowIdx % PASTEL_ARROW_COLORS.length]
                      : theme.arrow;

                  const color = isBumped
                    ? '#EF4444'
                    : isBlocker
                      ? '#FB7185'
                      : isHint
                        ? theme.exit
                        : baseArrowColor;

                  if (isBumped && bump) {
                    // Slide snake forward along its curve to visibly collide with the blocker
                    const extraPx = Math.max(4, (bump.stepsToHit - 0.55) * cellSize);
                    const { track, bodyLen } = buildExtendedTrack(
                      arrow.cells,
                      arrow.dir,
                      extraPx,
                      cellSize,
                      offsetX,
                      offsetY
                    );
                    const shift = extraPx * bump.progress;
                    const sliced = samplePolylineSlice(track, shift, shift + bodyLen);
                    if (!sliced) return null;
                    const headPts = buildArrowHeadFromTangent(
                      sliced.head,
                      sliced.ux,
                      sliced.uy,
                      cellSize
                    );
                    return (
                      <G key={arrow.id}>
                        <Path
                          d={sliced.d}
                          stroke={color}
                          strokeWidth={strokeW + 1}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          fill="none"
                        />
                        <Polygon points={headPts} fill={color} />
                      </G>
                    );
                  }

                  const geom = arrowGeomMap.get(arrow.id);
                  if (!geom) return null;

                  return (
                    <G key={arrow.id}>
                      <Path
                        d={geom.pathD}
                        stroke={color}
                        strokeWidth={isHint || isBlocker ? strokeW + 1.1 : strokeW}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        fill="none"
                      />
                      <Polygon points={geom.headPts} fill={color} />
                    </G>
                  );
                })}

                {/* Collision Impact Spark when two arrows crash */}
                {bump && bump.progress > 0.35 ? (() => {
                  const hx = offsetX + (bump.hitPoint.c + 0.5) * cellSize;
                  const hy = offsetY + (bump.hitPoint.r + 0.5) * cellSize;
                  const burst = (bump.progress - 0.35) / 0.65;
                  const r = cellSize * (0.28 + burst * 0.42);
                  const s = cellSize * (0.24 + burst * 0.48);
                  return (
                    <G opacity={Math.max(0, 1 - burst * 0.4)}>
                      <Circle
                        cx={hx}
                        cy={hy}
                        r={r}
                        fill="rgba(239, 68, 68, 0.22)"
                        stroke="#EF4444"
                        strokeWidth={2}
                      />
                      <Line x1={hx - s} y1={hy - s} x2={hx + s} y2={hy + s} stroke="#EF4444" strokeWidth={2.2} strokeLinecap="round" />
                      <Line x1={hx + s} y1={hy - s} x2={hx - s} y2={hy + s} stroke="#EF4444" strokeWidth={2.2} strokeLinecap="round" />
                    </G>
                  );
                })() : null}

                {/* Exiting Arrows Slithering & Curving Smoothly Off-Board */}
                {flyingExits.map(({ arrow, progress }) => {
                  const exitDist = canvasSize * 1.18 + cellSize * 2;
                  const { track, bodyLen } = buildExtendedTrack(
                    arrow.cells,
                    arrow.dir,
                    exitDist,
                    cellSize,
                    offsetX,
                    offsetY
                  );
                  const totalLen = bodyLen + exitDist;
                  const startS = progress * totalLen;
                  const endS = Math.min(totalLen, startS + bodyLen);
                  const sliced = samplePolylineSlice(track, startS, endS);
                  if (!sliced) return null;

                  const headPts = buildArrowHeadFromTangent(
                    sliced.head,
                    sliced.ux,
                    sliced.uy,
                    cellSize
                  );

                  return (
                    <G key={`fly_${arrow.id}`}>
                      <Path
                        d={sliced.d}
                        stroke={theme.exit}
                        strokeWidth={strokeW + 0.6}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        fill="none"
                      />
                      <Polygon points={headPts} fill={theme.exit} />
                    </G>
                  );
                })}
              </Svg>
            </Pressable>
          </Animated.View>
          </GestureDetector>
        </View>

        {/* Minimalist Footer Progress + Zoom Controls */}
        <View style={styles.footer}>
          <View style={styles.zoomBar}>
            <Pressable
              onPress={() => applyZoomStep(-0.5)}
              disabled={zoomLabel <= 1}
              hitSlop={6}
              style={[styles.zoomBtn, zoomLabel <= 1 && styles.zoomBtnDisabled]}
            >
              <Ionicons name="remove" size={16} color="#1E293B" />
            </Pressable>
            <Pressable onPress={resetZoom} hitSlop={6} style={styles.zoomResetPill}>
              <Text style={styles.zoomLabelText}>{zoomLabel.toFixed(1)}x</Text>
            </Pressable>
            <Pressable
              onPress={() => applyZoomStep(0.5)}
              disabled={zoomLabel >= 3}
              hitSlop={6}
              style={[styles.zoomBtn, zoomLabel >= 3 && styles.zoomBtnDisabled]}
            >
              <Ionicons name="add" size={16} color="#1E293B" />
            </Pressable>
          </View>
          <Text style={[styles.progressText, { color: theme.text }]}>
            {clearedCount} / {levelData.arrows.length} arrows cleared
          </Text>
          <Text style={[styles.hintCaption, { color: theme.subText }]}>
            {theme.label} theme • Pinch or +/− to zoom
          </Text>
        </View>

        {/* 1–200 Level Selector Modal */}
        <Modal visible={showPicker} transparent animationType="fade" onRequestClose={() => setShowPicker(false)}>
          <Pressable style={styles.modalBackdrop} onPress={() => setShowPicker(false)}>
            <Pressable style={[styles.pickerCard, Shadows.floating]} onPress={(e) => e.stopPropagation()}>
              <View style={styles.pickerHeader}>
                <View>
                  <Text style={styles.pickerTitle}>Select Level (1–200)</Text>
                  <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '600', marginTop: 1 }}>
                    Unlocked: {Math.min(TOTAL_ARROW_OUT_LEVELS, unlockedLevel)} / {TOTAL_ARROW_OUT_LEVELS}
                  </Text>
                </View>
                <Pressable onPress={() => setShowPicker(false)} hitSlop={8}>
                  <Ionicons name="close" size={22} color="#334155" />
                </Pressable>
              </View>
              <ScrollView contentContainerStyle={styles.pickerGrid} showsVerticalScrollIndicator={false}>
                {Array.from({ length: TOTAL_ARROW_OUT_LEVELS }, (_, i) => i + 1).map((num) => {
                  const locked = num > unlockedLevel;
                  const active = num === levelNum;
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
                        active && styles.levelTileActive,
                        locked && styles.levelTileLocked,
                      ]}
                    >
                      {locked ? (
                        <View style={styles.levelTileInner}>
                          <Ionicons name="lock-closed" size={11} color="#94A3B8" />
                          <Text style={{ fontSize: 9, color: '#94A3B8', fontWeight: '700' }}>
                            {num}
                          </Text>
                        </View>
                      ) : (
                        <View style={styles.levelTileInner}>
                          <Text style={[styles.levelTileNum, active && styles.levelTileNumActive]}>
                            {num}
                          </Text>
                          {bestStars[num] ? (
                            <Text style={styles.levelTileStars}>
                              {'★'.repeat(bestStars[num])}
                            </Text>
                          ) : null}
                        </View>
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
          title={overlay.title ?? 'Arrow Out'}
          subtitle={overlay.subtitle ?? ''}
          score={overlay.score}
          coinsEarned={overlay.coinsEarned}
          stars={overlay.stars}
          primaryLabel={
            overlay.mode === 'victory'
              ? levelNum < TOTAL_ARROW_OUT_LEVELS
                ? 'Next Level'
                : 'Play Again'
              : 'Retry Level'
          }
          onPrimary={() => {
            if (overlay.mode === 'victory' && levelNum < TOTAL_ARROW_OUT_LEVELS) {
              loadLevel(levelNum + 1);
            } else {
              loadLevel(levelNum);
            }
          }}
          secondaryLabel={
            overlay.mode === 'gameover' && coins >= REVIVE_COST
              ? `+1 Heart (${REVIVE_COST} Coins)`
              : 'Levels'
          }
          onSecondary={() => {
            if (overlay.mode === 'gameover' && coins >= REVIVE_COST) {
              void addCoins(-REVIVE_COST);
              setLives(1);
              setOverlay((o) => ({ ...o, visible: false }));
              AudioService.playEffect('success');
            } else {
              setOverlay((o) => ({ ...o, visible: false }));
              setShowPicker(true);
            }
          }}
          tertiaryLabel="Back to Hub"
          onTertiary={() => router.back()}
        />
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  safeArea: {
    flex: 1,
  },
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
  levelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  levelText: {
    ...Typography.badge,
    color: '#0F172A',
    fontSize: 12,
  },
  shapeText: {
    ...Typography.caption,
    color: '#64748B',
    fontSize: 12,
    fontWeight: '700',
  },
  rightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  heartsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 6,
    marginBottom: 12,
  },
  comboPill: {
    marginLeft: 4,
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FB923C',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radii.pill,
  },
  comboText: {
    ...Typography.badge,
    color: '#EA580C',
    fontSize: 11,
  },
  levelTileInner: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelTileStars: {
    fontSize: 8.5,
    color: '#F59E0B',
    marginTop: -2,
    letterSpacing: -0.5,
  },
  divider: {
    height: 1.5,
    backgroundColor: '#F1F5F9',
    marginHorizontal: Spacing.lg,
  },
  canvasWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  footer: {
    alignItems: 'center',
    paddingBottom: Spacing.md,
    paddingTop: Spacing.xs,
    gap: 4,
  },
  zoomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  zoomBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomBtnDisabled: {
    opacity: 0.4,
  },
  zoomResetPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  zoomLabelText: {
    ...Typography.badge,
    color: '#334155',
    fontSize: 11,
  },
  progressText: {
    ...Typography.caption,
    color: '#334155',
    fontWeight: '800',
  },
  hintCaption: {
    ...Typography.caption,
    color: '#94A3B8',
    fontSize: 11,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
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
  pickerTitle: {
    ...Typography.cardTitle,
    color: Colors.textPrimary,
  },
  pickerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
    paddingBottom: Spacing.md,
  },
  levelTile: {
    width: 52,
    height: 46,
    borderRadius: Radii.md,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelTileActive: {
    backgroundColor: '#0EA5E9',
    borderColor: '#0284C7',
  },
  levelTileLocked: {
    backgroundColor: '#F8FAFC',
    opacity: 0.65,
  },
  levelTileNum: {
    ...Typography.badge,
    color: '#1E293B',
    fontSize: 14,
  },
  levelTileNumActive: {
    color: '#FFFFFF',
  },
});
