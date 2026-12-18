import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  GestureResponderEvent,
  LayoutChangeEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient as SvgLinearGradient,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Spacing, Typography } from '@/theme';

interface BarrierRow {
  id: number;
  y: number;
  gapRatio: number; // 0..1 normalized center of gap inside lane
  gapWidthRatio: number;
  h: number;
  passed: boolean;
  starRatio: number | null;
  starCollectedP1: boolean;
  starCollectedP2: boolean;
}

const PLAYER_R = 14;

export const BarrierDashGame: React.FC = () => {
  const router = useRouter();
  const { recordGameResult, selectedPlayMode, selectedDifficulty } = useBlinzo();
  const initialMode: '1p' | '2p' = selectedPlayMode === 'friend' ? '2p' : '1p';
  const startScrollSpeed =
    selectedDifficulty === 'easy' ? 165 : selectedDifficulty === 'hard' ? 275 : 210;

  const [mode, setMode] = useState<'1p' | '2p'>(initialMode);
  const modeRef = useRef<'1p' | '2p'>(initialMode);

  const [size, setSize] = useState({ w: 360, h: 540 });
  const sizeRef = useRef({ w: 360, h: 540 });

  const [score, setScore] = useState(0);
  const [speedMult, setSpeedMult] = useState(1);
  const [showConfetti, setShowConfetti] = useState(false);
  const [renderFrame, setRenderFrame] = useState<{
    p1X: number;
    p2X: number;
    barriers: BarrierRow[];
    gridOffset: number;
  }>({
    p1X: 180,
    p2X: 270,
    barriers: [],
    gridOffset: 0,
  });

  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    title?: string;
    subtitle?: string;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const simRef = useRef({
    playing: false,
    p1X: 180,
    p2X: 270,
    barriers: [] as BarrierRow[],
    scrollSpeed: 210,
    gridOffset: 0,
    spawnDist: 0,
    nextId: 1,
    score: 0,
    stars: 0,
    lastScoreUi: -1,
    lastSpeedUi: -1,
    lastTime: 0,
  });

  const keysRef = useRef<Record<string, boolean>>({});
  const pointerDownRef = useRef(false);
  const rafRef = useRef<number | null>(null);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => () => stopLoop(), [stopLoop]);

  const handleBackgroundPause = useCallback(() => {
    if (simRef.current.playing) {
      simRef.current.playing = false;
      setOverlay({ visible: true, mode: 'paused' });
    }
  }, []);
  useAppStatePause(handleBackgroundPause, !overlay.visible);

  const resetGame = useCallback((targetMode: '1p' | '2p' = modeRef.current, showIntro = false) => {
    modeRef.current = targetMode;
    setMode(targetMode);
    const { w } = sizeRef.current;
    const p1Start = targetMode === '1p' ? w / 2 : w * 0.25;
    const p2Start = w * 0.75;

    simRef.current = {
      playing: !showIntro,
      p1X: p1Start,
      p2X: p2Start,
      barriers: [],
      scrollSpeed: startScrollSpeed,
      gridOffset: 0,
      spawnDist: 170,
      nextId: 1,
      score: 0,
      stars: 0,
      lastScoreUi: -1,
      lastSpeedUi: -1,
      lastTime: 0,
    };
    setScore(0);
    setSpeedMult(1);
    setShowConfetti(false);
    setRenderFrame({ p1X: p1Start, p2X: p2Start, barriers: [], gridOffset: 0 });
    setOverlay({ visible: showIntro, mode: 'intro' });
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onDown = (e: KeyboardEvent) => {
      keysRef.current[e.key.toLowerCase()] = true;
    };
    const onUp = (e: KeyboardEvent) => {
      keysRef.current[e.key.toLowerCase()] = false;
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, []);

  useEffect(() => {
    const tick = (now: number) => {
      const s = simRef.current;
      const { w, h } = sizeRef.current;
      const curMode = modeRef.current;
      const playerY = h - 68;

      if (s.playing) {
        if (s.lastTime === 0) s.lastTime = now;
        const dt = Math.min(0.05, (now - s.lastTime) / 1000);
        s.lastTime = now;

        // Keyboard steering
        const keySpeed = 360 * dt;
        if (curMode === '1p') {
          if (keysRef.current['a'] || keysRef.current['arrowleft']) s.p1X -= keySpeed;
          if (keysRef.current['d'] || keysRef.current['arrowright']) s.p1X += keySpeed;
          s.p1X = Math.max(PLAYER_R + 12, Math.min(w - PLAYER_R - 12, s.p1X));
        } else {
          if (keysRef.current['a']) s.p1X -= keySpeed;
          if (keysRef.current['d']) s.p1X += keySpeed;
          if (keysRef.current['arrowleft']) s.p2X -= keySpeed;
          if (keysRef.current['arrowright']) s.p2X += keySpeed;
          const mid = w / 2;
          s.p1X = Math.max(PLAYER_R + 10, Math.min(mid - PLAYER_R - 10, s.p1X));
          s.p2X = Math.max(mid + PLAYER_R + 10, Math.min(w - PLAYER_R - 10, s.p2X));
        }

        // Smooth scroll speed ramp
        s.scrollSpeed = Math.min(440, s.scrollSpeed + dt * 7.5);
        const dy = s.scrollSpeed * dt;
        s.gridOffset = (s.gridOffset + dy) % 48;
        s.spawnDist += dy;

        if (s.spawnDist >= 175) {
          s.spawnDist = 0;
          const gapW = Math.max(0.24, 0.34 - (s.scrollSpeed - 210) * 0.0003);
          const gapCenter = gapW * 0.55 + Math.random() * (1 - gapW * 1.1);
          s.barriers.push({
            id: s.nextId++,
            y: -26,
            gapRatio: gapCenter,
            gapWidthRatio: gapW,
            h: 22,
            passed: false,
            starRatio: Math.random() < 0.7 ? gapCenter : null,
            starCollectedP1: false,
            starCollectedP2: false,
          });
        }

        // Advance barriers
        for (const b of s.barriers) {
          b.y += dy;
          if (!b.passed && b.y > playerY + PLAYER_R) {
            b.passed = true;
            s.score += 10;
            AudioService.playEffect('tap');
          }
        }
        s.barriers = s.barriers.filter((b) => b.y < h + 40);

        // Collision & Star Check helper per lane
        const checkLane = (
          laneLeft: number,
          laneW: number,
          px: number,
          isP2: boolean
        ): boolean => {
          for (const b of s.barriers) {
            const gapCenterX = laneLeft + b.gapRatio * laneW;
            const gapHalfW = (b.gapWidthRatio * laneW) / 2;
            const gapLeft = gapCenterX - gapHalfW;
            const gapRight = gapCenterX + gapHalfW;

            // Star collection
            if (b.starRatio !== null) {
              const collected = isP2 ? b.starCollectedP2 : b.starCollectedP1;
              if (!collected) {
                const sx = laneLeft + b.starRatio * laneW;
                const sy = b.y + b.h / 2;
                if (Math.hypot(px - sx, playerY - sy) < PLAYER_R + 12) {
                  if (isP2) b.starCollectedP2 = true;
                  else b.starCollectedP1 = true;
                  s.stars += 1;
                  s.score += 20;
                  AudioService.playEffect('coin');
                }
              }
            }

            // Barrier hit check
            if (playerY + PLAYER_R - 3 > b.y && playerY - PLAYER_R + 3 < b.y + b.h) {
              if (px - PLAYER_R + 3 < gapLeft || px + PLAYER_R - 3 > gapRight) {
                return true;
              }
            }
          }
          return false;
        };

        const p1Hit =
          curMode === '1p'
            ? checkLane(0, w, s.p1X, false)
            : checkLane(0, w / 2, s.p1X, false);
        const p2Hit = curMode === '2p' ? checkLane(w / 2, w / 2, s.p2X, true) : false;

        if (s.score !== s.lastScoreUi) {
          s.lastScoreUi = s.score;
          setScore(s.score);
        }
        const nextSpeedUi = Math.round((s.scrollSpeed / 210) * 10) / 10;
        if (nextSpeedUi !== s.lastSpeedUi) {
          s.lastSpeedUi = nextSpeedUi;
          setSpeedMult(nextSpeedUi);
        }
        setRenderFrame({
          p1X: s.p1X,
          p2X: s.p2X,
          barriers: s.barriers.map((b) => ({ ...b })),
          gridOffset: s.gridOffset,
        });

        if (p1Hit || p2Hit) {
          s.playing = false;
          if (curMode === '1p') {
            AudioService.playEffect('gameover');
            const coins = Math.max(2, Math.floor(s.score / 25));
            recordGameResult({
              gameId: 'barrierDash',
              score: s.score,
              coinsEarned: coins,
              won: s.score >= 150,
            });
            setOverlay({
              visible: true,
              mode: 'gameover',
              title: 'Barrier Hit!',
              subtitle: `You dodged your way to ${s.score} points!`,
              coinsEarned: coins,
            });
          } else {
            const winner = p1Hit && p2Hit ? 'Draw!' : p1Hit ? 'Player 2 Wins!' : 'Player 1 Wins!';
            setShowConfetti(true);
            AudioService.playEffect('victory');
            recordGameResult({
              gameId: 'barrierDash',
              score: s.score + 80,
              coinsEarned: 30,
              won: true,
            });
            setOverlay({
              visible: true,
              mode: 'victory',
              title: winner,
              subtitle: `Combined Barrier Blitz score: ${s.score} pts`,
              coinsEarned: 30,
            });
          }
        }
      } else {
        s.lastTime = 0;
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return stopLoop;
  }, [recordGameResult, stopLoop]);

  const steerAtPoint = (x: number) => {
    const s = simRef.current;
    if (!s.playing) return;
    const { w } = sizeRef.current;
    if (modeRef.current === '1p') {
      s.p1X = Math.max(PLAYER_R + 12, Math.min(w - PLAYER_R - 12, x));
    } else {
      const mid = w / 2;
      if (x < mid) {
        s.p1X = Math.max(PLAYER_R + 10, Math.min(mid - PLAYER_R - 10, x));
      } else {
        s.p2X = Math.max(mid + PLAYER_R + 10, Math.min(w - PLAYER_R - 10, x));
      }
    }
  };

  const handleTouch = (e: GestureResponderEvent) => {
    const touches = e.nativeEvent.touches?.length
      ? e.nativeEvent.touches
      : [e.nativeEvent];
    for (const t of touches) {
      steerAtPoint(t.locationX);
    }
  };

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 100 && height > 200) {
      sizeRef.current = { w: width, h: height };
      setSize({ w: width, h: height });
      if (!simRef.current.playing && simRef.current.score === 0) {
        simRef.current.p1X = modeRef.current === '1p' ? width / 2 : width * 0.25;
        simRef.current.p2X = width * 0.75;
        setRenderFrame((prev) => ({
          ...prev,
          p1X: simRef.current.p1X,
          p2X: simRef.current.p2X,
        }));
      }
    }
  };

  const playerY = size.h - 68;
  const renderLaneBarriers = (laneLeft: number, laneW: number, isP2: boolean) =>
    renderFrame.barriers.map((b) => {
      const gapCenterX = laneLeft + b.gapRatio * laneW;
      const gapHalfW = (b.gapWidthRatio * laneW) / 2;
      const leftW = Math.max(0, gapCenterX - gapHalfW - laneLeft);
      const rightX = gapCenterX + gapHalfW;
      const rightW = Math.max(0, laneLeft + laneW - rightX);
      const starCollected = isP2 ? b.starCollectedP2 : b.starCollectedP1;

      return (
        <React.Fragment key={`${isP2 ? 'p2' : 'p1'}-${b.id}`}>
          {leftW > 2 ? (
            <Rect
              x={laneLeft + 4}
              y={b.y}
              width={Math.max(0, leftW - 4)}
              height={b.h}
              rx={7}
              fill={isP2 ? '#FB7185' : '#F97316'}
              stroke="#FFFFFF"
              strokeWidth={1.5}
            />
          ) : null}
          {rightW > 2 ? (
            <Rect
              x={rightX}
              y={b.y}
              width={Math.max(0, rightW - 4)}
              height={b.h}
              rx={7}
              fill={isP2 ? '#FB7185' : '#F97316'}
              stroke="#FFFFFF"
              strokeWidth={1.5}
            />
          ) : null}
          {b.starRatio !== null && !starCollected ? (
            <Circle
              cx={laneLeft + b.starRatio * laneW}
              cy={b.y + b.h / 2}
              r={8}
              fill="#FACC15"
              stroke="#FFFBEB"
              strokeWidth={2}
            />
          ) : null}
        </React.Fragment>
      );
    });

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Barrier Blitz"
          levelLabel={`${speedMult.toFixed(1)}x SPEED`}
          score={score}
          accentColor={Colors.electricBlue}
          onPause={() => {
            simRef.current.playing = false;
            setOverlay({ visible: true, mode: 'paused' });
          }}
          onRestart={() => resetGame(mode, false)}
        />

        {/* Mode Toggle: 1 Player vs 2 Players */}
        <View style={styles.modeRow}>
          <Pressable
            onPress={() => resetGame('1p', false)}
            style={[styles.modeBtn, mode === '1p' && styles.modeActive]}
          >
            <Text style={[styles.modeText, mode === '1p' && styles.modeTextActive]}>
              1 Player
            </Text>
          </Pressable>
          <Pressable
            onPress={() => resetGame('2p', false)}
            style={[styles.modeBtn, mode === '2p' && styles.modeActive]}
          >
            <Text style={[styles.modeText, mode === '2p' && styles.modeTextActive]}>
              2 Players
            </Text>
          </Pressable>
        </View>

        {/* Full-screen Smooth-Scrolling Arena */}
        <View
          style={styles.fullArena}
          onLayout={onLayout}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={handleTouch}
          onResponderMove={handleTouch}
          {...(Platform.OS === 'web'
            ? ({
                onPointerDown: (e: { nativeEvent: { offsetX: number } }) => {
                  pointerDownRef.current = true;
                  steerAtPoint(e.nativeEvent.offsetX);
                },
                onPointerMove: (e: { nativeEvent: { offsetX: number } }) => {
                  if (!pointerDownRef.current) return;
                  steerAtPoint(e.nativeEvent.offsetX);
                },
                onPointerUp: () => {
                  pointerDownRef.current = false;
                },
              } as Record<string, unknown>)
            : {})}
        >
          <ConfettiBurst active={showConfetti} />
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Svg width={size.w} height={size.h}>
              <Defs>
                <SvgLinearGradient id="roadGrad" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0%" stopColor="#0F172A" />
                  <Stop offset="100%" stopColor="#1E293B" />
                </SvgLinearGradient>
                <RadialGradient id="p1Craft" cx="35%" cy="30%" r="70%">
                  <Stop offset="0%" stopColor="#BAE6FD" />
                  <Stop offset="60%" stopColor="#2563EB" />
                  <Stop offset="100%" stopColor="#1E3A8A" />
                </RadialGradient>
                <RadialGradient id="p2Craft" cx="35%" cy="30%" r="70%">
                  <Stop offset="0%" stopColor="#FECDD3" />
                  <Stop offset="60%" stopColor="#F43F5E" />
                  <Stop offset="100%" stopColor="#881337" />
                </RadialGradient>
              </Defs>

              <Rect x={0} y={0} width={size.w} height={size.h} fill="url(#roadGrad)" />

              {/* Smooth-scrolling horizontal speed lines */}
              {Array.from({ length: Math.ceil(size.h / 48) + 2 }).map((_, i) => {
                const gy = i * 48 + renderFrame.gridOffset - 48;
                return (
                  <Line
                    key={i}
                    x1={0}
                    y1={gy}
                    x2={size.w}
                    y2={gy}
                    stroke="rgba(56, 189, 248, 0.14)"
                    strokeWidth={1.5}
                  />
                );
              })}

              {/* 2P Center Divider */}
              {mode === '2p' ? (
                <Line
                  x1={size.w / 2}
                  y1={0}
                  x2={size.w / 2}
                  y2={size.h}
                  stroke="#38BDF8"
                  strokeWidth={3}
                  strokeDasharray="10 8"
                />
              ) : null}

              {/* Scrolling Barriers */}
              {mode === '1p' ? (
                renderLaneBarriers(0, size.w, false)
              ) : (
                <>
                  {renderLaneBarriers(0, size.w / 2, false)}
                  {renderLaneBarriers(size.w / 2, size.w / 2, true)}
                </>
              )}

              {/* Player 1 Craft */}
              <Circle
                cx={renderFrame.p1X}
                cy={playerY}
                r={PLAYER_R}
                fill="url(#p1Craft)"
                stroke="#FFFFFF"
                strokeWidth={2.5}
              />

              {/* Player 2 Craft */}
              {mode === '2p' ? (
                <Circle
                  cx={renderFrame.p2X}
                  cy={playerY}
                  r={PLAYER_R}
                  fill="url(#p2Craft)"
                  stroke="#FFFFFF"
                  strokeWidth={2.5}
                />
              ) : null}
            </Svg>

            <View style={styles.hintPill}>
              <Text style={styles.hintText}>
                {mode === '1p'
                  ? 'Slide anywhere to dodge barriers!'
                  : 'P1 (Left) vs P2 (Right) — Slide to dodge!'}
              </Text>
            </View>
          </View>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          showDifficulty
          title={
            overlay.title ??
            (overlay.mode === 'intro' ? 'Barrier Blitz (1P / 2P)' : 'Game Paused')
          }
          subtitle={
            overlay.subtitle ??
            (overlay.mode === 'intro'
              ? 'Smooth-scrolling barrier dodge! Play Solo across the whole screen or switch to 2 Players for a side-by-side multi-touch survival race!'
              : 'Ready to jump back into the barrier gauntlet?')
          }
          score={overlay.mode === 'gameover' || overlay.mode === 'victory' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          stars={overlay.mode === 'victory' ? 3 : undefined}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Start Blitz'
              : overlay.mode === 'paused'
                ? 'Resume'
                : 'Play Again'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro' || overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
              simRef.current.playing = true;
            } else {
              resetGame(mode, false);
            }
          }}
          secondaryLabel={overlay.mode === 'paused' ? 'Restart' : undefined}
          onSecondary={overlay.mode === 'paused' ? () => resetGame(mode, false) : undefined}
          tertiaryLabel={overlay.mode !== 'intro' ? 'Back to Hub' : undefined}
          onTertiary={overlay.mode !== 'intro' ? () => router.back() : undefined}
        />
      </SafeAreaView>
    </UniverseBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  modeRow: {
    flexDirection: 'row',
    alignSelf: 'center',
    backgroundColor: Colors.surface,
    borderRadius: Radii.pill,
    padding: 4,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
    marginVertical: Spacing.xs,
  },
  modeBtn: {
    paddingHorizontal: 18,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  modeActive: {
    backgroundColor: Colors.electricBlue,
  },
  modeText: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  modeTextActive: {
    color: '#FFFFFF',
  },
  fullArena: {
    flex: 1,
    width: '100%',
  },
  hintPill: {
    position: 'absolute',
    bottom: 14,
    alignSelf: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.8)',
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  hintText: {
    ...Typography.caption,
    color: '#E0F2FE',
    fontSize: 11,
  },
});
