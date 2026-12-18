import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dimensions, GestureResponderEvent, Platform, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, G, Line, Path, RadialGradient, Stop } from 'react-native-svg';
import { BouncyButton, UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';
import { DRAW_SOLVE_LEVELS, Point2D } from './levels';

const LOGICAL_W = 340;
const LOGICAL_H = 400;
const { width: WIN_W, height: WIN_H } = Dimensions.get('window');
const DISPLAY_W = Math.min(WIN_W - 24, 390);
const DISPLAY_H = Math.max(380, Math.min(500, WIN_H - 255));
const BALL_R = 13;
const GOAL_R = 22;

const GRID_X = Array.from({ length: 16 }, (_, i) => (i + 1) * 20);
const GRID_Y = Array.from({ length: 19 }, (_, i) => (i + 1) * 20);

function pointsToSvgPath(pts: Point2D[]): string {
  if (pts.length === 0) return '';
  return pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
}

function closestPointOnSegment(p: Point2D, a: Point2D, b: Point2D): Point2D {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return a;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return { x: a.x + t * dx, y: a.y + t * dy };
}

export const DrawSolveGame: React.FC = () => {
  const router = useRouter();
  const { gameProgress, recordGameResult } = useBlinzo();
  const unlockedLevel = Math.min(
    DRAW_SOLVE_LEVELS.length,
    gameProgress.drawSolve.unlockedLevel
  );

  const [levelIdx, setLevelIdx] = useState(() => Math.max(0, unlockedLevel - 1));
  const level = DRAW_SOLVE_LEVELS[levelIdx] ?? DRAW_SOLVE_LEVELS[0];

  const [strokes, setStrokes] = useState<Point2D[][]>([]);
  const [currentStroke, setCurrentStroke] = useState<Point2D[]>([]);
  const [ballPos, setBallPos] = useState<Point2D>(level.start);
  const [ballTrail, setBallTrail] = useState<Point2D[]>([]);
  const [isSimulating, setIsSimulating] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const [score, setScore] = useState(0);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const simRef = useRef({
    x: level.start.x,
    y: level.start.y,
    vx: 0,
    vy: 0,
    running: false,
  });
  const isDrawingWebRef = useRef(false);
  const currentStrokeRef = useRef<Point2D[]>([]);
  const strokesRef = useRef<Point2D[][]>([]);
  const rafRef = useRef<number | null>(null);

  const stopPhysics = useCallback(() => {
    simRef.current.running = false;
    setIsSimulating(false);
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => stopPhysics();
  }, [stopPhysics]);

  const resetBallOnly = useCallback(
    (lvl = level) => {
      stopPhysics();
      simRef.current = {
        x: lvl.start.x,
        y: lvl.start.y,
        vx: 0,
        vy: 0,
        running: false,
      };
      setBallPos(lvl.start);
      setBallTrail([]);
    },
    [level, stopPhysics]
  );

  const loadLevel = useCallback(
    (idx: number, showIntro = false) => {
      const lvl = DRAW_SOLVE_LEVELS[idx] ?? DRAW_SOLVE_LEVELS[0];
      setLevelIdx(idx);
      setStrokes([]);
      strokesRef.current = [];
      setCurrentStroke([]);
      setShowConfetti(false);
      resetBallOnly(lvl);
      setOverlay({ visible: showIntro, mode: 'intro' });
    },
    [resetBallOnly]
  );

  const startSimulation = () => {
    if (isSimulating || overlay.visible) return;
    resetBallOnly(level);
    simRef.current.running = true;
    setIsSimulating(true);
    AudioService.playEffect('select');

    const segments: Array<{ a: Point2D; b: Point2D }> = [];
    for (const w of level.walls) {
      segments.push({ a: { x: w.x1, y: w.y1 }, b: { x: w.x2, y: w.y2 } });
    }
    for (const stroke of strokesRef.current) {
      for (let i = 0; i < stroke.length - 1; i++) {
        segments.push({ a: stroke[i], b: stroke[i + 1] });
      }
    }

    const step = () => {
      const s = simRef.current;
      if (!s.running) return;

      // 2 sub-steps per frame for stable collision
      for (let sub = 0; sub < 2; sub++) {
        s.vy += 0.16;
        s.x += s.vx * 0.5;
        s.y += s.vy * 0.5;

        // Side walls
        if (s.x < BALL_R) {
          s.x = BALL_R;
          s.vx = Math.abs(s.vx) * 0.6;
        } else if (s.x > LOGICAL_W - BALL_R) {
          s.x = LOGICAL_W - BALL_R;
          s.vx = -Math.abs(s.vx) * 0.6;
        }

        // Segment collisions
        for (const seg of segments) {
          const cp = closestPointOnSegment({ x: s.x, y: s.y }, seg.a, seg.b);
          const dx = s.x - cp.x;
          const dy = s.y - cp.y;
          const distSq = dx * dx + dy * dy;
          const minDist = BALL_R + 3;

          if (distSq < minDist * minDist && distSq > 0.0001) {
            const dist = Math.sqrt(distSq);
            const nx = dx / dist;
            const ny = dy / dist;
            s.x = cp.x + nx * minDist;
            s.y = cp.y + ny * minDist;

            const dot = s.vx * nx + s.vy * ny;
            if (dot < 0) {
              s.vx = (s.vx - 1.55 * dot * nx) * 0.985;
              s.vy = (s.vy - 1.55 * dot * ny) * 0.985;
            }
          }
        }
      }

      setBallPos({ x: s.x, y: s.y });
      setBallTrail((prev) => [...prev.slice(-6), { x: s.x, y: s.y }]);

      // Check goal reached
      const gx = s.x - level.goal.x;
      const gy = s.y - level.goal.y;
      if (gx * gx + gy * gy <= (BALL_R + GOAL_R - 6) * (BALL_R + GOAL_R - 6)) {
        stopPhysics();
        const earnedScore = score + 100 + level.id * 25;
        setScore(earnedScore);
        setShowConfetti(true);
        AudioService.playEffect('victory');
        recordGameResult({
          gameId: 'drawSolve',
          score: earnedScore,
          coinsEarned: level.baseCoins,
          levelCompleted: level.id,
          won: true,
        });
        setOverlay({
          visible: true,
          mode: 'victory',
          coinsEarned: level.baseCoins,
        });
        return;
      }

      // Fell out of bounds
      if (s.y > LOGICAL_H + BALL_R * 2) {
        stopPhysics();
        AudioService.playEffect('gameover');
        resetBallOnly(level);
        return;
      }

      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
  };

  const toLogical = (px: number, py: number): Point2D => ({
    x: Math.max(0, Math.min(LOGICAL_W, (px / DISPLAY_W) * LOGICAL_W)),
    y: Math.max(0, Math.min(LOGICAL_H, (py / DISPLAY_H) * LOGICAL_H)),
  });

  const beginStrokeAt = (x: number, y: number) => {
    if (isSimulating || overlay.visible) return;
    const pt = toLogical(x, y);
    currentStrokeRef.current = [pt];
    setCurrentStroke([pt]);
  };

  const extendStrokeTo = (x: number, y: number) => {
    if (isSimulating || overlay.visible) return;
    const { x: cx, y: cy } = toLogical(x, y);
    const prev = currentStrokeRef.current;
    if (prev.length === 0) {
      currentStrokeRef.current = [{ x: cx, y: cy }];
      setCurrentStroke(currentStrokeRef.current);
      return;
    }
    const last = prev[prev.length - 1];
    const dx = cx - last.x;
    const dy = cy - last.y;
    if (dx * dx + dy * dy < 25) return;
    const next = [...prev, { x: cx, y: cy }];
    currentStrokeRef.current = next;
    setCurrentStroke(next);
  };

  const handleTouchStart = (e: GestureResponderEvent) => {
    beginStrokeAt(e.nativeEvent.locationX, e.nativeEvent.locationY);
  };

  const handleTouchMove = (e: GestureResponderEvent) => {
    extendStrokeTo(e.nativeEvent.locationX, e.nativeEvent.locationY);
  };

  const handleTouchEnd = () => {
    const finished = currentStrokeRef.current;
    if (finished.length > 1) {
      const updated = [...strokesRef.current, finished];
      strokesRef.current = updated;
      setStrokes(updated);
    }
    currentStrokeRef.current = [];
    setCurrentStroke([]);
  };

  const webPointerProps =
    Platform.OS === 'web'
      ? {
          onPointerDown: (e: {
            clientX: number;
            clientY: number;
            currentTarget: { getBoundingClientRect: () => { left: number; top: number } };
          }) => {
            isDrawingWebRef.current = true;
            const rect = e.currentTarget.getBoundingClientRect();
            beginStrokeAt(e.clientX - rect.left, e.clientY - rect.top);
          },
          onPointerMove: (e: {
            clientX: number;
            clientY: number;
            currentTarget: { getBoundingClientRect: () => { left: number; top: number } };
          }) => {
            if (!isDrawingWebRef.current) return;
            const rect = e.currentTarget.getBoundingClientRect();
            extendStrokeTo(e.clientX - rect.left, e.clientY - rect.top);
          },
          onPointerUp: () => {
            if (!isDrawingWebRef.current) return;
            isDrawingWebRef.current = false;
            handleTouchEnd();
          },
          onPointerLeave: () => {
            if (!isDrawingWebRef.current) return;
            isDrawingWebRef.current = false;
            handleTouchEnd();
          },
        }
      : {
          onStartShouldSetResponder: () => true,
          onMoveShouldSetResponder: () => true,
          onResponderGrant: handleTouchStart,
          onResponderMove: handleTouchMove,
          onResponderRelease: handleTouchEnd,
        };

  const handleUndo = () => {
    if (isSimulating || strokesRef.current.length === 0) return;
    AudioService.playEffect('tap');
    const updated = strokesRef.current.slice(0, -1);
    strokesRef.current = updated;
    setStrokes(updated);
  };

  const handleClear = () => {
    AudioService.playEffect('tap');
    resetBallOnly(level);
    strokesRef.current = [];
    setStrokes([]);
    setCurrentStroke([]);
  };

  const hasNext = levelIdx < DRAW_SOLVE_LEVELS.length - 1;

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Draw & Solve"
          levelLabel={`LVL ${level.id} • ${level.name}`}
          score={score}
          accentColor={Colors.orange}
          onPause={() => {
            stopPhysics();
            setOverlay({ visible: true, mode: 'paused' });
          }}
          onRestart={() => loadLevel(levelIdx, false)}
        />

        <Text style={styles.tipText}>
          Draw bridges or ramps with your finger, then tap Drop Ball!
        </Text>

        <View style={styles.canvasWrap}>
          <View
            style={[styles.canvas, Shadows.floating]}
            {...(webPointerProps as Record<string, unknown>)}
          >
            <ConfettiBurst active={showConfetti} />
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Svg width={DISPLAY_W} height={DISPLAY_H} viewBox={`0 0 ${LOGICAL_W} ${LOGICAL_H}`}>
                <Defs>
                  <RadialGradient id="drawBall3d" cx="32%" cy="28%" r="70%">
                    <Stop offset="0%" stopColor="#FFE4E6" />
                    <Stop offset="35%" stopColor={Colors.coral} />
                    <Stop offset="100%" stopColor="#991B1B" />
                  </RadialGradient>
                  <RadialGradient id="goalGlow" cx="50%" cy="50%" r="50%">
                    <Stop offset="0%" stopColor="rgba(245, 158, 11, 0.45)" />
                    <Stop offset="65%" stopColor="rgba(251, 191, 36, 0.2)" />
                    <Stop offset="100%" stopColor="rgba(251, 191, 36, 0)" />
                  </RadialGradient>
                </Defs>

                {/* Blueprint Graph Paper Grid */}
                {GRID_X.map((gx) => (
                  <Line
                    key={`gx-${gx}`}
                    x1={gx}
                    y1={0}
                    x2={gx}
                    y2={LOGICAL_H}
                    stroke="#E2E8F0"
                    strokeWidth={0.8}
                  />
                ))}
                {GRID_Y.map((gy) => (
                  <Line
                    key={`gy-${gy}`}
                    x1={0}
                    y1={gy}
                    x2={LOGICAL_W}
                    y2={gy}
                    stroke="#E2E8F0"
                    strokeWidth={0.8}
                  />
                ))}

                {/* Start Spawn Ring */}
                <Circle
                  cx={level.start.x}
                  cy={level.start.y}
                  r={BALL_R + 5}
                  fill="none"
                  stroke="rgba(244, 63, 94, 0.25)"
                  strokeWidth={2}
                  strokeDasharray="3 3"
                />

                {/* Goal Zone with Glow */}
                <Circle cx={level.goal.x} cy={level.goal.y} r={GOAL_R + 12} fill="url(#goalGlow)" />
                <Circle
                  cx={level.goal.x}
                  cy={level.goal.y}
                  r={GOAL_R}
                  fill="#FEF3C7"
                  stroke={Colors.orange}
                  strokeWidth={3}
                  strokeDasharray="5 4"
                />
                <Path
                  d={`M ${level.goal.x} ${level.goal.y - 10} L ${level.goal.x + 3} ${
                    level.goal.y - 3
                  } L ${level.goal.x + 10} ${level.goal.y - 2} L ${level.goal.x + 5} ${
                    level.goal.y + 3
                  } L ${level.goal.x + 6} ${level.goal.y + 10} L ${level.goal.x} ${
                    level.goal.y + 6
                  } L ${level.goal.x - 6} ${level.goal.y + 10} L ${level.goal.x - 5} ${
                    level.goal.y + 3
                  } L ${level.goal.x - 10} ${level.goal.y - 2} L ${level.goal.x - 3} ${
                    level.goal.y - 3
                  } Z`}
                  fill={Colors.orange}
                />

                {/* 3D Beveled Static Level Walls */}
                {level.walls.map((w, idx) => (
                  <G key={idx}>
                    <Line
                      x1={w.x1}
                      y1={w.y1 + 2.5}
                      x2={w.x2}
                      y2={w.y2 + 2.5}
                      stroke="rgba(15, 23, 42, 0.2)"
                      strokeWidth={9}
                      strokeLinecap="round"
                    />
                    <Line
                      x1={w.x1}
                      y1={w.y1}
                      x2={w.x2}
                      y2={w.y2}
                      stroke="#334155"
                      strokeWidth={8}
                      strokeLinecap="round"
                    />
                    <Line
                      x1={w.x1}
                      y1={w.y1 - 1.5}
                      x2={w.x2}
                      y2={w.y2 - 1.5}
                      stroke="#64748B"
                      strokeWidth={2}
                      strokeLinecap="round"
                    />
                  </G>
                ))}

                {/* Glowing Player Ink Strokes */}
                {strokes.map((st, idx) => {
                  const d = pointsToSvgPath(st);
                  return (
                    <G key={idx}>
                      <Path
                        d={d}
                        stroke="rgba(37, 99, 235, 0.22)"
                        strokeWidth={11}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        fill="none"
                      />
                      <Path
                        d={d}
                        stroke={Colors.electricBlue}
                        strokeWidth={5.5}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        fill="none"
                      />
                    </G>
                  );
                })}
                {currentStroke.length > 1 ? (
                  <G>
                    <Path
                      d={pointsToSvgPath(currentStroke)}
                      stroke="rgba(14, 165, 233, 0.25)"
                      strokeWidth={11}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      fill="none"
                    />
                    <Path
                      d={pointsToSvgPath(currentStroke)}
                      stroke={Colors.cyanLight}
                      strokeWidth={5.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      fill="none"
                    />
                  </G>
                ) : null}

                {/* Ball Motion Trail */}
                {ballTrail.map((pt, idx) => (
                  <Circle
                    key={idx}
                    cx={pt.x}
                    cy={pt.y}
                    r={Math.max(3, BALL_R * ((idx + 1) / (ballTrail.length + 2)))}
                    fill="rgba(244, 63, 94, 0.22)"
                  />
                ))}

                {/* 3D Glossy Physics Ball */}
                <G>
                  <Circle
                    cx={ballPos.x}
                    cy={ballPos.y}
                    r={BALL_R}
                    fill="url(#drawBall3d)"
                    stroke="#FFFFFF"
                    strokeWidth={2}
                  />
                  <Circle
                    cx={ballPos.x - 4}
                    cy={ballPos.y - 4.5}
                    r={3.5}
                    fill="rgba(255,255,255,0.85)"
                  />
                </G>
              </Svg>
            </View>
          </View>
        </View>

        <View style={styles.controlsRow}>
          <BouncyButton
            label="Undo"
            size="sm"
            colors={['#FFFFFF', '#F1F5F9']}
            lipColor="#CBD5E1"
            textColor={Colors.textPrimary}
            onPress={handleUndo}
            disabled={isSimulating || strokes.length === 0}
          />
          <BouncyButton
            label="Clear"
            size="sm"
            colors={['#FF5A5F', '#FF7A1A']}
            lipColor="#B91C1C"
            onPress={handleClear}
          />
          <BouncyButton
            label={isSimulating ? 'Rolling...' : 'Drop Ball!'}
            size="md"
            disabled={isSimulating}
            onPress={startSimulation}
          />
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={
            overlay.mode === 'intro'
              ? 'Draw & Solve'
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : 'Target Reached!'
          }
          subtitle={
            overlay.mode === 'intro'
              ? 'Sketch ramps and bridges on the pad, then tap Drop Ball! Guide the red ball into the golden target.'
              : overlay.mode === 'paused'
                ? 'Adjust your drawing or resume the puzzle.'
                : `Clever engineering! You solved "${level.name}".`
          }
          score={overlay.mode === 'victory' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          stars={overlay.mode === 'victory' ? 3 : undefined}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Start Sketching'
              : overlay.mode === 'paused'
                ? 'Resume'
                : hasNext
                  ? 'Next Level'
                  : 'Play Again'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro' || overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
            } else {
              loadLevel(hasNext ? levelIdx + 1 : 0, false);
            }
          }}
          secondaryLabel={
            overlay.mode === 'paused' || overlay.mode === 'victory' ? 'Replay Level' : undefined
          }
          onSecondary={
            overlay.mode === 'paused' || overlay.mode === 'victory'
              ? () => loadLevel(levelIdx, false)
              : undefined
          }
          tertiaryLabel={overlay.mode !== 'intro' ? 'Back to Hub' : undefined}
          onTertiary={overlay.mode !== 'intro' ? () => router.back() : undefined}
        />
      </SafeAreaView>
    </UniverseBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  tipText: {
    ...Typography.caption,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginBottom: Spacing.xs,
  },
  canvasWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  canvas: {
    width: DISPLAY_W,
    height: DISPLAY_H,
    backgroundColor: '#F8FAFC',
    borderRadius: Radii.xl,
    borderWidth: 2.5,
    borderColor: Colors.borderBright,
    overflow: 'hidden',
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xl,
    paddingTop: Spacing.sm,
  },
});
