import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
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
    trail: number[];
    obstacles: GateObstacle[];
    cores: EnergyCore[];
    gridOffset: number;
  }>({
    playerY: ARENA_H - RAIL_H - PLAYER_R,
    gravDir: 1,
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
    };
    setScore(0);
    setCoresCount(0);
    setSpeedMult(1);
    setRenderState({
      playerY: startY,
      gravDir: 1,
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
    const tick = () => {
      const s = simRef.current;
      if (s.playing) {
        s.speed = Math.min(9.8, startRunSpeed + s.distance * 0.0014);
        s.distance += s.speed * 0.16;
        s.gridOffset = (s.gridOffset + s.speed) % 44;

        // Gravity physics
        s.vy += s.gravDir * 1.15;
        s.vy = Math.max(-14, Math.min(14, s.vy));
        s.playerY += s.vy;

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

        // Spawn obstacles & energy cores
        s.spawnTimer -= 1;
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

          // Spawn an energy core on the opposite lane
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
          .map((o) => ({ ...o, x: o.x - s.speed }))
          .filter((o) => o.x + o.w > -20);

        s.cores = s.cores
          .map((c) => ({ ...c, x: c.x - s.speed }))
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
        setScore(totalScore);
        setCoresCount(s.coresCollected);
        setSpeedMult(Number((s.speed / 4.4).toFixed(1)));
        setRenderState({
          playerY: s.playerY,
          gravDir: s.gravDir,
          trail: [...s.trail],
          obstacles: [...s.obstacles],
          cores: [...s.cores],
          gridOffset: s.gridOffset,
        });

        if (crashed) {
          s.playing = false;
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

        <Pressable onPress={flipGravity} style={styles.fullPlayArea}>
          <View style={[styles.statsBar, { width: arenaW }, Shadows.card]}>
            <View style={styles.statChip}>
              <Text style={styles.statLabel}>CORES</Text>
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
                  <Stop offset="0%" stopColor="#0F172A" />
                  <Stop offset="50%" stopColor="#1E293B" />
                  <Stop offset="100%" stopColor="#0F172A" />
                </SvgLinearGradient>
                <RadialGradient id="orbGrad" cx="35%" cy="35%" r="65%">
                  <Stop offset="0%" stopColor="#FEF08A" />
                  <Stop offset="55%" stopColor="#38BDF8" />
                  <Stop offset="100%" stopColor="#0284C7" />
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

              {/* Ceiling & Floor Rails */}
              <Rect x={0} y={0} width={arenaW} height={RAIL_H} fill="#0284C7" />
              <Rect x={0} y={RAIL_H - 3} width={arenaW} height={3} fill="#38BDF8" />
              <Rect x={0} y={ARENA_H - RAIL_H} width={arenaW} height={RAIL_H} fill="#0284C7" />
              <Rect x={0} y={ARENA_H - RAIL_H} width={arenaW} height={3} fill="#38BDF8" />

              {/* Laser Gates */}
              {renderState.obstacles.map((o) => {
                const oy = o.side === 'top' ? RAIL_H : ARENA_H - RAIL_H - o.h;
                return (
                  <React.Fragment key={o.id}>
                    <Rect
                      x={o.x}
                      y={oy}
                      width={o.w}
                      height={o.h}
                      rx={6}
                      fill="#EF4444"
                      stroke="#FCA5A5"
                      strokeWidth={2}
                    />
                    <Rect
                      x={o.x + o.w * 0.35}
                      y={oy + 6}
                      width={o.w * 0.3}
                      height={Math.max(4, o.h - 12)}
                      rx={3}
                      fill="#FEF2F2"
                    />
                  </React.Fragment>
                );
              })}

              {/* Energy Cores */}
              {renderState.cores.map((c) => (
                <React.Fragment key={c.id}>
                  <Circle cx={c.x} cy={c.y} r={11} fill="rgba(250, 204, 21, 0.28)" />
                  <Circle
                    cx={c.x}
                    cy={c.y}
                    r={7.5}
                    fill="#FACC15"
                    stroke="#FFFBEB"
                    strokeWidth={2}
                  />
                </React.Fragment>
              ))}

              {/* Runner Trail */}
              {renderState.trail.map((ty, idx) => (
                <Circle
                  key={idx}
                  cx={PLAYER_X - (idx + 1) * 9}
                  cy={ty}
                  r={Math.max(3, PLAYER_R - idx * 2)}
                  fill={`rgba(56, 189, 248, ${0.42 - idx * 0.06})`}
                />
              ))}

              {/* Player Orb */}
              <Circle
                cx={PLAYER_X}
                cy={renderState.playerY}
                r={PLAYER_R}
                fill="url(#orbGrad)"
                stroke="#FFFFFF"
                strokeWidth={2.5}
              />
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
