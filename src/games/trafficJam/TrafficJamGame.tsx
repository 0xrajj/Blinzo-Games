import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  GestureResponderEvent,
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

const GRID = 6;
const EXIT_ROW = 2;

interface CarEntity {
  id: string;
  row: number;
  col: number;
  len: number; // 2 or 3
  orient: 'h' | 'v';
  color: string;
  isHero?: boolean;
}

const LEVELS: CarEntity[][] = [
  // Level 1: Warm-up (verified solvable in 3 moves!)
  [
    { id: 'hero', row: 2, col: 0, len: 2, orient: 'h', color: '#EF4444', isHero: true },
    { id: 'c1', row: 1, col: 2, len: 2, orient: 'v', color: '#3B82F6' },
    { id: 'c2', row: 3, col: 2, len: 2, orient: 'h', color: '#10B981' },
    { id: 'c3', row: 2, col: 4, len: 2, orient: 'v', color: '#F59E0B' },
    { id: 'c4', row: 0, col: 4, len: 2, orient: 'v', color: '#8B5CF6' },
  ],
  // Level 2: Clear top blocker first
  [
    { id: 'hero', row: 2, col: 0, len: 2, orient: 'h', color: '#EF4444', isHero: true },
    { id: 'c1', row: 1, col: 2, len: 2, orient: 'v', color: '#3B82F6' },
    { id: 'c2', row: 0, col: 2, len: 2, orient: 'h', color: '#F59E0B' },
    { id: 'c3', row: 2, col: 3, len: 2, orient: 'v', color: '#10B981' },
    { id: 'c4', row: 3, col: 0, len: 3, orient: 'h', color: '#8B5CF6' },
    { id: 'c5', row: 4, col: 1, len: 2, orient: 'v', color: '#EC4899' },
    { id: 'c6', row: 1, col: 5, len: 2, orient: 'v', color: '#06B6D4' },
  ],
  // Level 3: Triple vertical shuffle
  [
    { id: 'hero', row: 2, col: 1, len: 2, orient: 'h', color: '#EF4444', isHero: true },
    { id: 'c1', row: 0, col: 0, len: 2, orient: 'v', color: '#F59E0B' },
    { id: 'c2', row: 2, col: 3, len: 3, orient: 'v', color: '#3B82F6' },
    { id: 'c3', row: 1, col: 4, len: 2, orient: 'v', color: '#10B981' },
    { id: 'c4', row: 0, col: 3, len: 2, orient: 'h', color: '#8B5CF6' },
    { id: 'c5', row: 3, col: 0, len: 2, orient: 'h', color: '#EC4899' },
    { id: 'c6', row: 5, col: 0, len: 3, orient: 'h', color: '#06B6D4' },
    { id: 'c7', row: 2, col: 5, len: 2, orient: 'v', color: '#84CC16' },
  ],
  // Level 4: Shift blockers left and right
  [
    { id: 'hero', row: 2, col: 0, len: 2, orient: 'h', color: '#EF4444', isHero: true },
    { id: 'c1', row: 1, col: 2, len: 2, orient: 'v', color: '#3B82F6' },
    { id: 'c2', row: 0, col: 1, len: 2, orient: 'h', color: '#F59E0B' },
    { id: 'c3', row: 2, col: 3, len: 2, orient: 'v', color: '#10B981' },
    { id: 'c4', row: 4, col: 2, len: 3, orient: 'h', color: '#8B5CF6' },
    { id: 'c5', row: 2, col: 5, len: 2, orient: 'v', color: '#EC4899' },
    { id: 'c6', row: 0, col: 4, len: 2, orient: 'v', color: '#06B6D4' },
  ],
  // Level 5: Rush Hour finale
  [
    { id: 'hero', row: 2, col: 0, len: 2, orient: 'h', color: '#EF4444', isHero: true },
    { id: 'c1', row: 2, col: 2, len: 2, orient: 'v', color: '#3B82F6' },
    { id: 'c2', row: 0, col: 2, len: 2, orient: 'h', color: '#10B981' },
    { id: 'c3', row: 4, col: 2, len: 2, orient: 'h', color: '#F59E0B' },
    { id: 'c4', row: 1, col: 4, len: 2, orient: 'v', color: '#8B5CF6' },
    { id: 'c5', row: 2, col: 5, len: 3, orient: 'v', color: '#EC4899' },
    { id: 'c6', row: 5, col: 0, len: 3, orient: 'h', color: '#06B6D4' },
  ],
];

