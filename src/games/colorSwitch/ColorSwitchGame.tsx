import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dimensions, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, G, Path, RadialGradient, Stop } from 'react-native-svg';
import { UniverseBackground } from '@/components';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

const STAGE_W = Math.min(Dimensions.get('window').width - 32, 360);
const STAGE_H = 460;
const BALL_R = 11;
const RING_R = 62;
const RING_STROKE = 14;

const SWITCH_COLORS = ['#06B6D4', '#FF5A5F', '#FFC800', '#10B981'] as const;

interface ColorRing {
  id: number;
  y: number;
  rotation: number; // degrees
  speed: number; // deg per frame
  starCollected: boolean;
  switcherY: number;
  switcherUsed: boolean;
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
  const rad = (deg: number) => ((deg - 90) * Math.PI) / 180;
  const x1 = cx + r * Math.cos(rad(endAngle));
  const y1 = cy + r * Math.sin(rad(endAngle));
  const x2 = cx + r * Math.cos(rad(startAngle));
  const y2 = cy + r * Math.sin(rad(startAngle));
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 0 ${x2} ${y2}`;
}

function getSegmentIndexAtAngle(worldDeg: number, ringRotation: number): number {
  const rel = (((worldDeg - ringRotation) % 360) + 360) % 360;
  return Math.floor(rel / 90) % 4;
}

export const ColorSwitchGame: React.FC = () => {
  const router = useRouter();
  const { highScores, recordGameResult } = useBlinzo();

  const [renderState, setRenderState] = useState<{
    ballY: number;
    ballColorIdx: number;
    cameraY: number;
    rings: ColorRing[];
    bursts: Array<{ id: number; y: number; color: string; ttl: number }>;
  }>({
    ballY: 360,
    ballColorIdx: 0,
    cameraY: 0,
    rings: [],
    bursts: [],
  });
  const [score, setScore] = useState(0);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const simRef = useRef({
    ballY: 360,
    vy: 0,
    ballColorIdx: 0,
    cameraY: 0,
    score: 0,
    rings: [] as ColorRing[],
    bursts: [] as Array<{ id: number; y: number; color: string; ttl: number }>,
    nextId: 1,
    playing: false,
  });
  const rafRef = useRef<number | null>(null);

  const buildInitialRings = useCallback((): ColorRing[] => {
    const list: ColorRing[] = [];
    for (let i = 0; i < 4; i++) {
      const y = 210 - i * 220;
      list.push({
        id: i + 1,
        y,
        rotation: (i * 45) % 360,
        speed: (i % 2 === 0 ? 1 : -1) * (1.8 + i * 0.2),
        starCollected: false,
        switcherY: y - 110,
        switcherUsed: false,
      });
    }
    return list;
  }, []);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const endGame = useCallback(() => {
    const s = simRef.current;
    s.playing = false;
    stopLoop();
    AudioService.playEffect('gameover');
    const coinsEarned = Math.max(5, s.score * 5);
    recordGameResult({
      gameId: 'colorSwitch',
      score: s.score,
      coinsEarned,
      won: s.score >= 5,
    });
    setOverlay({ visible: true, mode: 'gameover', coinsEarned });
  }, [recordGameResult, stopLoop]);

  const startLoop = useCallback(() => {
    stopLoop();
    const tick = () => {
      const s = simRef.current;
      if (!s.playing) return;

      // Gravity & movement
      s.vy += 0.3;
      s.ballY += s.vy;

      // Camera follows upward
      const screenY = s.ballY - s.cameraY;
      if (screenY < STAGE_H * 0.45) {
        s.cameraY = s.ballY - STAGE_H * 0.45;
      }

      // Fell below bottom
      if (s.ballY - s.cameraY > STAGE_H + BALL_R) {
        endGame();
        return;
      }

      // Update rings & check collisions
      for (const ring of s.rings) {
        ring.rotation = (ring.rotation + ring.speed + 360) % 360;

        // Star pickup at ring center
        if (!ring.starCollected && Math.abs(s.ballY - ring.y) < 18) {
          ring.starCollected = true;
          s.score += 1;
          setScore(s.score);
          s.bursts.push({ id: ring.id * 100 + s.score, y: ring.y, color: Colors.yellow, ttl: 14 });
          AudioService.playEffect('coin');
        }

        // Color switcher orb above ring
        if (!ring.switcherUsed && Math.abs(s.ballY - ring.switcherY) < 16) {
          ring.switcherUsed = true;
          s.ballColorIdx = (s.ballColorIdx + 1 + Math.floor(Math.random() * 3)) % 4;
          s.bursts.push({
            id: ring.id * 100 + 99,
            y: ring.switcherY,
            color: SWITCH_COLORS[s.ballColorIdx],
            ttl: 14,
          });
          AudioService.playEffect('select');
        }

        // Bottom arc (180 deg) and Top arc (0 deg)
        const distBottom = Math.abs(s.ballY - (ring.y + RING_R));
        const distTop = Math.abs(s.ballY - (ring.y - RING_R));
        const hitMargin = BALL_R + RING_STROKE / 2 - 3;

        if (distBottom <= hitMargin) {
          const seg = getSegmentIndexAtAngle(180, ring.rotation);
          if (seg !== s.ballColorIdx) {
            endGame();
            return;
          }
        } else if (distTop <= hitMargin) {
          const seg = getSegmentIndexAtAngle(0, ring.rotation);
          if (seg !== s.ballColorIdx) {
            endGame();
            return;
          }
        }
      }

      // Recycle rings below camera and spawn new ones above
      const highestRing = s.rings.reduce((min, r) => (r.y < min.y ? r : min), s.rings[0]);
      if (highestRing && highestRing.y - s.cameraY > -100) {
        const nextY = highestRing.y - 220;
        s.nextId += 1;
        s.rings.push({
          id: s.nextId,
          y: nextY,
          rotation: Math.floor(Math.random() * 360),
          speed: (s.nextId % 2 === 0 ? 1 : -1) * Math.min(3.8, 1.9 + s.score * 0.12),
          starCollected: false,
          switcherY: nextY - 110,
          switcherUsed: false,
        });
      }
      s.rings = s.rings.filter((r) => r.y - s.cameraY < STAGE_H + 140);

      s.bursts = s.bursts
        .map((b) => ({ ...b, ttl: b.ttl - 1 }))
        .filter((b) => b.ttl > 0);

      setRenderState({
        ballY: s.ballY,
        ballColorIdx: s.ballColorIdx,
        cameraY: s.cameraY,
        rings: s.rings.map((r) => ({ ...r })),
        bursts: [...s.bursts],
      });

      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [endGame, stopLoop]);

  useEffect(() => {
    return () => stopLoop();
  }, [stopLoop]);

  const handleBackgroundPause = useCallback(() => {
    if (simRef.current.playing) {
      simRef.current.playing = false;
      stopLoop();
      setOverlay({ visible: true, mode: 'paused' });
    }
  }, [stopLoop]);

  useAppStatePause(handleBackgroundPause, !overlay.visible);

  const resetGame = useCallback(
    (showIntro = false) => {
      stopLoop();
      const rings = buildInitialRings();
      simRef.current = {
        ballY: 360,
        vy: 0,
        ballColorIdx: 0,
        cameraY: 0,
        score: 0,
        rings,
        bursts: [],
        nextId: rings.length,
        playing: !showIntro,
      };
      setScore(0);
      setRenderState({
        ballY: 360,
        ballColorIdx: 0,
        cameraY: 0,
        rings,
        bursts: [],
      });
      setOverlay({ visible: showIntro, mode: 'intro' });
      if (!showIntro) startLoop();
    },
    [buildInitialRings, startLoop, stopLoop]
  );

  useEffect(() => {
    resetGame(true);
  }, [resetGame]);

  const handleHop = () => {
    if (overlay.visible || !simRef.current.playing) return;
    simRef.current.vy = -6.0;
    AudioService.playEffect('jump');
  };

  const cx = STAGE_W / 2;

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Color Switch"
          levelLabel={`BEST ${Math.max(highScores.colorSwitch, score)}`}
          score={score}
          accentColor={Colors.pink}
          onPause={() => {
            simRef.current.playing = false;
            stopLoop();
            setOverlay({ visible: true, mode: 'paused' });
          }}
          onRestart={() => resetGame(false)}
        />

        <Text style={styles.tipText}>Tap to bounce — only pass through your ball’s color!</Text>

        <View style={styles.stageWrap}>
          <Pressable onPress={handleHop} style={[styles.stage, Shadows.floating]}>
            <Svg width={STAGE_W} height={STAGE_H}>
              <Defs>
                {SWITCH_COLORS.map((col, idx) => (
                  <RadialGradient
                    key={col}
                    id={`ball3d-${idx}`}
                    cx="35%"
                    cy="30%"
                    r="68%"
                  >
                    <Stop offset="0%" stopColor="#FFFFFF" />
                    <Stop offset="32%" stopColor={col} />
                    <Stop offset="100%" stopColor="#0F172A" />
                  </RadialGradient>
                ))}
              </Defs>
              {renderState.rings.map((ring) => {
                const screenY = ring.y - renderState.cameraY;
                const switcherScreenY = ring.switcherY - renderState.cameraY;
                return (
                  <G key={ring.id}>
                    <G transform={`rotate(${ring.rotation}, ${cx}, ${screenY})`}>
                      {SWITCH_COLORS.map((col, idx) => (
                        <Path
                          key={col}
                          d={describeArc(cx, screenY, RING_R, idx * 90 + 2, (idx + 1) * 90 - 2)}
                          stroke={col}
                          strokeWidth={RING_STROKE}
                          strokeLinecap="butt"
                          fill="none"
                        />
                      ))}
                    </G>

                    {!ring.starCollected ? (
                      <Path
                        d={`M ${cx} ${screenY - 11} L ${cx + 3} ${screenY - 3} L ${cx + 11} ${
                          screenY - 2
                        } L ${cx + 5} ${screenY + 3} L ${cx + 6.5} ${screenY + 11} L ${cx} ${
                          screenY + 6.5
                        } L ${cx - 6.5} ${screenY + 11} L ${cx - 5} ${screenY + 3} L ${cx - 11} ${
                          screenY - 2
                        } L ${cx - 3} ${screenY - 3} Z`}
                        fill={Colors.yellow}
                        stroke="#FFFFFF"
                        strokeWidth={1.5}
                      />
                    ) : null}

                    {!ring.switcherUsed ? (
                      <G>
                        <Circle cx={cx} cy={switcherScreenY} r={10} fill="#FFFFFF" stroke="#14213D" strokeWidth={2} />
                        <Circle cx={cx - 3} cy={switcherScreenY - 3} r={3} fill={SWITCH_COLORS[0]} />
                        <Circle cx={cx + 3} cy={switcherScreenY - 3} r={3} fill={SWITCH_COLORS[1]} />
                        <Circle cx={cx - 3} cy={switcherScreenY + 3} r={3} fill={SWITCH_COLORS[2]} />
                        <Circle cx={cx + 3} cy={switcherScreenY + 3} r={3} fill={SWITCH_COLORS[3]} />
                      </G>
                    ) : null}
                  </G>
                );
              })}

              {/* Burst Rings */}
              {renderState.bursts.map((b) => (
                <Circle
                  key={b.id}
                  cx={cx}
                  cy={b.y - renderState.cameraY}
                  r={14 + (14 - b.ttl) * 2.5}
                  stroke={b.color}
                  strokeWidth={3}
                  fill="none"
                  opacity={b.ttl / 14}
                />
              ))}

              {/* 3D Glossy Player Ball */}
              <G>
                <Circle
                  cx={cx}
                  cy={renderState.ballY - renderState.cameraY}
                  r={BALL_R + 1}
                  fill={`url(#ball3d-${renderState.ballColorIdx})`}
                  stroke="#FFFFFF"
                  strokeWidth={2}
                />
                <Circle
                  cx={cx - 3.5}
                  cy={renderState.ballY - renderState.cameraY - 4}
                  r={3}
                  fill="rgba(255,255,255,0.85)"
                />
              </G>
            </Svg>
          </Pressable>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={
            overlay.mode === 'intro'
              ? 'Color Switch'
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : 'Color Mismatch!'
          }
          subtitle={
            overlay.mode === 'intro'
              ? 'Tap to bounce upward. Pass only through the ring arc that matches your ball color and grab stars!'
              : overlay.mode === 'paused'
                ? 'Take a breather before the next spinner!'
                : `You cleared ${score} color rings!`
          }
          score={overlay.mode === 'gameover' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Start Bounce'
              : overlay.mode === 'paused'
                ? 'Resume'
                : 'Play Again'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro' || overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
              simRef.current.playing = true;
              startLoop();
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
  stageWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: Spacing.lg,
  },
  stage: {
    width: STAGE_W,
    height: STAGE_H,
    backgroundColor: '#0F172A',
    borderRadius: Radii.xl,
    borderWidth: 2.5,
    borderColor: Colors.borderBright,
    overflow: 'hidden',
  },
});
