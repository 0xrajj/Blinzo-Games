import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dimensions, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, G, Line } from 'react-native-svg';
import { UniverseBackground } from '@/components';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

const { width: WIN_W, height: WIN_H } = Dimensions.get('window');
const STAGE_W = Math.min(WIN_W - 20, 400);
const STAGE_H = Math.max(440, WIN_H - 200);

interface Planet {
  id: number;
  x: number;
  y: number;
  r: number;
  orbitR: number;
  color: string;
  speed: number;
}

const PLANET_COLORS = ['#0EA5E9', '#10B981', '#F59E0B', '#F43F5E', '#6366F1'];

export const OrbitHopGame: React.FC = () => {
  const router = useRouter();
  const { highScores, recordGameResult } = useBlinzo();

  const [renderData, setRenderData] = useState<{
    planets: Planet[];
    currentPlanetId: number;
    angle: number;
    flying: boolean;
    px: number;
    py: number;
    camY: number;
  }>({
    planets: [],
    currentPlanetId: 1,
    angle: -Math.PI / 2,
    flying: false,
    px: STAGE_W / 2,
    py: 350,
    camY: 0,
  });
  const [score, setScore] = useState(0);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const simRef = useRef({
    planets: [] as Planet[],
    currentPlanetId: 1,
    angle: -Math.PI / 2,
    flying: false,
    px: STAGE_W / 2,
    py: 350,
    vx: 0,
    vy: 0,
    camY: 0,
    score: 0,
    nextId: 1,
    playing: false,
  });
  const rafRef = useRef<number | null>(null);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => () => stopLoop(), [stopLoop]);

  const handleBg = useCallback(() => {
    if (simRef.current.playing) {
      simRef.current.playing = false;
      stopLoop();
      setOverlay({ visible: true, mode: 'paused' });
    }
  }, [stopLoop]);
  useAppStatePause(handleBg, !overlay.visible);

  const buildPlanets = useCallback((): Planet[] => {
    const arr: Planet[] = [
      { id: 1, x: STAGE_W / 2, y: 350, r: 22, orbitR: 54, color: PLANET_COLORS[0], speed: 0.032 },
    ];
    for (let i = 1; i < 6; i++) {
      arr.push({
        id: i + 1,
        x: 75 + Math.random() * (STAGE_W - 150),
        y: 350 - i * 135,
        r: 20 + (i % 3) * 3,
        orbitR: 54 + (i % 2) * 6,
        color: PLANET_COLORS[i % PLANET_COLORS.length],
        speed: (i % 2 === 0 ? 1 : -1) * (0.03 + i * 0.003),
      });
    }
    return arr;
  }, []);

  const endGame = useCallback(() => {
    const s = simRef.current;
    s.playing = false;
    stopLoop();
    AudioService.playEffect('gameover');
    const coinsEarned = Math.max(5, Math.floor(s.score / 2));
    recordGameResult({
      gameId: 'orbitHop',
      score: s.score,
      coinsEarned,
      won: s.score >= 50,
    });
    setOverlay({ visible: true, mode: 'gameover', coinsEarned });
  }, [recordGameResult, stopLoop]);

  const startLoop = useCallback(() => {
    stopLoop();
    const tick = () => {
      const s = simRef.current;
      if (!s.playing) return;

      const current = s.planets.find((p) => p.id === s.currentPlanetId);

      if (!s.flying && current) {
        s.angle += current.speed;
        s.px = current.x + Math.cos(s.angle) * current.orbitR;
        s.py = current.y + Math.sin(s.angle) * current.orbitR;
      } else if (s.flying) {
        s.px += s.vx;
        s.py += s.vy;

        for (const p of s.planets) {
          if (p.id === s.currentPlanetId) continue;
          const dx = s.px - p.x;
          const dy = s.py - p.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist <= p.orbitR + 12) {
            s.flying = false;
            s.currentPlanetId = p.id;
            s.angle = Math.atan2(dy, dx);
            s.score += 10;
            setScore(s.score);
            AudioService.playEffect('coin');
            break;
          }
        }

        if (
          s.px < -30 ||
          s.px > STAGE_W + 30 ||
          s.py - s.camY < -50 ||
          s.py - s.camY > STAGE_H + 50
        ) {
          endGame();
          return;
        }
      }

      const targetCam = (current ? current.y : s.py) - 330;
      s.camY += (targetCam - s.camY) * 0.08;

      const topPlanet = s.planets.reduce((min, p) => (p.y < min.y ? p : min), s.planets[0]);
      if (topPlanet && topPlanet.y - s.camY > -80) {
        s.nextId += 1;
        s.planets.push({
          id: s.nextId,
          x: 75 + Math.random() * (STAGE_W - 150),
          y: topPlanet.y - 135,
          r: 20 + (s.nextId % 3) * 3,
          orbitR: 54 + (s.nextId % 2) * 6,
          color: PLANET_COLORS[s.nextId % PLANET_COLORS.length],
          speed: (s.nextId % 2 === 0 ? 1 : -1) * Math.min(0.065, 0.032 + s.score * 0.00025),
        });
      }
      s.planets = s.planets.filter((p) => p.y - s.camY < STAGE_H + 120);

      setRenderData({
        planets: s.planets.map((p) => ({ ...p })),
        currentPlanetId: s.currentPlanetId,
        angle: s.angle,
        flying: s.flying,
        px: s.px,
        py: s.py,
        camY: s.camY,
      });
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [endGame, stopLoop]);

  const resetGame = useCallback(
    (showIntro = false) => {
      stopLoop();
      const planets = buildPlanets();
      simRef.current = {
        planets,
        currentPlanetId: 1,
        angle: -Math.PI / 2,
        flying: false,
        px: planets[0].x,
        py: planets[0].y - planets[0].orbitR,
        vx: 0,
        vy: 0,
        camY: 0,
        score: 0,
        nextId: planets.length,
        playing: !showIntro,
      };
      setScore(0);
      setRenderData({
        planets,
        currentPlanetId: 1,
        angle: -Math.PI / 2,
        flying: false,
        px: planets[0].x,
        py: planets[0].y - planets[0].orbitR,
        camY: 0,
      });
      setOverlay({ visible: showIntro, mode: 'intro' });
      if (!showIntro) startLoop();
    },
    [buildPlanets, startLoop, stopLoop]
  );

  useEffect(() => {
    resetGame(true);
  }, [resetGame]);

  const handleLaunch = () => {
    const s = simRef.current;
    if (!s.playing || overlay.visible || s.flying) return;
    const speed = 7.2;
    s.vx = Math.cos(s.angle) * speed;
    s.vy = Math.sin(s.angle) * speed;
    s.flying = true;
    AudioService.playEffect('tap');
  };

  const podScreenX = renderData.px;
  const podScreenY = renderData.py - renderData.camY;
  const aimEndX = podScreenX + Math.cos(renderData.angle) * 44;
  const aimEndY = podScreenY + Math.sin(renderData.angle) * 44;

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Orbit Hop"
          levelLabel={`BEST ${Math.max(highScores.orbitHop, score)}`}
          score={score}
          accentColor={Colors.cyan}
          onPause={() => {
            simRef.current.playing = false;
            stopLoop();
            setOverlay({ visible: true, mode: 'paused' });
          }}
          onRestart={() => resetGame(false)}
        />

        <Text style={styles.tipText}>
          Wait until the yellow aim line points at a planet, then TAP!
        </Text>

        <View style={styles.stageWrap}>
          <Pressable onPress={handleLaunch} style={[styles.stage, Shadows.floating]}>
            <Svg width={STAGE_W} height={STAGE_H}>
              {renderData.planets.map((p) => {
                const sy = p.y - renderData.camY;
                const isNextTarget = p.id === renderData.currentPlanetId + 1;
                return (
                  <G key={p.id}>
                    <Circle
                      cx={p.x}
                      cy={sy}
                      r={p.orbitR}
                      stroke={isNextTarget ? Colors.yellow : 'rgba(255,255,255,0.28)'}
                      strokeWidth={isNextTarget ? 2.5 : 1.5}
                      strokeDasharray="5 5"
                      fill="none"
                    />
                    <Circle cx={p.x} cy={sy} r={p.r} fill={p.color} stroke="#FFF" strokeWidth={2.5} />
                  </G>
                );
              })}

              {/* Live Aim Pointer when orbiting */}
              {!renderData.flying && !overlay.visible ? (
                <G>
                  <Line
                    x1={podScreenX}
                    y1={podScreenY}
                    x2={aimEndX}
                    y2={aimEndY}
                    stroke={Colors.yellow}
                    strokeWidth={3}
                    strokeDasharray="4 4"
                    strokeLinecap="round"
                  />
                  <Circle cx={aimEndX} cy={aimEndY} r={4} fill={Colors.yellow} />
                </G>
              ) : null}

              {/* Explorer Pod */}
              <Circle
                cx={podScreenX}
                cy={podScreenY}
                r={10}
                fill={Colors.yellow}
                stroke="#FFFFFF"
                strokeWidth={2.5}
              />
            </Svg>
          </Pressable>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={
            overlay.mode === 'intro'
              ? 'Orbit Hop'
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : 'Lost in Space!'
          }
          subtitle={
            overlay.mode === 'intro'
              ? '1. Your pod spins around a planet.\n2. Watch the yellow aim line point toward the next highlighted ring.\n3. Tap anywhere to hop across!'
              : overlay.mode === 'paused'
                ? 'Ready to launch again?'
                : `You hopped across ${score / 10} planets!`
          }
          score={overlay.mode === 'gameover' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Launch Pod'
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
