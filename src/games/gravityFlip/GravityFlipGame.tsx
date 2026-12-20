import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient as SvgLinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { UniverseBackground } from '@/components';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

interface GateObstacle {
  id: number;
  x: number;
  side: 'top' | 'bottom';
  w: number;
  h: number;
}

interface EnergyCore {
  id: number;
  x: number;
  y: number;
  collected: boolean;
}

const ARENA_H = 340;
const RAIL_H = 18;
const PLAYER_X = 76;
const PLAYER_R = 15;

export const GravityFlipGame: React.FC = () => {
  const router = useRouter();
  const { recordGameResult, selectedDifficulty } = useBlinzo();
  const startRunSpeed =
    selectedDifficulty === 'easy' ? 3.6 : selectedDifficulty === 'hard' ? 5.6 : 4.4;
  const { width } = useWindowDimensions();
  const arenaW = Math.min(width - Spacing.lg * 2, 420);

  const [score, setScore] = useState(0);
  const [coresCount, setCoresCount] = useState(0);
  const [speedMult, setSpeedMult] = useState(1);
  const [renderState, setRenderState] = useState<{
    playerY: number;
    gravDir: 1 | -1;
    ballRot: number;
    trail: number[];
    obstacles: GateObstacle[];
    cores: EnergyCore[];
    gridOffset: number;
  }>({
    playerY: ARENA_H - RAIL_H - PLAYER_R,
    gravDir: 1,
    ballRot: 0,
    trail: [],
    obstacles: [],
    cores: [],
    gridOffset: 0,
  });

  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const simRef = useRef({
    playing: false,
    playerY: ARENA_H - RAIL_H - PLAYER_R,
    vy: 0,
    gravDir: 1 as 1 | -1,
    ballRot: 0,
    trail: [] as number[],
    obstacles: [] as GateObstacle[],
    cores: [] as EnergyCore[],
    speed: 4.4,
    distance: 0,
    bonusScore: 0,
    coresCollected: 0,
    nextId: 1,
    spawnTimer: 0,
    gridOffset: 0,
    lastFrame: 0,
    lastScoreUi: -1,
    lastCoresUi: -1,
    lastSpeedUi: -1,
  });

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

  const resetRun = useCallback((showIntro = false) => {
    const startY = ARENA_H - RAIL_H - PLAYER_R;
    simRef.current = {
      playing: !showIntro,
      playerY: startY,
      vy: 0,
      gravDir: 1,
      ballRot: 0,
      trail: [startY, startY, startY, startY, startY],
      obstacles: [],
      cores: [],
      speed: startRunSpeed,
      distance: 0,
      bonusScore: 0,
      coresCollected: 0,
      nextId: 1,
      spawnTimer: 28,
      gridOffset: 0,
      lastFrame: 0,
      lastScoreUi: -1,
      lastCoresUi: -1,
      lastSpeedUi: -1,
    };
    setScore(0);
    setCoresCount(0);
    setSpeedMult(1);
    setRenderState({
      playerY: startY,
      gravDir: 1,
      ballRot: 0,
      trail: [startY, startY, startY, startY, startY],
      obstacles: [],
      cores: [],
      gridOffset: 0,
    });
    setOverlay({ visible: showIntro, mode: 'intro' });
  }, []);

  const flipGravity = useCallback(() => {
    const s = simRef.current;
    if (!s.playing) return;
    s.gravDir = s.gravDir === 1 ? -1 : 1;
    s.vy = s.gravDir * 6.5;
    AudioService.playEffect('jump');
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Space' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        flipGravity();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [flipGravity]);

  useEffect(() => {
    const tick = (now: number) => {
      const s = simRef.current;
      if (s.playing) {
        const dt =
          s.lastFrame === 0
            ? 1
            : Math.min(2.0, Math.max(0.4, (now - s.lastFrame) / 16.667));
        s.lastFrame = now;

        s.speed = Math.min(9.8, startRunSpeed + s.distance * 0.0014);
        s.distance += s.speed * 0.16 * dt;
        s.gridOffset = (s.gridOffset + s.speed * dt) % 44;
        s.ballRot = (s.ballRot + s.gravDir * s.speed * 3.8 * dt + 360) % 360;

        // Gravity physics
        s.vy += s.gravDir * 1.15 * dt;
        s.vy = Math.max(-14, Math.min(14, s.vy));
        s.playerY += s.vy * dt;

        const minY = RAIL_H + PLAYER_R;
        const maxY = ARENA_H - RAIL_H - PLAYER_R;
        if (s.playerY <= minY) {
          s.playerY = minY;
          s.vy = 0;
        } else if (s.playerY >= maxY) {
          s.playerY = maxY;
          s.vy = 0;
        }

        s.trail = [s.playerY, ...s.trail.slice(0, 6)];

        // Spawn obstacles & coins
        s.spawnTimer -= dt;
        if (s.spawnTimer <= 0) {
          const side: 'top' | 'bottom' = Math.random() < 0.5 ? 'top' : 'bottom';
          const h = 68 + Math.floor(Math.random() * 72);
          const w = 22 + Math.floor(Math.random() * 12);
          s.obstacles.push({
            id: s.nextId++,
            x: arenaW + 24,
            side,
            w,
            h,
          });

          // Spawn a real coin on the opposite lane
          if (Math.random() < 0.72) {
            const coreY =
              side === 'top'
                ? ARENA_H - RAIL_H - 34 - Math.random() * 48
                : RAIL_H + 34 + Math.random() * 48;
            s.cores.push({
              id: s.nextId++,
              x: arenaW + 24 + w / 2,
              y: coreY,
              collected: false,
            });
          }

          const minGap = Math.max(24, Math.round(48 - s.speed * 2.2));
          s.spawnTimer = minGap + Math.floor(Math.random() * 20);
        }

        // Move & check collisions
        s.obstacles = s.obstacles
          .map((o) => ({ ...o, x: o.x - s.speed * dt }))
          .filter((o) => o.x + o.w > -20);

        s.cores = s.cores
          .map((c) => ({ ...c, x: c.x - s.speed * dt }))
          .filter((c) => !c.collected && c.x > -20);

        let crashed = false;
        for (const o of s.obstacles) {
          const oy = o.side === 'top' ? RAIL_H : ARENA_H - RAIL_H - o.h;
          const closestX = Math.max(o.x, Math.min(PLAYER_X, o.x + o.w));
          const closestY = Math.max(oy, Math.min(s.playerY, oy + o.h));
          const dx = PLAYER_X - closestX;
          const dy = s.playerY - closestY;
          if (dx * dx + dy * dy < (PLAYER_R - 2) * (PLAYER_R - 2)) {
            crashed = true;
            break;
          }
        }

        for (const c of s.cores) {
          const dx = PLAYER_X - c.x;
          const dy = s.playerY - c.y;
          if (dx * dx + dy * dy < (PLAYER_R + 12) * (PLAYER_R + 12)) {
            c.collected = true;
            s.coresCollected += 1;
            s.bonusScore += 25;
            AudioService.playEffect('coin');
          }
        }

        const totalScore = Math.floor(s.distance) + s.bonusScore;
        if (totalScore !== s.lastScoreUi) {
          s.lastScoreUi = totalScore;
          setScore(totalScore);
        }
        if (s.coresCollected !== s.lastCoresUi) {
          s.lastCoresUi = s.coresCollected;
          setCoresCount(s.coresCollected);
        }
        const nextSpeedMult = Number((s.speed / 4.4).toFixed(1));
        if (nextSpeedMult !== s.lastSpeedUi) {
          s.lastSpeedUi = nextSpeedMult;
          setSpeedMult(nextSpeedMult);
        }
        setRenderState({
          playerY: s.playerY,
          gravDir: s.gravDir,
          ballRot: s.ballRot,
          trail: [...s.trail],
          obstacles: [...s.obstacles],
          cores: [...s.cores],
          gridOffset: s.gridOffset,
        });

        if (crashed) {
          s.playing = false;
          s.lastFrame = 0;
          AudioService.playEffect('gameover');
          const earnedCoins = Math.max(2, Math.floor(totalScore / 45) + s.coresCollected * 2);
          recordGameResult({
            gameId: 'gravityFlip',
            score: totalScore,
            coinsEarned: earnedCoins,
            won: totalScore >= 250,
          });
          setOverlay({
            visible: true,
            mode: 'gameover',
            coinsEarned: earnedCoins,
          });
        }
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return stopLoop;
  }, [arenaW, recordGameResult, stopLoop]);

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Gravity Flip"
          levelLabel={`${speedMult.toFixed(1)}x SPEED`}
          score={score}
          accentColor={Colors.cyan}
          onPause={() => {
            simRef.current.playing = false;
            setOverlay({ visible: true, mode: 'paused' });
          }}
          onRestart={() => resetRun(false)}
        />

        <Pressable onPressIn={flipGravity} style={styles.fullPlayArea}>
          <View style={[styles.statsBar, { width: arenaW }, Shadows.card]}>
            <View style={styles.statChip}>
              <Text style={styles.statLabel}>COINS</Text>
              <Text style={[styles.statVal, { color: Colors.orange }]}>{coresCount}</Text>
            </View>
            <View style={styles.statChip}>
              <Text style={styles.statLabel}>GRAVITY</Text>
              <Text style={[styles.statVal, { color: Colors.electricBlue }]}>
                {renderState.gravDir === 1 ? 'DOWN ▼' : 'UP ▲'}
              </Text>
            </View>
          </View>

          <View style={styles.arenaWrap}>
            <View
              pointerEvents="none"
              style={[styles.arenaCard, { width: arenaW, height: ARENA_H }, Shadows.floating]}
            >
              <Svg width={arenaW} height={ARENA_H}>
              <Defs>
                <SvgLinearGradient id="cyberBg" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0%" stopColor="#070B14" />
                  <Stop offset="50%" stopColor="#162038" />
                  <Stop offset="100%" stopColor="#070B14" />
                </SvgLinearGradient>
                <SvgLinearGradient id="railGrad" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0%" stopColor="#0369A1" />
                  <Stop offset="100%" stopColor="#0F172A" />
                </SvgLinearGradient>
                <SvgLinearGradient id="laserBody" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0%" stopColor="#991B1B" />
                  <Stop offset="50%" stopColor="#EF4444" />
                  <Stop offset="100%" stopColor="#991B1B" />
                </SvgLinearGradient>
                <RadialGradient id="realBallGrad" cx="32%" cy="28%" r="72%">
                  <Stop offset="0%" stopColor="#FFFFFF" />
                  <Stop offset="26%" stopColor="#7DD3FC" />
                  <Stop offset="62%" stopColor="#0284C7" />
                  <Stop offset="100%" stopColor="#0C4A6E" />
                </RadialGradient>
                <SvgLinearGradient id="realCoinRim" x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0%" stopColor="#FFF7AE" />
                  <Stop offset="45%" stopColor="#FBBF24" />
                  <Stop offset="100%" stopColor="#92400E" />
                </SvgLinearGradient>
                <RadialGradient id="realCoinFace" cx="35%" cy="30%" r="70%">
                  <Stop offset="0%" stopColor="#FEF08A" />
                  <Stop offset="60%" stopColor="#F59E0B" />
                  <Stop offset="100%" stopColor="#B45309" />
                </RadialGradient>
              </Defs>

              <Rect x={0} y={0} width={arenaW} height={ARENA_H} fill="url(#cyberBg)" />

              {/* Scrolling cyber grid lines */}
              {Array.from({ length: Math.ceil(arenaW / 44) + 2 }).map((_, i) => {
                const gx = i * 44 - renderState.gridOffset;
                return (
                  <Line
                    key={i}
                    x1={gx}
                    y1={RAIL_H}
                    x2={gx}
                    y2={ARENA_H - RAIL_H}
                    stroke="rgba(56, 189, 248, 0.14)"
                    strokeWidth={1}
                  />
                );
              })}

              {/* Ceiling & Floor Metallic Rails */}
              <Rect x={0} y={0} width={arenaW} height={RAIL_H} fill="url(#railGrad)" />
              <Rect x={0} y={RAIL_H - 3.5} width={arenaW} height={3.5} fill="#38BDF8" />
              <Rect x={0} y={ARENA_H - RAIL_H} width={arenaW} height={RAIL_H} fill="url(#railGrad)" />
              <Rect x={0} y={ARENA_H - RAIL_H} width={arenaW} height={3.5} fill="#38BDF8" />

              {/* 3D Laser Gates with Metallic Emitters */}
              {renderState.obstacles.map((o) => {
                const oy = o.side === 'top' ? RAIL_H : ARENA_H - RAIL_H - o.h;
                const emitterY = o.side === 'top' ? RAIL_H : ARENA_H - RAIL_H - 8;
                return (
                  <React.Fragment key={o.id}>
                    <Rect
                      x={o.x - 3}
                      y={oy}
                      width={o.w + 6}
                      height={o.h}
                      rx={8}
                      fill="rgba(239, 68, 68, 0.2)"
                    />
                    <Rect
                      x={o.x}
                      y={oy}
                      width={o.w}
                      height={o.h}
                      rx={6}
                      fill="url(#laserBody)"
                      stroke="#FCA5A5"
                      strokeWidth={1.8}
                    />
                    <Rect
                      x={o.x + o.w * 0.36}
                      y={oy + 6}
                      width={o.w * 0.28}
                      height={Math.max(4, o.h - 12)}
                      rx={3}
                      fill="#FEF2F2"
                    />
                    <Rect
                      x={o.x - 2}
                      y={emitterY}
                      width={o.w + 4}
                      height={8}
                      rx={2}
                      fill="#334155"
                      stroke="#94A3B8"
                      strokeWidth={1}
                    />
                  </React.Fragment>
                );
              })}

              {/* Realistic 3D Gold Coins */}
              {renderState.cores.map((c) => (
                <G key={c.id} transform={`translate(${c.x}, ${c.y})`}>
                  <Circle cx={0} cy={0} r={14} fill="rgba(250, 204, 21, 0.22)" />
                  <Circle cx={0.8} cy={1.2} r={11} fill="rgba(0, 0, 0, 0.38)" />
                  <Circle cx={0} cy={0} r={11} fill="url(#realCoinRim)" />
                  <Circle
                    cx={0}
                    cy={0}
                    r={8.4}
                    fill="url(#realCoinFace)"
                    stroke="#B45309"
                    strokeWidth={0.8}
                  />
                  <Path
                    d="M 0 -5 L 1.4 -1.6 L 5 -1.1 L 2.4 1.4 L 3 5 L 0 3.2 L -3 5 L -2.4 1.4 L -5 -1.1 L -1.4 -1.6 Z"
                    fill="#FFFBEB"
                    stroke="#92400E"
                    strokeWidth={0.5}
                  />
                  <Path
                    d="M -6 -4.5 A 7.5 7.5 0 0 1 -1 -7.5"
                    fill="none"
                    stroke="rgba(255,255,255,0.85)"
                    strokeWidth={1.3}
                    strokeLinecap="round"
                  />
                </G>
              ))}

              {/* Runner Trail */}
              {renderState.trail.map((ty, idx) => (
                <Circle
                  key={idx}
                  cx={PLAYER_X - (idx + 1) * 9}
                  cy={ty}
                  r={Math.max(3, PLAYER_R - idx * 2)}
                  fill={`rgba(56, 189, 248, ${0.36 - idx * 0.05})`}
                />
              ))}

              {/* Floor / Ceiling Contact Shadow */}
              <Ellipse
                cx={PLAYER_X}
                cy={renderState.gravDir === 1 ? ARENA_H - RAIL_H + 1 : RAIL_H - 1}
                rx={Math.max(5, PLAYER_R - Math.abs((renderState.gravDir === 1 ? ARENA_H - RAIL_H - PLAYER_R : RAIL_H + PLAYER_R) - renderState.playerY) * 0.04)}
                ry={3}
                fill="rgba(0, 0, 0, 0.45)"
              />

              {/* Realistic 3D Rolling Ball */}
              <G transform={`translate(${PLAYER_X}, ${renderState.playerY})`}>
                <Circle
                  cx={0}
                  cy={0}
                  r={PLAYER_R}
                  fill="url(#realBallGrad)"
                  stroke="#BAE6FD"
                  strokeWidth={1.4}
                />
                <G transform={`rotate(${renderState.ballRot})`}>
                  <Path
                    d={`M ${-PLAYER_R + 2} 0 Q 0 -7 ${PLAYER_R - 2} 0`}
                    fill="none"
                    stroke="rgba(255, 255, 255, 0.58)"
                    strokeWidth={2}
                    strokeLinecap="round"
                  />
                  <Path
                    d={`M ${-PLAYER_R + 2} 0 Q 0 7 ${PLAYER_R - 2} 0`}
                    fill="none"
                    stroke="rgba(12, 74, 110, 0.55)"
                    strokeWidth={2}
                    strokeLinecap="round"
                  />
                  <Circle cx={0} cy={0} r={4} fill="#FEF08A" stroke="#FFFFFF" strokeWidth={1} />
                </G>
                <Circle cx={-5} cy={-5.5} r={3.5} fill="rgba(255, 255, 255, 0.78)" />
              </G>
            </Svg>

              <View pointerEvents="none" style={styles.hintPill}>
                <Text style={styles.hintText}>TAP ANYWHERE TO FLIP GRAVITY</Text>
              </View>
            </View>
          </View>
        </Pressable>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          showDifficulty
          title={
            overlay.mode === 'intro'
              ? 'Gravity Flip Runner'
              : overlay.mode === 'paused'
                ? 'Run Paused'
                : 'Laser Hit!'
          }
          subtitle={
            overlay.mode === 'intro'
              ? 'Tap anywhere (or press Space) to flip gravity between floor and ceiling! Dodge red laser gates and collect gold energy cores.'
              : overlay.mode === 'paused'
                ? 'Ready to jump back into hyperspace?'
                : `You reached ${score} pts and grabbed ${coresCount} energy cores!`
          }
          score={overlay.mode === 'gameover' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Launch Run'
              : overlay.mode === 'paused'
                ? 'Resume'
                : 'Play Again'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro' || overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
              simRef.current.playing = true;
            } else {
              resetRun(false);
            }
          }}
          secondaryLabel={overlay.mode === 'paused' ? 'Restart' : undefined}
          onSecondary={overlay.mode === 'paused' ? () => resetRun(false) : undefined}
          tertiaryLabel={overlay.mode !== 'intro' ? 'Back to Hub' : undefined}
          onTertiary={overlay.mode !== 'intro' ? () => router.back() : undefined}
        />
      </SafeAreaView>
    </UniverseBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  fullPlayArea: { flex: 1 },
  statsBar: {
    alignSelf: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: Colors.surface,
    borderRadius: Radii.lg,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    marginTop: Spacing.xs,
  },
  statChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statLabel: {
    ...Typography.badge,
    fontSize: 10,
    color: Colors.textSecondary,
  },
  statVal: {
    ...Typography.caption,
    fontWeight: '800',
    fontSize: 13,
  },
  arenaWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arenaCard: {
    borderRadius: Radii.xl,
    overflow: 'hidden',
    borderWidth: 2.5,
    borderColor: '#38BDF8',
    backgroundColor: '#0F172A',
  },
  hintPill: {
    position: 'absolute',
    bottom: 24,
    alignSelf: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.5)',
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  hintText: {
    ...Typography.badge,
    color: '#E0F2FE',
    fontSize: 10,
    letterSpacing: 0.8,
  },
});
