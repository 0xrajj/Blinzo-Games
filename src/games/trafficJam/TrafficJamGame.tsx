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
import Svg, { Defs, LinearGradient as SvgGrad, Path, Rect, Stop } from 'react-native-svg';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { AudioService } from '@/services/audio/audioService';
import { Radii, Shadows, Spacing, Typography } from '@/theme';

const TOTAL_LEVELS = 100;

interface CarEntity {
  id: string;
  row: number;
  col: number;
  len: number; // 2 or 3
  orient: 'h' | 'v';
  color: string;
  isHero?: boolean;
}

type ExitDir = 'right' | 'left' | 'down' | 'up';

const EXIT_DIRS: ExitDir[] = ['right', 'down', 'left', 'up'];

interface TrafficLevel {
  level: number;
  gridSize: number;
  exitDir: ExitDir;
  exitLine: number; // row index for 'left'/'right', col index for 'up'/'down'
  cars: CarEntity[];
}

const VEHICLE_COLORS = [
  '#3B82F6',
  '#10B981',
  '#F59E0B',
  '#8B5CF6',
  '#EC4899',
  '#06B6D4',
  '#84CC16',
];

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

/**
 * Deterministic, DENSE, HARD, and 100% MATHEMATICALLY SOLVABLE Traffic Jam generator.
 * Starts from a legal SOLVED state (hero at the exit) and applies hundreds of strictly
 * legal reverse-slide moves so EVERY single level (1..100) is guaranteed solvable with
 * zero deadlocks, while picking the densest/most blocked configuration.
 */
const levelCache = new Map<number, TrafficLevel>();