function buildGrid(cars: CarEntity[], ignoreId: string): boolean[][] {
  const g = Array.from({ length: GRID }, () => Array(GRID).fill(false));
  for (const c of cars) {
    if (c.id === ignoreId) continue;
    for (let k = 0; k < c.len; k++) {
      const r = c.orient === 'h' ? c.row : c.row + k;
      const col = c.orient === 'h' ? c.col + k : c.col;
      if (r >= 0 && r < GRID && col >= 0 && col < GRID) g[r][col] = true;
    }
  }
  return g;
}

export const TrafficJamGame: React.FC = () => {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const { recordGameResult } = useBlinzo();

  const [levelIdx, setLevelIdx] = useState(0);
  const [cars, setCars] = useState<CarEntity[]>(() => LEVELS[0].map((c) => ({ ...c })));
  const [moves, setMoves] = useState(0);
  const [dragging, setDragging] = useState<{ id: string; px: number } | null>(null);
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    title?: string;
    subtitle?: string;
    score?: number;
    coinsEarned?: number;
  }>({ visible: false, mode: 'paused' });

  const boardSize = Math.min(width - 42, height - 250, 360);
  const cellSize = boardSize / GRID;

  const dragStartRef = useRef<{ x: number; y: number; car: CarEntity } | null>(null);

  const loadLevel = useCallback((idx: number) => {
    const nextIdx = ((idx % LEVELS.length) + LEVELS.length) % LEVELS.length;
    setLevelIdx(nextIdx);
    setCars(LEVELS[nextIdx].map((c) => ({ ...c })));
    setMoves(0);
    setShowConfetti(false);
    setOverlay({ visible: false, mode: 'paused' });
  }, []);

  const moveCarByStep = useCallback(
    (carId: string, delta: number) => {
      if (delta === 0 || overlay.visible) return;
      const target = cars.find((c) => c.id === carId);
      if (!target) return;

      const grid = buildGrid(cars, carId);
      const step = delta > 0 ? 1 : -1;
      let currR = target.row;
      let currC = target.col;

      for (let i = 0; i < Math.abs(delta); i++) {
        const nextR = target.orient === 'v' ? currR + step : currR;
        const nextC = target.orient === 'h' ? currC + step : currC;

        // Check bounds
        if (nextR < 0 || nextC < 0) break;
        if (target.orient === 'v' && nextR + target.len > GRID) break;
        if (target.orient === 'h' && nextC + target.len > GRID) break;

        // Check collision
        let blocked = false;
        for (let k = 0; k < target.len; k++) {
          const rr = target.orient === 'h' ? nextR : nextR + k;
          const cc = target.orient === 'h' ? nextC + k : nextC;
          if (grid[rr][cc]) {
            blocked = true;
            break;
          }
        }
        if (blocked) break;
        currR = nextR;
        currC = nextC;
      }

      if (currR === target.row && currC === target.col) return;

      const nextCars = cars.map((c) =>
        c.id === carId ? { ...c, row: currR, col: currC } : c
      );
      setCars(nextCars);
      setMoves((m) => m + 1);
      AudioService.playEffect('whoosh');

      const hero = nextCars.find((c) => c.isHero);
      if (hero && hero.col + hero.len === GRID) {
        const coinsEarned = 18 + levelIdx * 5;
        const score = 200 + Math.max(0, 30 - moves) * 10;
        AudioService.playEffect('victory');
        setShowConfetti(true);
        void recordGameResult({
          gameId: 'trafficJam',
          score,
          coinsEarned,
          levelCompleted: levelIdx + 1,
          won: true,
        });
        setTimeout(() => {
          setOverlay({
            visible: true,
            mode: 'victory',
            title: 'Traffic Cleared!',
            subtitle: `The red car escaped in ${moves + 1} moves!`,
            score,
            coinsEarned,
          });
        }, 360);
      }
    },
    [cars, levelIdx, moves, overlay.visible, recordGameResult]
  );

  const handleCarMove = (car: CarEntity, e: GestureResponderEvent) => {
    const start = dragStartRef.current;
    if (!start || start.car.id !== car.id) return;
    const raw =
      car.orient === 'h'
        ? e.nativeEvent.pageX - start.x
        : e.nativeEvent.pageY - start.y;

    // Clamp live visual drag inside allowed free space
    const grid = buildGrid(cars, car.id);
    let maxFwd = 0;
    let maxBack = 0;
    for (let step = 1; step < GRID; step++) {
      const ok =
        car.orient === 'h'
          ? car.col + car.len - 1 + step < GRID && !grid[car.row][car.col + car.len - 1 + step]
          : car.row + car.len - 1 + step < GRID && !grid[car.row + car.len - 1 + step][car.col];
      if (!ok) break;
      maxFwd = step * cellSize;
    }
    for (let step = 1; step < GRID; step++) {
      const ok =
        car.orient === 'h'
          ? car.col - step >= 0 && !grid[car.row][car.col - step]
          : car.row - step >= 0 && !grid[car.row - step][car.col];
      if (!ok) break;
      maxBack = step * cellSize;
    }
    const clamped = Math.max(-maxBack, Math.min(maxFwd, raw));
    setDragging({ id: car.id, px: clamped });
  };

  const handleCarRelease = (car: CarEntity, e: GestureResponderEvent) => {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    setDragging(null);
    if (!start || start.car.id !== car.id) return;
    const dx = e.nativeEvent.pageX - start.x;
    const dy = e.nativeEvent.pageY - start.y;
    const raw = car.orient === 'h' ? dx : dy;
    const steps = Math.round(raw / (cellSize * 0.55));
    if (steps !== 0) {
      moveCarByStep(car.id, steps);
    } else {
      // Tap fallback: nudge forward 1 cell or backward 1 cell
      const grid = buildGrid(cars, car.id);
      const canFwd =
        car.orient === 'h'
          ? car.col + car.len < GRID && !grid[car.row][car.col + car.len]
          : car.row + car.len < GRID && !grid[car.row + car.len][car.col];
      moveCarByStep(car.id, canFwd ? 1 : -1);
    }
  };

  const exitY = EXIT_ROW * cellSize + 6;
  const carsLabel = useMemo(() => `Puzzle ${levelIdx + 1} / ${LEVELS.length}`, [levelIdx]);

  return (
    <View style={styles.root}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} hitSlop={8} style={styles.iconBtn}>
            <Ionicons name="chevron-back" size={24} color="#F8FAFC" />
          </Pressable>
          <View style={styles.levelPill}>
            <Text style={styles.levelText}>{carsLabel}</Text>
          </View>
          <Pressable onPress={() => loadLevel(levelIdx)} style={styles.iconBtn}>
            <Ionicons name="refresh" size={20} color="#F8FAFC" />
          </Pressable>
        </View>

        <View style={styles.boardWrap}>
          <ConfettiBurst active={showConfetti} />
          <View style={[styles.lotFrame, { width: boardSize + 16, height: boardSize + 16 }, Shadows.floating]}>
            {/* Exit Gate Indicator */}
            <View style={[styles.exitGate, { top: exitY + 8, height: cellSize - 12 }]}>
              <Ionicons name="arrow-forward" size={18} color="#FACC15" />
            </View>

            <View style={[styles.asphalt, { width: boardSize, height: boardSize }]}>
              {/* Subtle Parking Lane Grid */}
              {Array.from({ length: GRID }).map((_, r) =>
                Array.from({ length: GRID }).map((__, c) => (
                  <View
                    key={`lane_${r}_${c}`}
                    pointerEvents="none"
                    style={{
                      position: 'absolute',
                      left: c * cellSize,
                      top: r * cellSize,
                      width: cellSize,
                      height: cellSize,
                      borderWidth: 0.5,
                      borderColor: 'rgba(148,163,184,0.14)',
                    }}
                  />
                ))
              )}

              {/* Cars */}
              {cars.map((car) => {
                const w = (car.orient === 'h' ? car.len : 1) * cellSize - 6;
                const h = (car.orient === 'v' ? car.len : 1) * cellSize - 6;
                const dragOffset = dragging?.id === car.id ? dragging.px : 0;
                return (
                  <View
                    key={car.id}
                    onStartShouldSetResponder={() => true}
                    onMoveShouldSetResponder={() => true}
                    onResponderTerminationRequest={() => false}
                    onResponderGrant={(e) => {
                      dragStartRef.current = {
                        x: e.nativeEvent.pageX,
                        y: e.nativeEvent.pageY,
                        car,
                      };
                      setDragging({ id: car.id, px: 0 });
                    }}
                    onResponderMove={(e) => handleCarMove(car, e)}
                    onResponderRelease={(e) => handleCarRelease(car, e)}
                    onResponderTerminate={() => {
                      dragStartRef.current = null;
                      setDragging(null);
                    }}
                    style={[
                      styles.carBody,
                      {
                        left: car.col * cellSize + 3 + (car.orient === 'h' ? dragOffset : 0),
                        top: car.row * cellSize + 3 + (car.orient === 'v' ? dragOffset : 0),
                        width: w,
                        height: h,
                        backgroundColor: car.color,
                      },
                    ]}
                  >
                    <View style={styles.windshield} />
                    {car.isHero ? (
                      <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
                    ) : null}
                  </View>
                );
              })}
            </View>
          </View>
        </View>

        <View style={styles.footer}>
          <Text style={styles.movesText}>Moves: {moves}</Text>
          <Text style={styles.hintText}>Slide or tap cars to clear a path for the red car!</Text>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={overlay.title ?? 'Traffic Jam'}
          subtitle={overlay.subtitle ?? ''}
          score={overlay.score}
          coinsEarned={overlay.coinsEarned}
          stars={3}
          primaryLabel={levelIdx + 1 < LEVELS.length ? 'Next Puzzle' : 'Play Again'}
          onPrimary={() => loadLevel(levelIdx + 1)}
          tertiaryLabel="Back to Hub"
          onTertiary={() => router.back()}
        />
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#1E293B' },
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
    backgroundColor: '#334155',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  levelText: { ...Typography.badge, color: '#F8FAFC', fontSize: 12 },
  boardWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  lotFrame: {
    backgroundColor: '#475569',
    borderRadius: Radii.lg,
    padding: 8,
    position: 'relative',
  },
  asphalt: {
    backgroundColor: '#0F172A',
    borderRadius: Radii.md,
    position: 'relative',
  },
  exitGate: {
    position: 'absolute',
    right: -18,
    width: 22,
    backgroundColor: '#16A34A',
    borderTopRightRadius: 8,
    borderBottomRightRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  carBody: {
    position: 'absolute',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  windshield: {
    position: 'absolute',
    top: 6,
    left: 8,
    right: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
  footer: { alignItems: 'center', paddingBottom: Spacing.md, gap: 3 },
  movesText: { ...Typography.badge, color: '#F8FAFC', fontSize: 13 },
  hintText: { ...Typography.caption, color: '#94A3B8', fontSize: 11 },
});
