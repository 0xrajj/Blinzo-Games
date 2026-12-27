import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dimensions, GestureResponderEvent, Platform, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Line } from 'react-native-svg';
import { UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

const BOARD_W = Math.min(Dimensions.get('window').width - 32, 350);
const BOARD_H = 440;
const BUBBLE_R = 21;
const COLS = 7;
const CANNON_X = BOARD_W / 2;
const CANNON_Y = BOARD_H - 36;

const BUBBLE_TYPES = [
  { color: '#FF5A5F', emoji: '🍓' },
  { color: '#FFC800', emoji: '🍋' },
  { color: '#10B981', emoji: '🍏' },
  { color: '#0EA5E9', emoji: '🫐' },
] as const;

interface BubbleNode {
  id: number;
  x: number;
  y: number;
  colorIdx: number;
}

interface FallingBubble {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  colorIdx: number;
  ttl: number;
}

interface PopSpark {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  ttl: number;
}

export const BubblePopGame: React.FC = () => {
  const router = useRouter();
  const { highScores, recordGameResult } = useBlinzo();

  const [bubbles, setBubbles] = useState<BubbleNode[]>([]);
  const [falling, setFalling] = useState<FallingBubble[]>([]);
  const [sparks, setSparks] = useState<PopSpark[]>([]);
  const [popRings, setPopRings] = useState<
    Array<{ id: number; x: number; y: number; color: string; ttl: number }>
  >([]);
  const [shotPos, setShotPos] = useState<{ x: number; y: number } | null>(null);
  const [aimTarget, setAimTarget] = useState<{ x: number; y: number } | null>(null);
  const [shooterColor, setShooterColor] = useState(0);
  const [nextColor, setNextColor] = useState(1);
  const [phase, setPhase] = useState(0);
  const [score, setScore] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const simRef = useRef({
    bubbles: [] as BubbleNode[],
    falling: [] as FallingBubble[],
    sparks: [] as PopSpark[],
    popRings: [] as Array<{ id: number; x: number; y: number; color: string; ttl: number }>,
    nextId: 1,
    score: 0,
    shooterColor: 0,
    nextColor: 1,
    phase: 0,
    shot: null as { x: number; y: number; vx: number; vy: number; colorIdx: number } | null,
    active: true,
  });
  const isAimingWebRef = useRef(false);
  const boardOriginRef = useRef({ x: 0, y: 0 });
  const rafRef = useRef<number | null>(null);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => () => stopLoop(), [stopLoop]);

  const handleBg = useCallback(() => {
    if (!overlay.visible) {
      simRef.current.active = false;
      stopLoop();
      setOverlay({ visible: true, mode: 'paused' });
    }
  }, [overlay.visible, stopLoop]);
  useAppStatePause(handleBg, !overlay.visible);

  const createInitialBubbles = useCallback((): BubbleNode[] => {
    const list: BubbleNode[] = [];
    let id = 1;
    const spacingX = BOARD_W / (COLS + 0.5);
    for (let row = 0; row < 4; row++) {
      const offset = row % 2 === 1 ? spacingX / 2 : 0;
      for (let col = 0; col < COLS; col++) {
        const x = spacingX * 0.6 + col * spacingX + offset;
        if (x > BOARD_W - BUBBLE_R) continue;
        list.push({
          id: id++,
          x,
          y: 36 + row * (BUBBLE_R * 1.82),
          colorIdx: (row + col) % BUBBLE_TYPES.length,
        });
      }
    }
    return list;
  }, []);

  const startFluidLoop = useCallback(() => {
    stopLoop();
    const tick = () => {
      const s = simRef.current;
      if (!s.active) return;

      s.phase += 0.08;
      setPhase(s.phase);

      // Update active shot
      if (s.shot) {
        s.shot.x += s.shot.vx;
        s.shot.y += s.shot.vy;

        if (s.shot.x < BUBBLE_R) {
          s.shot.x = BUBBLE_R;
          s.shot.vx = Math.abs(s.shot.vx);
        } else if (s.shot.x > BOARD_W - BUBBLE_R) {
          s.shot.x = BOARD_W - BUBBLE_R;
          s.shot.vx = -Math.abs(s.shot.vx);
        }

        let collided = s.shot.y <= BUBBLE_R + 10;
        if (!collided) {
          for (const b of s.bubbles) {
            const dx = b.x - s.shot.x;
            const dy = b.y - s.shot.y;
            if (dx * dx + dy * dy <= (BUBBLE_R * 1.95) * (BUBBLE_R * 1.95)) {
              collided = true;
              break;
            }
          }
        }

        if (collided) {
          const newId = s.nextId++;
          const snapped: BubbleNode = {
            id: newId,
            x: s.shot.x,
            y: Math.max(BUBBLE_R + 10, s.shot.y),
            colorIdx: s.shot.colorIdx,
          };
          const afterSnap = [...s.bubbles, snapped];
          s.bubbles = popMatchesAndFloating(afterSnap, newId, snapped.colorIdx);
          s.shot = null;
          setShotPos(null);
          setBubbles([...s.bubbles]);

          s.shooterColor = s.nextColor;
          const upcoming = Math.floor(Math.random() * BUBBLE_TYPES.length);
          s.nextColor = upcoming;
          setShooterColor(s.shooterColor);
          setNextColor(upcoming);

          if (s.bubbles.length === 0) {
            s.active = false;
            stopLoop();
            setShowConfetti(true);
            AudioService.playEffect('victory');
            const coinsEarned = Math.max(15, Math.floor(s.score / 10));
            recordGameResult({
              gameId: 'bubblePop',
              score: s.score,
              coinsEarned,
              won: true,
            });
            setOverlay({ visible: true, mode: 'victory', coinsEarned });
            return;
          }

          if (s.bubbles.some((b) => b.y > BOARD_H - 92)) {
            s.active = false;
            stopLoop();
            AudioService.playEffect('gameover');
            const coinsEarned = Math.max(5, Math.floor(s.score / 20));
            recordGameResult({
              gameId: 'bubblePop',
              score: s.score,
              coinsEarned,
              won: false,
            });
            setOverlay({ visible: true, mode: 'gameover', coinsEarned });
            return;
          }
        } else {
          setShotPos({ x: s.shot.x, y: s.shot.y });
        }
      }

      // Animate fluid falling bubbles, pop sparks & expanding rings
      if (s.falling.length > 0) {
        s.falling = s.falling
          .map((fb) => ({
            ...fb,
            x: fb.x + fb.vx,
            y: fb.y + fb.vy,
            vy: fb.vy + 0.3,
            ttl: fb.ttl - 1,
          }))
          .filter((fb) => fb.y < BOARD_H + 30 && fb.ttl > 0);
        setFalling([...s.falling]);
      }

      if (s.sparks.length > 0) {
        s.sparks = s.sparks
          .map((sp) => ({
            ...sp,
            x: sp.x + sp.vx,
            y: sp.y + sp.vy,
            vy: sp.vy + 0.14,
            ttl: sp.ttl - 1,
          }))
          .filter((sp) => sp.ttl > 0);
        setSparks([...s.sparks]);
      }

      if (s.popRings.length > 0) {
        s.popRings = s.popRings
          .map((rg) => ({ ...rg, ttl: rg.ttl - 1 }))
          .filter((rg) => rg.ttl > 0);
        setPopRings([...s.popRings]);
      }

      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [recordGameResult, stopLoop]);

  const popMatchesAndFloating = (
    all: BubbleNode[],
    startId: number,
    colorIdx: number
  ): BubbleNode[] => {
    const start = all.find((b) => b.id === startId);
    if (!start) return all;

    const visited = new Set<number>([startId]);
    const queue = [start];
    const threshold = BUBBLE_R * 2.45;

    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (const other of all) {
        if (visited.has(other.id) || other.colorIdx !== colorIdx) continue;
        const dx = other.x - curr.x;
        const dy = other.y - curr.y;
        if (dx * dx + dy * dy <= threshold * threshold) {
          visited.add(other.id);
          queue.push(other);
        }
      }
    }

    if (visited.size < 3) return all;

    const s = simRef.current;
    AudioService.playEffect('pop');

    const poppedNodes = all.filter((b) => visited.has(b.id));
    for (const node of poppedNodes) {
      const col = BUBBLE_TYPES[node.colorIdx].color;
      s.popRings.push({ id: s.nextId++, x: node.x, y: node.y, color: col, ttl: 16 });
      for (let k = 0; k < 4; k++) {
        const ang = (k / 4) * Math.PI * 2 + Math.random() * 0.6;
        s.sparks.push({
          id: s.nextId++,
          x: node.x,
          y: node.y,
          vx: Math.cos(ang) * 2.6,
          vy: Math.sin(ang) * 2.6 - 0.8,
          color: col,
          ttl: 18,
        });
      }
    }

    let remaining = all.filter((b) => !visited.has(b.id));
    let points = visited.size * 15;

    // Fluid drop for floating bubbles disconnected from ceiling
    const anchored = new Set<number>();
    const anchorQueue: BubbleNode[] = [];
    for (const b of remaining) {
      if (b.y <= BUBBLE_R * 2.35) {
        anchored.add(b.id);
        anchorQueue.push(b);
      }
    }
    while (anchorQueue.length > 0) {
      const curr = anchorQueue.shift()!;
      for (const other of remaining) {
        if (anchored.has(other.id)) continue;
        const dx = other.x - curr.x;
        const dy = other.y - curr.y;
        if (dx * dx + dy * dy <= threshold * threshold) {
          anchored.add(other.id);
          anchorQueue.push(other);
        }
      }
    }

    const detached = remaining.filter((b) => !anchored.has(b.id));
    if (detached.length > 0) {
      points += detached.length * 20;
      for (const d of detached) {
        s.falling.push({
          id: d.id + 50000,
          x: d.x,
          y: d.y,
          vx: (Math.random() - 0.5) * 2,
          vy: -1.2,
          colorIdx: d.colorIdx,
          ttl: 34,
        });
      }
      remaining = remaining.filter((b) => anchored.has(b.id));
    }

    s.score += points;
    setScore(s.score);
    return remaining;
  };

  const resetGame = useCallback(
    (showIntro = false) => {
      stopLoop();
      const initial = createInitialBubbles();
      const col1 = Math.floor(Math.random() * BUBBLE_TYPES.length);
      const col2 = Math.floor(Math.random() * BUBBLE_TYPES.length);
      simRef.current = {
        bubbles: initial,
        falling: [],
        sparks: [],
        popRings: [],
        nextId: initial.length + 1,
        score: 0,
        shooterColor: col1,
        nextColor: col2,
        phase: 0,
        shot: null,
        active: !showIntro,
      };
      setBubbles(initial);
      setFalling([]);
      setSparks([]);
      setPopRings([]);
      setShotPos(null);
      setAimTarget(null);
      setShooterColor(col1);
      setNextColor(col2);
      setScore(0);
      setShowConfetti(false);
      setOverlay({ visible: showIntro, mode: 'intro' });
      if (!showIntro) startFluidLoop();
    },
    [createInitialBubbles, startFluidLoop, stopLoop]
  );

  useEffect(() => {
    resetGame(true);
  }, [resetGame]);

  const computeAimEnd = (lx: number, ly: number) => {
    const dx = lx - CANNON_X;
    const dy = Math.min(-45, ly - CANNON_Y);
    const len = Math.sqrt(dx * dx + dy * dy);
    return {
      ux: dx / len,
      uy: dy / len,
      endX: CANNON_X + (dx / len) * 165,
      endY: CANNON_Y + (dy / len) * 165,
    };
  };

  const fireAt = (lx: number, ly: number) => {
    const s = simRef.current;
    setAimTarget(null);
    if (s.shot || overlay.visible) return;
    const { ux, uy } = computeAimEnd(lx, ly);
    const speed = 12;

    s.shot = {
      x: CANNON_X,
      y: CANNON_Y,
      vx: ux * speed,
      vy: uy * speed,
      colorIdx: s.shooterColor,
    };
    AudioService.playEffect('tap');
  };

  const handleTouchGrant = (e: GestureResponderEvent) => {
    if (simRef.current.shot || overlay.visible) return;
    const { pageX, pageY, locationX, locationY } = e.nativeEvent;
    if (typeof locationX === 'number' && typeof locationY === 'number') {
      boardOriginRef.current = { x: pageX - locationX, y: pageY - locationY };
    }
    const { endX, endY } = computeAimEnd(
      pageX - boardOriginRef.current.x,
      pageY - boardOriginRef.current.y
    );
    setAimTarget({ x: endX, y: endY });
  };

  const handleTouchMove = (e: GestureResponderEvent) => {
    if (simRef.current.shot || overlay.visible) return;
    const lx = e.nativeEvent.pageX - boardOriginRef.current.x;
    const ly = e.nativeEvent.pageY - boardOriginRef.current.y;
    const { endX, endY } = computeAimEnd(lx, ly);
    setAimTarget({ x: endX, y: endY });
  };

  const handleShoot = (e: GestureResponderEvent) => {
    const lx = e.nativeEvent.pageX - boardOriginRef.current.x;
    const ly = e.nativeEvent.pageY - boardOriginRef.current.y;
    fireAt(lx, ly);
  };

  const aimProps =
    Platform.OS === 'web'
      ? {
          onPointerDown: (e: {
            clientX: number;
            clientY: number;
            currentTarget: { getBoundingClientRect: () => { left: number; top: number } };
          }) => {
            if (simRef.current.shot || overlay.visible) return;
            isAimingWebRef.current = true;
            const rect = e.currentTarget.getBoundingClientRect();
            const { endX, endY } = computeAimEnd(e.clientX - rect.left, e.clientY - rect.top);
            setAimTarget({ x: endX, y: endY });
          },
          onPointerMove: (e: {
            clientX: number;
            clientY: number;
            currentTarget: { getBoundingClientRect: () => { left: number; top: number } };
          }) => {
            if (!isAimingWebRef.current || simRef.current.shot || overlay.visible) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const { endX, endY } = computeAimEnd(e.clientX - rect.left, e.clientY - rect.top);
            setAimTarget({ x: endX, y: endY });
          },
          onPointerUp: (e: {
            clientX: number;
            clientY: number;
            currentTarget: { getBoundingClientRect: () => { left: number; top: number } };
          }) => {
            if (!isAimingWebRef.current) return;
            isAimingWebRef.current = false;
            const rect = e.currentTarget.getBoundingClientRect();
            fireAt(e.clientX - rect.left, e.clientY - rect.top);
          },
        }
      : {
          collapsable: false,
          pointerEvents: 'box-only' as const,
          onStartShouldSetResponder: () => true,
          onStartShouldSetResponderCapture: () => true,
          onMoveShouldSetResponder: () => true,
          onMoveShouldSetResponderCapture: () => true,
          onResponderTerminationRequest: () => false,
          onResponderGrant: handleTouchGrant,
          onResponderMove: handleTouchMove,
          onResponderRelease: handleShoot,
          onResponderTerminate: () => setAimTarget(null),
        };

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Bubble Pop"
          levelLabel={`BEST ${Math.max(highScores.bubblePop, score)}`}
          score={score}
          accentColor={Colors.mintDark}
          onPause={() => {
            simRef.current.active = false;
            stopLoop();
            setOverlay({ visible: true, mode: 'paused' });
          }}
          onRestart={() => resetGame(false)}
        />

        <Text style={styles.tipText}>
          Aim & shoot matching 🍓🍋🍏🫐 emoji bubbles to pop clusters!
        </Text>

        <View style={styles.boardWrap}>
          <View style={[styles.board, Shadows.floating]} {...(aimProps as Record<string, unknown>)}>
            <ConfettiBurst active={showConfetti} />

            {/* Fluid SVG layer: danger line, aim line, pop rings, sparks */}
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Svg width={BOARD_W} height={BOARD_H}>
                <Line
                  x1={0}
                  y1={BOARD_H - 74}
                  x2={BOARD_W}
                  y2={BOARD_H - 74}
                  stroke={Colors.coral}
                  strokeWidth={2}
                  strokeDasharray="6 5"
                />

                {/* Ricochet Wall-Bounce Aim Trajectory Preview */}
                {aimTarget && !shotPos ? (() => {
                  const dx = aimTarget.x - CANNON_X;
                  const dy = aimTarget.y - CANNON_Y;
                  const len = Math.max(1e-4, Math.hypot(dx, dy));
                  const ux = dx / len;
                  const uy = dy / len;
                  let wallT = Infinity;
                  if (ux < -0.01) wallT = Math.min(wallT, (BUBBLE_R - CANNON_X) / ux);
                  if (ux > 0.01) wallT = Math.min(wallT, (BOARD_W - BUBBLE_R - CANNON_X) / ux);
                  const maxLen = Math.min(340, wallT);
                  const bounceX = CANNON_X + ux * maxLen;
                  const bounceY = CANNON_Y + uy * maxLen;
                  const hasBounce = wallT < 340 && bounceY > BUBBLE_R + 10;
                  const tailLen = hasBounce ? 130 : 0;
                  const end2X = hasBounce ? bounceX - ux * tailLen : bounceX;
                  const end2Y = hasBounce ? bounceY + uy * tailLen : bounceY;
                  return (
                    <>
                      <Line
                        x1={CANNON_X}
                        y1={CANNON_Y}
                        x2={bounceX}
                        y2={bounceY}
                        stroke={BUBBLE_TYPES[shooterColor].color}
                        strokeWidth={3.5}
                        strokeDasharray="6 6"
                        strokeLinecap="round"
                      />
                      {hasBounce ? (
                        <Line
                          x1={bounceX}
                          y1={bounceY}
                          x2={Math.max(BUBBLE_R, Math.min(BOARD_W - BUBBLE_R, end2X))}
                          y2={Math.max(BUBBLE_R, end2Y)}
                          stroke={BUBBLE_TYPES[shooterColor].color}
                          strokeWidth={2.5}
                          strokeDasharray="5 7"
                          opacity={0.72}
                          strokeLinecap="round"
                        />
                      ) : null}
                    </>
                  );
                })() : null}

                {popRings.map((rg) => (
                  <Circle
                    key={rg.id}
                    cx={rg.x}
                    cy={rg.y}
                    r={BUBBLE_R + (16 - rg.ttl) * 1.8}
                    stroke={rg.color}
                    strokeWidth={3}
                    fill="none"
                    opacity={rg.ttl / 16}
                  />
                ))}

                {sparks.slice(-24).map((sp) => (
                  <Circle
                    key={sp.id}
                    cx={sp.x}
                    cy={sp.y}
                    r={4}
                    fill={sp.color}
                    opacity={sp.ttl / 18}
                  />
                ))}
              </Svg>
            </View>

            {/* Floating Glossy Emoji Bubbles */}
            {bubbles.map((b) => {
              const spec = BUBBLE_TYPES[b.colorIdx];
              const bobY = Math.sin(phase + b.id * 0.7) * 1.6;
              return (
                <View
                  key={b.id}
                  pointerEvents="none"
                  style={[
                    styles.bubbleOrb,
                    {
                      left: b.x - BUBBLE_R,
                      top: b.y - BUBBLE_R + bobY,
                      backgroundColor: spec.color,
                    },
                  ]}
                >
                  <View style={styles.orbGloss} />
                  <Text style={styles.orbEmoji}>{spec.emoji}</Text>
                </View>
              );
            })}

            {/* Fluid Detached Falling Bubbles */}
            {falling.map((fb) => {
              const spec = BUBBLE_TYPES[fb.colorIdx];
              return (
                <View
                  key={fb.id}
                  pointerEvents="none"
                  style={[
                    styles.bubbleOrb,
                    {
                      left: fb.x - BUBBLE_R,
                      top: fb.y - BUBBLE_R,
                      backgroundColor: spec.color,
                      opacity: fb.ttl / 34,
                    },
                  ]}
                >
                  <Text style={styles.orbEmoji}>{spec.emoji}</Text>
                </View>
              );
            })}

            {/* Active Shot Bubble */}
            {shotPos ? (
              <View
                pointerEvents="none"
                style={[
                  styles.bubbleOrb,
                  {
                    left: shotPos.x - BUBBLE_R,
                    top: shotPos.y - BUBBLE_R,
                    backgroundColor: BUBBLE_TYPES[simRef.current.shot?.colorIdx ?? shooterColor].color,
                  },
                ]}
              >
                <View style={styles.orbGloss} />
                <Text style={styles.orbEmoji}>
                  {BUBBLE_TYPES[simRef.current.shot?.colorIdx ?? shooterColor].emoji}
                </Text>
              </View>
            ) : null}

            {/* Cannon Bubble */}
            <View
              pointerEvents="none"
              style={[
                styles.bubbleOrb,
                styles.cannonOrb,
                {
                  left: CANNON_X - BUBBLE_R,
                  top: CANNON_Y - BUBBLE_R,
                  backgroundColor: BUBBLE_TYPES[shooterColor].color,
                },
              ]}
            >
              <View style={styles.orbGloss} />
              <Text style={styles.orbEmoji}>{BUBBLE_TYPES[shooterColor].emoji}</Text>
            </View>

            {/* Next Bubble Preview */}
            <View
              pointerEvents="none"
              style={[
                styles.nextOrb,
                {
                  left: CANNON_X + 38,
                  top: CANNON_Y - 12,
                  backgroundColor: BUBBLE_TYPES[nextColor].color,
                },
              ]}
            >
              <Text style={styles.nextEmoji}>{BUBBLE_TYPES[nextColor].emoji}</Text>
            </View>
          </View>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={
            overlay.mode === 'intro'
              ? 'Bubble Pop Chain'
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : overlay.mode === 'victory'
                  ? 'Board Cleared!'
                  : 'Bubbles Overflowed!'
          }
          subtitle={
            overlay.mode === 'intro'
              ? '1. Touch & drag to aim the dotted line.\n2. Release to shoot & bounce off walls.\n3. Match 3+ 🍓🍋🍏🫐 bubbles to pop & drop clusters!'
              : overlay.mode === 'paused'
                ? 'Ready to pop more bubbles?'
                : overlay.mode === 'victory'
                  ? 'Awesome aim! You cleared every bubble!'
                  : `Nice try! You scored ${score} points.`
          }
          score={overlay.mode === 'victory' || overlay.mode === 'gameover' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          stars={overlay.mode === 'victory' ? 3 : undefined}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Start Popping'
              : overlay.mode === 'paused'
                ? 'Resume'
                : 'Play Again'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro' || overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
              simRef.current.active = true;
              startFluidLoop();
            } else {
              resetGame(false);
            }
          }}
          secondaryLabel={overlay.mode === 'paused' ? 'Restart' : undefined}
          onSecondary={overlay.mode === 'paused' ? () => resetGame(false) : undefined}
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
    marginBottom: Spacing.sm,
  },
  boardWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: Spacing.lg,
  },
  board: {
    width: BOARD_W,
    height: BOARD_H,
    backgroundColor: '#FFFFFF',
    borderRadius: Radii.xl,
    borderWidth: 2.5,
    borderColor: Colors.borderSubtle,
    overflow: 'hidden',
  },
  bubbleOrb: {
    position: 'absolute',
    width: BUBBLE_R * 2,
    height: BUBBLE_R * 2,
    borderRadius: BUBBLE_R,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    borderBottomWidth: 4,
    borderBottomColor: 'rgba(15, 23, 42, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  cannonOrb: {
    borderWidth: 3,
    borderColor: '#14213D',
  },
  orbGloss: {
    position: 'absolute',
    top: 3,
    left: 7,
    right: 7,
    height: 7,
    borderRadius: 99,
    backgroundColor: 'rgba(255, 255, 255, 0.45)',
  },
  orbEmoji: {
    fontSize: 21,
  },
  nextOrb: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#94A3B8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextEmoji: {
    fontSize: 14,
  },
});