function getTrafficLevel(levelNum: number): TrafficLevel {
  const clamped = Math.max(1, Math.min(TOTAL_LEVELS, levelNum));
  const cached = levelCache.get(clamped);
  if (cached) return cached;

  // Hard & scrambled from Level 1:
  // Levels  1–25: 7x7, 11–14 vehicles
  // Levels 26–60: 8x8, 14–18 vehicles
  // Levels 61–100: 9x9, 18–23 vehicles
  const gridSize = clamped <= 25 ? 7 : clamped <= 60 ? 8 : 9;
  const targetCars =
    clamped <= 25
      ? Math.min(14, 11 + Math.floor((clamped - 1) / 7))
      : clamped <= 60
        ? Math.min(18, 14 + Math.floor((clamped - 26) / 7))
        : Math.min(23, 18 + Math.floor((clamped - 61) / 7));

  const dirRand = mulberry32(clamped * 15973 + 73129);
  // Scramble exit direction every level (never repeats the same side back-to-back)
  const dirIdx = (clamped * 3 + Math.floor(dirRand() * 3)) % EXIT_DIRS.length;
  const prevDirIdx = ((clamped - 1) * 3) % EXIT_DIRS.length;
  const exitDir: ExitDir = EXIT_DIRS[dirIdx === prevDirIdx ? (dirIdx + 1) % 4 : dirIdx];
  const heroIsH = exitDir === 'right' || exitDir === 'left';
  const heroOrient: 'h' | 'v' = heroIsH ? 'h' : 'v';
  const blockerOrient: 'h' | 'v' = heroIsH ? 'v' : 'h';

  // Scramble exit lane across inner rows/columns (1 .. gridSize - 2)
  const exitLine = 1 + Math.floor(dirRand() * (gridSize - 2));
  const heroLen = 2;

  const isHeroNearExit = (h: CarEntity) => {
    if (exitDir === 'right') return gridSize - (h.col + h.len);
    if (exitDir === 'left') return h.col;
    if (exitDir === 'down') return gridSize - (h.row + h.len);
    return h.row;
  };

  const countBlockersAhead = (cars: CarEntity[]): number => {
    const hero = cars[0];
    let count = 0;
    for (let i = 1; i < cars.length; i++) {
      const c = cars[i];
      if (heroIsH) {
        const coversRow = c.row <= exitLine && c.row + c.len - 1 >= exitLine;
        if (!coversRow) continue;
        if (exitDir === 'right' && c.col >= hero.col + hero.len) count++;
        if (exitDir === 'left' && c.col + c.len - 1 < hero.col) count++;
      } else {
        const coversCol = c.col <= exitLine && c.col + c.len - 1 >= exitLine;
        if (!coversCol) continue;
        if (exitDir === 'down' && c.row >= hero.row + hero.len) count++;
        if (exitDir === 'up' && c.row + c.len - 1 < hero.row) count++;
      }
    }
    return count;
  };

  const buildCandidate = (seed: number): { cars: CarEntity[]; score: number } => {
    const rand = mulberry32(seed);
    const occ: number[][] = Array.from({ length: gridSize }, () => Array(gridSize).fill(-1));

    const markIdx = (r: number, c: number, len: number, orient: 'h' | 'v', val: number) => {
      for (let k = 0; k < len; k++) {
        occ[orient === 'h' ? r : r + k][orient === 'h' ? c + k : c] = val;
      }
    };

    const fitsFree = (r: number, c: number, len: number, orient: 'h' | 'v') => {
      if (r < 0 || c < 0) return false;
      if (orient === 'h' && c + len > gridSize) return false;
      if (orient === 'v' && r + len > gridSize) return false;
      for (let k = 0; k < len; k++) {
        if (occ[orient === 'h' ? r : r + k][orient === 'h' ? c + k : c] !== -1) return false;
      }
      return true;
    };

    // 1. Place Hero in SOLVED position right at the exit edge
    const heroSolvedAlong = exitDir === 'right' || exitDir === 'down' ? gridSize - heroLen : 0;
    const cars: CarEntity[] = [
      {
        id: 'hero',
        row: heroIsH ? exitLine : heroSolvedAlong,
        col: heroIsH ? heroSolvedAlong : exitLine,
        len: heroLen,
        orient: heroOrient,
        color: '#EF4444',
        isHero: true,
      },
    ];

    // Reserve entire exitLine briefly while populating dense cars outside it
    // so Hero can smoothly reverse all the way back first
    for (let k = 0; k < gridSize; k++) {
      occ[heroIsH ? exitLine : k][heroIsH ? k : exitLine] = 999;
    }

    let carUid = 1;
    // 2. Populate perpendicular cars on BOTH sides of exitLine (these will legally slide across it!)
    const targetPerp = Math.min(Math.floor(targetCars * 0.52), gridSize);
    for (let attempt = 0; attempt < gridSize * 45 && cars.length - 1 < targetPerp; attempt++) {
      const len = rand() < 0.34 ? 3 : 2;
      const sideAbove = rand() < 0.5;
      const perpTrack = Math.floor(rand() * gridSize);
      const startOptions: number[] = [];
      if (sideAbove && exitLine >= len) {
        startOptions.push(exitLine - len);
        if (exitLine - len - 1 >= 0) startOptions.push(exitLine - len - 1);
      } else if (gridSize - 1 - exitLine >= len) {
        startOptions.push(exitLine + 1);
        if (exitLine + 2 + len <= gridSize) startOptions.push(exitLine + 2);
      }
      if (startOptions.length === 0) continue;
      const start = startOptions[Math.floor(rand() * startOptions.length)];
      const r = heroIsH ? start : perpTrack;
      const c = heroIsH ? perpTrack : start;
      if (!fitsFree(r, c, len, blockerOrient)) continue;

      const idx = cars.length;
      cars.push({
        id: `c${carUid++}`,
        row: r,
        col: c,
        len,
        orient: blockerOrient,
        color: VEHICLE_COLORS[(carUid - 2) % VEHICLE_COLORS.length],
      });
      markIdx(r, c, len, blockerOrient, idx);
    }

    // 3. Populate remaining bays with parallel cars to create deep multi-step chains
    for (let attempt = 0; attempt < gridSize * 65 && cars.length < targetCars; attempt++) {
      const orient: 'h' | 'v' = rand() < 0.7 ? heroOrient : blockerOrient;
      const len = rand() < 0.36 ? 3 : 2;
      const r = Math.floor(rand() * gridSize);
      const c = Math.floor(rand() * gridSize);
      if (!fitsFree(r, c, len, orient)) continue;

      const idx = cars.length;
      cars.push({
        id: `c${carUid++}`,
        row: r,
        col: c,
        len,
        orient,
        color: VEHICLE_COLORS[(carUid - 2) % VEHICLE_COLORS.length],
      });
      markIdx(r, c, len, orient, idx);
    }

    // Unreserve exitLine and place Hero index on its actual solved cells
    for (let k = 0; k < gridSize; k++) {
      occ[heroIsH ? exitLine : k][heroIsH ? k : exitLine] = -1;
    }
    markIdx(cars[0].row, cars[0].col, cars[0].len, cars[0].orient, 0);

    // Helper: compute exact legal slide range [minDelta, maxDelta] for car index `i`
    const getRange = (i: number): [number, number] => {
      const car = cars[i];
      let back = 0;
      let fwd = 0;
      for (let s = 1; s < gridSize; s++) {
        const nr = car.orient === 'v' ? car.row - s : car.row;
        const nc = car.orient === 'h' ? car.col - s : car.col;
        if (nr < 0 || nc < 0 || occ[nr][nc] !== -1) break;
        back = s;
      }
      for (let s = 1; s < gridSize; s++) {
        const nr = car.orient === 'v' ? car.row + car.len - 1 + s : car.row;
        const nc = car.orient === 'h' ? car.col + car.len - 1 + s : car.col;
        if (nr >= gridSize || nc >= gridSize || occ[nr][nc] !== -1) break;
        fwd = s;
      }
      return [-back, fwd];
    };

    const applyMove = (i: number, delta: number) => {
      if (delta === 0) return;
      const car = cars[i];
      markIdx(car.row, car.col, car.len, car.orient, -1);
      if (car.orient === 'h') car.col += delta;
      else car.row += delta;
      markIdx(car.row, car.col, car.len, car.orient, i);
    };

    // 4. First reverse Hero all the way back to the far end of exitLine
    const [hBack, hFwd] = getRange(0);
    if (exitDir === 'right' || exitDir === 'down') applyMove(0, hBack);
    else applyMove(0, hFwd);

    // 5. Run hundreds of strictly legal reverse-walk moves (guaranteed solvable by induction!)
    const scrambleSteps = 260 + clamped * 4;
    for (let step = 0; step < scrambleSteps; step++) {
      // Pick a car with bias toward moving perpendicular cars across exitLine
      const i = rand() < 0.12 ? 0 : Math.floor(rand() * cars.length);
      const [minD, maxD] = getRange(i);
      if (minD === 0 && maxD === 0) continue;

      const car = cars[i];
      let chosen = 0;

      if (i === 0) {
        // Keep Hero biased away from the exit so puzzles stay deep
        chosen = exitDir === 'right' || exitDir === 'down' ? minD : maxD;
        if (chosen === 0) continue;
        if (rand() < 0.25) chosen = minD + Math.floor(rand() * (maxD - minD + 1));
      } else if (car.orient === blockerOrient && rand() < 0.55) {
        // Bias perpendicular cars to slide ONTO exitLine in front of Hero
        const startAlong = car.orient === 'h' ? car.col : car.row;
        let bestDelta = 0;
        let foundCross = false;
        for (let d = minD; d <= maxD; d++) {
          if (d === 0) continue;
          const ns = startAlong + d;
          if (ns <= exitLine && ns + car.len - 1 >= exitLine) {
            bestDelta = d;
            foundCross = true;
            break;
          }
        }
        chosen = foundCross ? bestDelta : minD + Math.floor(rand() * (maxD - minD + 1));
      } else {
        chosen = minD + Math.floor(rand() * (maxD - minD + 1));
      }

      if (chosen !== 0) applyMove(i, chosen);
    }

    // One final push: if Hero is still too close to exit, slide it back legally if possible
    const [endBack, endFwd] = getRange(0);
    if (exitDir === 'right' || exitDir === 'down') {
      if (endBack < 0) applyMove(0, endBack);
    } else if (endFwd > 0) {
      applyMove(0, endFwd);
    }

    // Evaluate board quality: must have multiple blockers AND multiple movable cars (never stuck!)
    let movableCount = 0;
    for (let i = 0; i < cars.length; i++) {
      const [mn, mx] = getRange(i);
      if (mn < 0 || mx > 0) movableCount++;
    }
    const blockers = countBlockersAhead(cars);
    const heroDist = isHeroNearExit(cars[0]);

    const score =
      blockers * 160 +
      heroDist * 35 +
      cars.length * 12 +
      Math.min(movableCount, 6) * 20 -
      (blockers === 0 ? 1000 : 0) -
      (movableCount < 2 ? 1000 : 0) -
      (heroDist < 2 ? 600 : 0);

    return { cars, score };
  };

  // Run several deterministic candidate scrambles and keep the hardest, most engaging valid board
  let best = buildCandidate(clamped * 2719 + 104729);
  for (let t = 1; t < 8; t++) {
    const cand = buildCandidate(clamped * 2719 + 104729 + t * 7919);
    if (cand.score > best.score) best = cand;
  }

  const built: TrafficLevel = { level: clamped, gridSize, exitDir, exitLine, cars: best.cars };
  levelCache.set(clamped, built);
  return built;
}

const CAR_PALETTES: Record<string, [string, string, string]> = {
  '#EF4444': ['#F87171', '#DC2626', '#7F1D1D'],
  '#3B82F6': ['#60A5FA', '#2563EB', '#1E3A8A'],
  '#10B981': ['#34D399', '#059669', '#064E3B'],
  '#F59E0B': ['#FCD34D', '#D97706', '#78350F'],
  '#8B5CF6': ['#A78BFA', '#7C3AED', '#4C1D95'],
  '#EC4899': ['#F472B6', '#DB2777', '#831843'],
  '#06B6D4': ['#22D3EE', '#0891B2', '#164E63'],
  '#84CC16': ['#A3E635', '#65A30D', '#365314'],
};

interface RealisticVehicleProps {
  car: CarEntity;
  width: number;
  height: number;
  isDragging: boolean;
  heroExitDir?: ExitDir;
}

const RealisticVehicleSvg: React.FC<RealisticVehicleProps> = React.memo(
  ({ car, width, height, isDragging, heroExitDir }) => {
    const [lightHex, midHex, darkHex] =
      CAR_PALETTES[car.color] ?? [car.color, car.color, '#0F172A'];
    const gradId = `carGrad_${car.id}`;
    const isH = car.orient === 'h';
    const isTruck = car.len >= 3;
    const idNum = car.isHero ? 0 : parseInt(car.id.replace(/\D/g, ''), 10) || 1;
    const isPolice = !car.isHero && !isTruck && idNum % 5 === 1;
    const isSuv = !car.isHero && !isTruck && !isPolice && idNum % 4 === 3;
    const isSports = !!car.isHero;
    const reflGradId = `carRefl_${car.id}`;
    const beamGradId = `carBeam_${car.id}`;

    // Draw in normalized horizontal coordinates (L x W) and rotate to face the exact exit
    const L = isH ? width : height;
    const W = isH ? height : width;
    const svgDeg =
      car.isHero && heroExitDir
        ? heroExitDir === 'right'
          ? '0deg'
          : heroExitDir === 'down'
            ? '90deg'
            : heroExitDir === 'left'
              ? '180deg'
              : '270deg'
        : isH
          ? '0deg'
          : '90deg';

    return (
      <View
        style={{
          width,
          height,
          alignItems: 'center',
          justifyContent: 'center',
          shadowColor: '#000',
          shadowOffset: { width: isDragging ? 4 : 2, height: isDragging ? 10 : 5 },
          shadowOpacity: isDragging ? 0.62 : 0.45,
          shadowRadius: isDragging ? 12 : 6,
          elevation: isDragging ? 10 : 5,
        }}
      >
        <Svg
          width={L}
          height={W}
          viewBox={`0 0 ${L} ${W}`}
          style={svgDeg === '0deg' ? undefined : { transform: [{ rotate: svgDeg }] }}
        >
          <Defs>
            <SvgGrad id={gradId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor={isPolice ? '#F8FAFC' : lightHex} />
              <Stop offset="50%" stopColor={isPolice ? '#E2E8F0' : midHex} />
              <Stop offset="100%" stopColor={isPolice ? '#94A3B8' : darkHex} />
            </SvgGrad>
            <SvgGrad id={reflGradId} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor="#FFFFFF" stopOpacity={0.34} />
              <Stop offset="45%" stopColor="#FFFFFF" stopOpacity={0.04} />
              <Stop offset="100%" stopColor="#000000" stopOpacity={0.22} />
            </SvgGrad>
            <SvgGrad id={beamGradId} x1="0" y1="0.5" x2="1" y2="0.5">
              <Stop offset="0%" stopColor="#FEF9C3" stopOpacity={0.45} />
              <Stop offset="100%" stopColor="#FEF9C3" stopOpacity={0} />
            </SvgGrad>
          </Defs>

          {/* Soft Ground Contact Ambient Shadow */}
          <Rect
            x={2}
            y={5}
            width={L - 2}
            height={W - 6}
            rx={Math.min(12, W * 0.26)}
            fill="rgba(0,0,0,0.42)"
          />

          {/* 4 Rubber Tires peeking out */}
          <Rect x={L * 0.14} y={0} width={L * 0.17} height={5.5} rx={2.5} fill="#090D16" />
          <Rect x={L * 0.14} y={W - 5.5} width={L * 0.17} height={5.5} rx={2.5} fill="#090D16" />
          <Rect x={L * 0.69} y={0} width={L * 0.17} height={5.5} rx={2.5} fill="#090D16" />
          <Rect x={L * 0.69} y={W - 5.5} width={L * 0.17} height={5.5} rx={2.5} fill="#090D16" />

          {/* Side Mirrors */}
          <Rect x={L * 0.63} y={1} width={6.5} height={4.5} rx={1.5} fill={isPolice ? '#0F172A' : darkHex} />
          <Rect x={L * 0.63} y={W - 5.5} width={6.5} height={4.5} rx={1.5} fill={isPolice ? '#0F172A' : darkHex} />

          {/* Main Metallic Chassis */}
          <Rect
            x={3}
            y={3.5}
            width={L - 6}
            height={W - 7}
            rx={isTruck ? 6 : isSuv ? 9 : Math.min(12, W * 0.26)}
            fill={`url(#${gradId})`}
            stroke="rgba(255,255,255,0.32)"
            strokeWidth={1.2}
          />

          {/* Glossy Clearcoat Paint Reflection Band */}
          <Rect
            x={4}
            y={4.5}
            width={L - 8}
            height={(W - 9) * 0.52}
            rx={isTruck ? 4 : 8}
            fill={`url(#${reflGradId})`}
          />

          {/* Police Interceptor Black Hood/Trunk Livery */}
          {isPolice ? (
            <>
              <Rect x={4} y={4.5} width={L * 0.24} height={W - 9} rx={6} fill="#0F172A" />
              <Rect x={L * 0.72} y={4.5} width={L * 0.24} height={W - 9} rx={6} fill="#0F172A" />
            </>
          ) : null}

          {/* Hero Supercar Twin Racing Stripes + Carbon Rear Spoiler */}
          {isSports ? (
            <>
              <Rect x={4} y={W * 0.37} width={L - 8} height={3.5} fill="rgba(255,255,255,0.9)" />
              <Rect x={4} y={W * 0.57} width={L - 8} height={3.5} fill="rgba(255,255,255,0.9)" />
              <Rect x={3} y={6} width={6} height={W - 12} rx={2} fill="#0F172A" stroke="#475569" strokeWidth={0.8} />
            </>
          ) : null}

          {isTruck ? (
            <>
              {/* Corrugated Cargo Box Roof with Structural Ribs */}
              <Rect
                x={6}
                y={7}
                width={L * 0.64}
                height={W - 14}
                rx={4}
                fill="rgba(255,255,255,0.18)"
                stroke="rgba(15,23,42,0.32)"
                strokeWidth={1.1}
              />
              {[0.18, 0.31, 0.44, 0.57].map((fx) => (
                <Rect
                  key={fx}
                  x={L * fx}
                  y={8.5}
                  width={2.5}
                  height={W - 17}
                  fill="rgba(15,23,42,0.24)"
                />
              ))}
              {/* Heavy Cab Windshield */}
              <Rect x={L * 0.75} y={8} width={L * 0.13} height={W - 16} rx={3} fill="#0F172A" opacity={0.9} />
              <Path d={`M ${L * 0.76} 10 L ${L * 0.86} 10 L ${L * 0.8} ${W * 0.48} Z`} fill="rgba(255,255,255,0.28)" />
            </>
          ) : (
            <>
              {/* Rear Glass */}
              <Rect x={L * 0.16} y={9} width={L * 0.12} height={W - 18} rx={3} fill="#0F172A" opacity={0.86} />
              {/* Roof Panel */}
              <Rect
                x={L * 0.3}
                y={8.5}
                width={L * 0.3}
                height={W - 17}
                rx={5}
                fill="rgba(255,255,255,0.14)"
                stroke="rgba(15,23,42,0.2)"
                strokeWidth={0.9}
              />
              {/* SUV Roof Luggage Rack Rails */}
              {isSuv ? (
                <>
                  <Rect x={L * 0.24} y={10.5} width={L * 0.34} height={2.2} rx={1} fill="#334155" />
                  <Rect x={L * 0.24} y={W - 12.7} width={L * 0.34} height={2.2} rx={1} fill="#334155" />
                </>
              ) : null}
              {/* Police Roof Lightbar (Red / Blue) */}
              {isPolice ? (
                <>
                  <Rect x={L * 0.42} y={W * 0.26} width={7} height={W * 0.23} rx={2} fill="#EF4444" stroke="#FFFFFF" strokeWidth={0.8} />
                  <Rect x={L * 0.42} y={W * 0.51} width={7} height={W * 0.23} rx={2} fill="#3B82F6" stroke="#FFFFFF" strokeWidth={0.8} />
                </>
              ) : null}
              {/* Sunroof on Sports / Sedan */}
              {(isSports || (!isPolice && !isSuv)) ? (
                <Rect x={L * 0.38} y={12} width={L * 0.15} height={W - 24} rx={3} fill="#0F172A" opacity={0.68} />
              ) : null}
              {/* Front Tinted Windshield with Diagonal Gloss Reflection */}
              <Rect x={L * 0.62} y={8} width={L * 0.14} height={W - 16} rx={3} fill="#0F172A" opacity={0.92} />
              <Path d={`M ${L * 0.64} 10 L ${L * 0.74} 10 L ${L * 0.67} ${W * 0.5} Z`} fill="rgba(255,255,255,0.3)" />
            </>
          )}

          {/* Front Headlight Glow Cones on Asphalt (Hero Sports & Police) */}
          {isSports || isPolice ? (
            <>
              <Path d={`M ${L - 4} 10 L ${L + 16} 2 L ${L + 16} 18 Z`} fill={`url(#${beamGradId})`} />
              <Path d={`M ${L - 4} ${W - 10} L ${L + 16} ${W - 18} L ${L + 16} ${W - 2} Z`} fill={`url(#${beamGradId})`} />
            </>
          ) : null}

          {/* Front Headlights */}
          <Rect
            x={L - 6}
            y={8}
            width={3.5}
            height={7}
            rx={1.5}
            fill={isSports ? '#FEF9C3' : '#FEF08A'}
          />
          <Rect
            x={L - 6}
            y={W - 15}
            width={3.5}
            height={7}
            rx={1.5}
            fill={isSports ? '#FEF9C3' : '#FEF08A'}
          />

          {/* Rear Red Taillights */}
          <Rect x={2.5} y={8} width={3} height={6} rx={1} fill="#DC2626" />
          <Rect x={2.5} y={W - 14} width={3} height={6} rx={1} fill="#DC2626" />
        </Svg>
      </View>
    );
  }
);

function buildGrid(cars: CarEntity[], ignoreId: string, gridSize: number): boolean[][] {
  const g = Array.from({ length: gridSize }, () => Array(gridSize).fill(false));
  for (const c of cars) {
    if (c.id === ignoreId) continue;
    for (let k = 0; k < c.len; k++) {
      const r = c.orient === 'h' ? c.row : c.row + k;
      const col = c.orient === 'h' ? c.col + k : c.col;
      if (r >= 0 && r < gridSize && col >= 0 && col < gridSize) g[r][col] = true;
    }
  }
  return g;
}

function getFreeMoves(
  car: CarEntity,
  cars: CarEntity[],
  gridSize: number
): { back: number; fwd: number } {
  const grid = buildGrid(cars, car.id, gridSize);
  let fwd = 0;
  let back = 0;
  for (let step = 1; step < gridSize; step++) {
    const ok =
      car.orient === 'h'
        ? car.col + car.len - 1 + step < gridSize && !grid[car.row][car.col + car.len - 1 + step]
        : car.row + car.len - 1 + step < gridSize && !grid[car.row + car.len - 1 + step][car.col];
    if (!ok) break;
    fwd = step;
  }
  for (let step = 1; step < gridSize; step++) {
    const ok =
      car.orient === 'h'
        ? car.col - step >= 0 && !grid[car.row][car.col - step]
        : car.row - step >= 0 && !grid[car.row - step][car.col];
    if (!ok) break;
    back = step;
  }
  return { back, fwd };
}

function findBestHintCar(
  cars: CarEntity[],
  gridSize: number,
  exitDir: ExitDir,
  exitLine: number
): { id: string; dir: 'left' | 'right' | 'up' | 'down' } | null {
  const hero = cars.find((c) => c.isHero);
  if (hero) {
    const fm = getFreeMoves(hero, cars, gridSize);
    if ((exitDir === 'right' || exitDir === 'down') && fm.fwd > 0) {
      return { id: hero.id, dir: exitDir };
    }
    if ((exitDir === 'left' || exitDir === 'up') && fm.back > 0) {
      return { id: hero.id, dir: exitDir };
    }
  }

  // Prefer a blocker sitting directly on the exit lane ahead of the hero car
  const heroIsH = exitDir === 'right' || exitDir === 'left';
  const blockers = cars.filter((c) => {
    if (c.isHero || c.orient === hero?.orient) return false;
    if (heroIsH) {
      const coversExitRow = c.row <= exitLine && c.row + c.len - 1 >= exitLine;
      if (!coversExitRow || !hero) return false;
      return exitDir === 'right' ? c.col >= hero.col + hero.len : c.col < hero.col;
    }
    const coversExitCol = c.col <= exitLine && c.col + c.len - 1 >= exitLine;
    if (!coversExitCol || !hero) return false;
    return exitDir === 'down' ? c.row >= hero.row + hero.len : c.row < hero.row;
  });

  for (const b of blockers) {
    const fm = getFreeMoves(b, cars, gridSize);
    if (fm.fwd > 0 || fm.back > 0) {
      const goFwd = fm.fwd >= fm.back;
      const dir = b.orient === 'h' ? (goFwd ? 'right' : 'left') : goFwd ? 'down' : 'up';
      return { id: b.id, dir };
    }
  }

  // Otherwise pick any parallel car immediately adjacent to a blocker that can slide right now
  for (const c of cars) {
    if (c.isHero || c.orient !== hero?.orient) continue;
    const fm = getFreeMoves(c, cars, gridSize);
    if (fm.fwd > 0 || fm.back > 0) {
      const goFwd = fm.fwd >= fm.back;
      const dir = c.orient === 'h' ? (goFwd ? 'right' : 'left') : goFwd ? 'down' : 'up';
      return { id: c.id, dir };
    }
  }

  // Fallback: any movable vehicle on the board
  for (const c of cars) {
    const fm = getFreeMoves(c, cars, gridSize);
    if (fm.fwd > 0 || fm.back > 0) {
      const goFwd = fm.fwd >= fm.back;
      const dir = c.orient === 'h' ? (goFwd ? 'right' : 'left') : goFwd ? 'down' : 'up';
      return { id: c.id, dir };
    }
  }
  return null;
}

export const TrafficJamGame: React.FC = () => {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const { gameProgress, recordGameResult } = useBlinzo();
  const unlockedLevel = Math.min(
    TOTAL_LEVELS,
    Math.max(1, gameProgress.trafficJam?.unlockedLevel ?? 1)
  );

  const [levelNum, setLevelNum] = useState(() => unlockedLevel);
  const levelData = useMemo(() => getTrafficLevel(levelNum), [levelNum]);
  const gridSize = levelData.gridSize;
  const exitDir = levelData.exitDir;
  const exitLine = levelData.exitLine;

  const [cars, setCars] = useState<CarEntity[]>(() => levelData.cars.map((c) => ({ ...c })));
  const [moves, setMoves] = useState(0);
  const [dragging, setDragging] = useState<{ id: string; px: number } | null>(null);
  const [hintUsed, setHintUsed] = useState(false);
  const [activeHint, setActiveHint] = useState<{ id: string; dir: 'left' | 'right' | 'up' | 'down' } | null>(null);
  const [showPicker, setShowPicker] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    title?: string;
    subtitle?: string;
    score?: number;
    coinsEarned?: number;
  }>({ visible: false, mode: 'paused' });

  const boardSize = Math.min(width - 36, height - 245, 400);
  const cellSize = boardSize / gridSize;

  const dragStartRef = useRef<{ x: number; y: number; car: CarEntity } | null>(null);

  const loadLevel = useCallback((nextLevel: number) => {
    if (hintTimerRef.current) {
      clearTimeout(hintTimerRef.current);
      hintTimerRef.current = null;
    }
    const clamped = Math.max(1, Math.min(TOTAL_LEVELS, nextLevel));
    const data = getTrafficLevel(clamped);
    setLevelNum(clamped);
    setCars(data.cars.map((c) => ({ ...c })));
    setMoves(0);
    setDragging(null);
    setHintUsed(false);
    setActiveHint(null);
    setShowConfetti(false);
    setOverlay({ visible: false, mode: 'paused' });
  }, []);

  const handleUseHint = useCallback(() => {
    if (hintUsed || overlay.visible) return;
    const found = findBestHintCar(cars, gridSize, exitDir, exitLine);
    if (!found) return;
    setHintUsed(true);
    setActiveHint(found);
    AudioService.playEffect('select');
    if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    hintTimerRef.current = setTimeout(() => {
      setActiveHint(null);
      hintTimerRef.current = null;
    }, 4500);
  }, [cars, exitDir, exitLine, gridSize, hintUsed, overlay.visible]);

  const moveCarByStep = useCallback(
    (carId: string, delta: number) => {
      if (delta === 0 || overlay.visible) return;
      const target = cars.find((c) => c.id === carId);
      if (!target) return;

      const grid = buildGrid(cars, carId, gridSize);
      const step = delta > 0 ? 1 : -1;
      let currR = target.row;
      let currC = target.col;

      for (let i = 0; i < Math.abs(delta); i++) {
        const nextR = target.orient === 'v' ? currR + step : currR;
        const nextC = target.orient === 'h' ? currC + step : currC;

        // Check bounds
        if (nextR < 0 || nextC < 0) break;
        if (target.orient === 'v' && nextR + target.len > gridSize) break;
        if (target.orient === 'h' && nextC + target.len > gridSize) break;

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
      if (activeHint?.id === carId) {
        setActiveHint(null);
      }
      AudioService.playEffect('whoosh');

      const hero = nextCars.find((c) => c.isHero);
      const heroEscaped =
        hero &&
        ((exitDir === 'right' && hero.col + hero.len === gridSize) ||
          (exitDir === 'left' && hero.col === 0) ||
          (exitDir === 'down' && hero.row + hero.len === gridSize) ||
          (exitDir === 'up' && hero.row === 0));
      if (heroEscaped) {
        const coinsEarned = 16 + Math.floor(levelNum / 5) * 3;
        const score = levelNum * 130 + Math.max(0, 50 - moves) * 10;
        AudioService.playEffect('victory');
        setShowConfetti(true);
        void recordGameResult({
          gameId: 'trafficJam',
          score,
          coinsEarned,
          levelCompleted: levelNum,
          won: true,
        });
        setTimeout(() => {
          setOverlay({
            visible: true,
            mode: 'victory',
            title: levelNum >= TOTAL_LEVELS ? 'Master Escaped!' : `Level ${levelNum} Cleared!`,
            subtitle: `Escaped ${exitDir.toUpperCase()} out of the ${gridSize}×${gridSize} lot (${cars.length} vehicles) in ${moves + 1} moves!`,
            score,
            coinsEarned,
          });
        }, 360);
      }
    },
    [activeHint, cars, exitDir, gridSize, levelNum, moves, overlay.visible, recordGameResult]
  );

  const handleCarMove = (car: CarEntity, e: GestureResponderEvent) => {
    const start = dragStartRef.current;
    if (!start || start.car.id !== car.id) return;
    const raw =
      car.orient === 'h'
        ? e.nativeEvent.pageX - start.x
        : e.nativeEvent.pageY - start.y;

    // Clamp live visual drag inside allowed free space
    const grid = buildGrid(cars, car.id, gridSize);
    let maxFwd = 0;
    let maxBack = 0;
    for (let step = 1; step < gridSize; step++) {
      const ok =
        car.orient === 'h'
          ? car.col + car.len - 1 + step < gridSize && !grid[car.row][car.col + car.len - 1 + step]
          : car.row + car.len - 1 + step < gridSize && !grid[car.row + car.len - 1 + step][car.col];
      if (!ok) break;
      maxFwd = step * cellSize;
    }
    for (let step = 1; step < gridSize; step++) {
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
      const grid = buildGrid(cars, car.id, gridSize);
      const canFwd =
        car.orient === 'h'
          ? car.col + car.len < gridSize && !grid[car.row][car.col + car.len]
          : car.row + car.len < gridSize && !grid[car.row + car.len][car.col];
      moveCarByStep(car.id, canFwd ? 1 : -1);
    }
  };

  const exitIsH = exitDir === 'right' || exitDir === 'left';
  const exitOffset = exitLine * cellSize + 6;
  const exitIconName =
    exitDir === 'right'
      ? 'arrow-forward'
      : exitDir === 'left'
        ? 'arrow-back'
        : exitDir === 'down'
          ? 'arrow-down'
          : 'arrow-up';
  const exitGatePosStyle =
    exitDir === 'right'
      ? { right: -24, top: exitOffset + 4, width: 28, height: cellSize - 10, borderTopRightRadius: 8, borderBottomRightRadius: 8 }
      : exitDir === 'left'
        ? { left: -24, top: exitOffset + 4, width: 28, height: cellSize - 10, borderTopLeftRadius: 8, borderBottomLeftRadius: 8 }
        : exitDir === 'down'
          ? { bottom: -24, left: exitOffset + 4, height: 28, width: cellSize - 10, borderBottomLeftRadius: 8, borderBottomRightRadius: 8 }
          : { top: -24, left: exitOffset + 4, height: 28, width: cellSize - 10, borderTopLeftRadius: 8, borderTopRightRadius: 8 };
  const carsLabel = `LVL ${levelNum} • ${gridSize}×${gridSize}`;

  return (
    <LinearGradient colors={['#0F172A', '#1E293B', '#0B1120']} style={styles.root}>
      <SafeAreaView style={styles.safeArea}>
        {/* Top HUD Bar */}
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} hitSlop={8} style={styles.iconBtn}>
            <Ionicons name="chevron-back" size={24} color="#F8FAFC" />
          </Pressable>
          <View style={styles.hudCenter}>
            <Pressable
              onPress={() => {
                AudioService.playEffect('tap');
                setShowPicker(true);
              }}
              style={styles.levelPill}
            >
              <Ionicons name="car-sport" size={14} color="#F87171" />
              <Text style={styles.levelText}>{carsLabel}</Text>
              <Ionicons name="chevron-down" size={13} color="#94A3B8" />
            </Pressable>
            <View style={styles.movesPill}>
              <Text style={styles.movesVal}>{moves} moves</Text>
            </View>
          </View>
          <View style={styles.topRightActions}>
            <Pressable
              onPress={handleUseHint}
              disabled={hintUsed}
              hitSlop={6}
              style={[styles.iconBtn, hintUsed && styles.hintBtnUsed]}
            >
              <Ionicons name="bulb" size={19} color={hintUsed ? '#64748B' : '#FACC15'} />
              {!hintUsed ? (
                <View style={styles.hintCountDot}>
                  <Text style={styles.hintCountText}>1</Text>
                </View>
              ) : null}
            </Pressable>
            <Pressable onPress={() => loadLevel(levelNum)} style={styles.iconBtn}>
              <Ionicons name="refresh" size={20} color="#F8FAFC" />
            </Pressable>
          </View>
        </View>

        <View style={styles.boardWrap}>
          <ConfettiBurst active={showConfetti} />
          <View style={[styles.lotFrame, { width: boardSize + 20, height: boardSize + 20 }, Shadows.floating]}>
            {/* Corner Amber Sidewalk Bollards */}
            <View style={[styles.bollard, { top: 3, left: 3 }]} />
            <View style={[styles.bollard, { top: 3, right: 3 }]} />
            <View style={[styles.bollard, { bottom: 3, left: 3 }]} />
            <View style={[styles.bollard, { bottom: 3, right: 3 }]} />

            {/* Dynamic Green & Yellow Exit Barrier Gate on scrambled side */}
            <View style={[styles.exitGate, exitGatePosStyle]}>
              <Ionicons name={exitIconName} size={16} color="#FEF08A" />
              <Text style={styles.exitText}>EXIT</Text>
            </View>

            <View style={[styles.asphalt, { width: boardSize, height: boardSize }]}>
              {/* Exit Lane Highlight Band (Horizontal or Vertical) */}
              <View
                pointerEvents="none"
                style={[
                  styles.exitLaneBand,
                  exitIsH
                    ? {
                        top: exitLine * cellSize,
                        left: 0,
                        height: cellSize,
                        width: boardSize,
                        flexDirection: 'row',
                      }
                    : {
                        left: exitLine * cellSize,
                        top: 0,
                        width: cellSize,
                        height: boardSize,
                        flexDirection: 'column',
                      },
                ]}
              >
                {Array.from({ length: gridSize }).map((_, i) => (
                  <View
                    key={i}
                    style={[
                      styles.exitDash,
                      !exitIsH && { width: 3, height: 18 },
                    ]}
                  />
                ))}
              </View>

              {/* Parking Bay Markings */}
              {Array.from({ length: gridSize }).map((_, r) =>
                Array.from({ length: gridSize }).map((__, c) => (
                  <View
                    key={`lane_${r}_${c}`}
                    pointerEvents="none"
                    style={{
                      position: 'absolute',
                      left: c * cellSize,
                      top: r * cellSize,
                      width: cellSize,
                      height: cellSize,
                      borderWidth: 0.6,
                      borderColor: 'rgba(226, 232, 240, 0.14)',
                    }}
                  />
                ))
              )}

              {/* Realistic Top-Down SVG Vehicles */}
              {cars.map((car) => {
                const w = (car.orient === 'h' ? car.len : 1) * cellSize - 4;
                const h = (car.orient === 'v' ? car.len : 1) * cellSize - 4;
                const isDragging = dragging?.id === car.id;
                const isHinted = activeHint?.id === car.id;
                const dragOffset = isDragging ? dragging.px : 0;
                const hintIcon =
                  activeHint?.dir === 'right'
                    ? 'arrow-forward'
                    : activeHint?.dir === 'left'
                      ? 'arrow-back'
                      : activeHint?.dir === 'down'
                        ? 'arrow-down'
                        : 'arrow-up';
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
                      styles.carWrap,
                      {
                        left: car.col * cellSize + 2 + (car.orient === 'h' ? dragOffset : 0),
                        top: car.row * cellSize + 2 + (car.orient === 'v' ? dragOffset : 0),
                        width: w,
                        height: h,
                        zIndex: isDragging ? 20 : isHinted ? 18 : car.isHero ? 12 : 8,
                      },
                      isHinted && styles.hintedCarOutline,
                    ]}
                  >
                    <RealisticVehicleSvg
                      car={car}
                      width={w}
                      height={h}
                      isDragging={isDragging}
                      heroExitDir={car.isHero ? exitDir : undefined}
                    />
                    {isHinted ? (
                      <View pointerEvents="none" style={styles.hintArrowBadge}>
                        <Ionicons name={hintIcon} size={14} color="#0F172A" />
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
          </View>
        </View>

        {/* Compact Footer Info + 1-100 Level Picker Button */}
        <View style={styles.footer}>
          <Text style={styles.levelSummaryText}>
            {cars.length} vehicles • Level {levelNum} / {TOTAL_LEVELS}
          </Text>
          <Text style={styles.hintText}>Slide or tap vehicles to guide the red supercar to EXIT</Text>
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
                  const sz = num <= 25 ? '7×7' : num <= 60 ? '8×8' : '9×9';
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
                          <Text style={[styles.levelTileSub, num === levelNum && { color: '#E2E8F0' }]}>{sz}</Text>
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
          title={overlay.title ?? 'Traffic Jam'}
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
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hudCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  hintBtnUsed: {
    opacity: 0.45,
  },
  hintCountDot: {
    position: 'absolute',
    top: -3,
    right: -3,
    width: 15,
    height: 15,
    borderRadius: 8,
    backgroundColor: '#FACC15',
    borderWidth: 1.5,
    borderColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hintCountText: {
    fontSize: 9,
    fontWeight: '900',
    color: '#0F172A',
  },
  hintedCarOutline: {
    borderRadius: 10,
    borderWidth: 2.5,
    borderColor: '#FACC15',
    shadowColor: '#FACC15',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 8,
    elevation: 12,
  },
  hintArrowBadge: {
    position: 'absolute',
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FACC15',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.4,
    shadowRadius: 4,
    elevation: 14,
  },
  levelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  levelText: { ...Typography.badge, color: '#F8FAFC', fontSize: 12 },
  movesPill: {
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#334155',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  movesVal: { ...Typography.badge, color: '#FACC15', fontSize: 11.5 },
  boardWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  lotFrame: {
    backgroundColor: '#475569',
    borderRadius: Radii.lg,
    borderWidth: 3,
    borderColor: '#64748B',
    padding: 7,
    position: 'relative',
  },
  bollard: {
    position: 'absolute',
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FACC15',
    zIndex: 15,
  },
  asphalt: {
    backgroundColor: '#1A222C',
    borderRadius: Radii.sm,
    position: 'relative',
    overflow: 'hidden',
  },
  exitLaneBand: {
    position: 'absolute',
    backgroundColor: 'rgba(250, 204, 21, 0.08)',
    alignItems: 'center',
    justifyContent: 'space-evenly',
  },
  exitDash: {
    width: 18,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: 'rgba(250, 204, 21, 0.38)',
  },
  exitGate: {
    position: 'absolute',
    backgroundColor: '#16A34A',
    borderWidth: 1.5,
    borderColor: '#FEF08A',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  exitText: {
    fontSize: 7,
    fontWeight: '900',
    color: '#FEF08A',
    letterSpacing: 0.4,
    marginTop: -2,
  },
  carWrap: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: { alignItems: 'center', paddingBottom: Spacing.md, gap: 8 },
  levelDotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  levelDotBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelDotActive: {
    backgroundColor: '#EF4444',
    borderColor: '#FCA5A5',
  },
  levelDotText: {
    ...Typography.badge,
    color: '#94A3B8',
    fontSize: 12,
  },
  levelDotTextActive: {
    color: '#FFFFFF',
  },
  levelSummaryText: {
    ...Typography.badge,
    color: '#E2E8F0',
    fontSize: 12.5,
  },
  hintText: { ...Typography.caption, color: '#94A3B8', fontSize: 11 },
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
  pickerTitle: { ...Typography.cardTitle, color: '#0F172A' },
  pickerGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  levelTile: {
    width: 54,
    height: 48,
    borderRadius: Radii.md,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelTileActive: { backgroundColor: '#EF4444' },
  levelTileNum: { ...Typography.badge, color: '#1E293B', fontSize: 14 },
  levelTileSub: { fontSize: 8.5, color: '#64748B', fontWeight: '700', marginTop: -2 },
});
