import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dimensions, GestureResponderEvent, Platform, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, G, Line, Path } from 'react-native-svg';
import { UniverseBackground } from '@/components';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

const JAR_W = Math.min(Dimensions.get('window').width - 36, 340);
const JAR_H = 390;
const DANGER_Y = 66;

const FRUITS = [
  { name: 'Cherry', r: 15, color: '#FF5A5F', inner: '#FCA5A5' },
  { name: 'Orange', r: 21, color: '#FF7A1A', inner: '#FDBA74' },
  { name: 'Lemon', r: 27, color: '#FFC800', inner: '#FDE047' },
  { name: 'Kiwi', r: 33, color: '#10B981', inner: '#6EE7B7' },
  { name: 'Berry', r: 39, color: '#2563EB', inner: '#93C5FD' },
  { name: 'Peach', r: 46, color: '#F43F5E', inner: '#FDA4AF' },
  { name: 'Melon', r: 54, color: '#059669', inner: '#34D399' },
] as const;

interface FruitBody {
  id: number;
  tier: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
}

export const FruitMergeGame: React.FC = () => {
  const router = useRouter();
  const { highScores, recordGameResult } = useBlinzo();

  const [bodies, setBodies] = useState<FruitBody[]>([]);
  const [mergeRings, setMergeRings] = useState<Array<{ id: number; x: number; y: number; color: string; ttl: number }>>([]);
  const [dropX, setDropX] = useState(JAR_W / 2);
  const [nextTier, setNextTier] = useState(0);
  const [score, setScore] = useState(0);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const simRef = useRef({
    bodies: [] as FruitBody[],
    rings: [] as Array<{ id: number; x: number; y: number; color: string; ttl: number }>,
    nextId: 1,
    score: 0,
    nextTier: 0,
    cooldown: 0,
    playing: false,
  });
  const jarRef = useRef<React.ComponentRef<typeof View> | null>(null);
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

  const endGame = useCallback(() => {
    const s = simRef.current;
    s.playing = false;
    stopLoop();
    AudioService.playEffect('gameover');
    const coinsEarned = Math.max(5, Math.floor(s.score / 15));
    recordGameResult({
      gameId: 'fruitMerge',
      score: s.score,
      coinsEarned,
      won: s.score >= 150,
    });
    setOverlay({ visible: true, mode: 'gameover', coinsEarned });
  }, [recordGameResult, stopLoop]);

  const startLoop = useCallback(() => {
    stopLoop();
    const tick = () => {
      const s = simRef.current;
      if (!s.playing) return;
      if (s.cooldown > 0) s.cooldown -= 1;

      const list = s.bodies;
      for (const b of list) {
        b.vy += 0.32;
        b.x += b.vx;
        b.y += b.vy;
        b.vx *= 0.96;
        b.age += 1;
      }

      // 3 solver passes for rock-solid stacking & merges
      const removed = new Set<number>();
      const added: FruitBody[] = [];

      for (let pass = 0; pass < 3; pass++) {
        for (const b of list) {
          if (removed.has(b.id)) continue;
          const r = FRUITS[b.tier].r;
          if (b.x - r < 0) {
            b.x = r;
            b.vx = Math.abs(b.vx) * 0.35;
          } else if (b.x + r > JAR_W) {
            b.x = JAR_W - r;
            b.vx = -Math.abs(b.vx) * 0.35;
          }
          if (b.y + r > JAR_H) {
            b.y = JAR_H - r;
            b.vy = -Math.abs(b.vy) * 0.2;
            if (Math.abs(b.vy) < 0.4) b.vy = 0;
          }
        }

        for (let i = 0; i < list.length; i++) {
          if (removed.has(list[i].id)) continue;
          for (let j = i + 1; j < list.length; j++) {
            if (removed.has(list[j].id)) continue;
            const a = list[i];
            const b = list[j];
            const ra = FRUITS[a.tier].r;
            const rb = FRUITS[b.tier].r;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const distSq = dx * dx + dy * dy;
            const minDist = ra + rb;

            if (distSq < minDist * minDist) {
              if (a.tier === b.tier && a.tier < FRUITS.length - 1) {
                removed.add(a.id);
                removed.add(b.id);
                s.nextId += 1;
                const newTier = a.tier + 1;
                const mx = (a.x + b.x) / 2;
                const my = (a.y + b.y) / 2;
                added.push({
                  id: s.nextId,
                  tier: newTier,
                  x: mx,
                  y: my,
                  vx: 0,
                  vy: -1.2,
                  age: 0,
                });
                s.rings.push({
                  id: s.nextId + 10000,
                  x: mx,
                  y: my,
                  color: FRUITS[newTier].color,
                  ttl: 16,
                });
                s.score += (newTier + 1) * 15;
                setScore(s.score);
                AudioService.playEffect('pop');
                break;
              }

              const dist = Math.max(0.01, Math.sqrt(distSq));
              const overlap = (minDist - dist) * 0.5;
              const nx = dx / dist;
              const ny = dy / dist;
              a.x -= nx * overlap;
              a.y -= ny * overlap;
              b.x += nx * overlap;
              b.y += ny * overlap;

              if (pass === 0) {
                const rvx = b.vx - a.vx;
                const rvy = b.vy - a.vy;
                const velAlongNormal = rvx * nx + rvy * ny;
                if (velAlongNormal < 0) {
                  const imp = -velAlongNormal * 0.45;
                  a.vx -= imp * nx;
                  a.vy -= imp * ny;
                  b.vx += imp * nx;
                  b.vy += imp * ny;
                }
              }
            }
          }
        }
      }

      if (removed.size > 0 || added.length > 0) {
        s.bodies = [...list.filter((b) => !removed.has(b.id)), ...added];
      }

      for (const b of s.bodies) {
        const r = FRUITS[b.tier].r;
        if (b.age > 110 && b.y - r < DANGER_Y && Math.abs(b.vy) < 0.65) {
          endGame();
          return;
        }
      }

      s.rings = s.rings
        .map((rg) => ({ ...rg, ttl: rg.ttl - 1 }))
        .filter((rg) => rg.ttl > 0);
      setMergeRings([...s.rings]);
      setBodies(s.bodies.map((b) => ({ ...b })));
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [endGame, stopLoop]);

  const resetGame = useCallback(
    (showIntro = false) => {
      stopLoop();
      const firstTier = Math.floor(Math.random() * 3);
      simRef.current = {
        bodies: [],
        rings: [],
        nextId: 1,
        score: 0,
        nextTier: firstTier,
        cooldown: 0,
        playing: !showIntro,
      };
      setBodies([]);
      setMergeRings([]);
      setScore(0);
      setNextTier(firstTier);
      setDropX(JAR_W / 2);
      setOverlay({ visible: showIntro, mode: 'intro' });
      if (!showIntro) startLoop();
    },
    [startLoop, stopLoop]
  );

  const getClampedX = (e: GestureResponderEvent) => {
    const r = FRUITS[simRef.current.nextTier].r;
    let rawX = e.nativeEvent.locationX;
    if (Platform.OS === 'web' && jarRef.current) {
      const el = jarRef.current as unknown as {
        getBoundingClientRect?: () => { left: number };
      };
      if (typeof el.getBoundingClientRect === 'function') {
        rawX = e.nativeEvent.pageX - el.getBoundingClientRect().left;
      }
    }
    return Math.max(r + 4, Math.min(JAR_W - r - 4, rawX));
  };

  const handleMove = (e: GestureResponderEvent) => {
    if (!simRef.current.playing || overlay.visible) return;
    setDropX(getClampedX(e));
  };

  const handleDrop = (e: GestureResponderEvent) => {
    if (!simRef.current.playing || overlay.visible) return;
    const s = simRef.current;
    if (s.cooldown > 0) return;

    const x = getClampedX(e);
    setDropX(x);

    s.nextId += 1;
    s.bodies.push({
      id: s.nextId,
      tier: s.nextTier,
      x,
      y: 34,
      vx: 0,
      vy: 1,
      age: 0,
    });
    s.cooldown = 14;
    const upcoming = Math.floor(Math.random() * 3);
    s.nextTier = upcoming;
    setNextTier(upcoming);
    AudioService.playEffect('tap');
  };

  const previewFruit = FRUITS[nextTier];

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Fruit Merge"
          levelLabel={`BEST ${Math.max(highScores.fruitMerge, score)}`}
          score={score}
          accentColor={Colors.coral}
          onPause={() => {
            simRef.current.playing = false;
            stopLoop();
            setOverlay({ visible: true, mode: 'paused' });
          }}
          onRestart={() => resetGame(false)}
        />

        {/* Merge Evolution Legend */}
        <View style={styles.legendCard}>
          <Text style={styles.legendLabel}>MERGE ORDER:</Text>
          <View style={styles.legendDots}>
            {FRUITS.map((f, i) => (
              <View key={f.name} style={styles.legendItem}>
                <View
                  style={[
                    styles.legendDot,
                    { backgroundColor: f.color, width: 10 + i * 2, height: 10 + i * 2 },
                  ]}
                />
                {i < FRUITS.length - 1 ? <Text style={styles.legendArrow}>›</Text> : null}
              </View>
            ))}
          </View>
        </View>

        <View style={styles.jarWrap}>
          <View
            ref={jarRef}
            style={[styles.jar, Shadows.floating]}
            onStartShouldSetResponder={() => true}
            onMoveShouldSetResponder={() => true}
            onResponderGrant={handleMove}
            onResponderMove={handleMove}
            onResponderRelease={handleDrop}
          >
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Svg width={JAR_W} height={JAR_H}>
              <Line
                x1={0}
                y1={DANGER_Y}
                x2={JAR_W}
                y2={DANGER_Y}
                stroke={Colors.coral}
                strokeWidth={2}
                strokeDasharray="6 5"
              />

              {!overlay.visible ? (
                <G opacity={0.8}>
                  <Line
                    x1={dropX}
                    y1={36}
                    x2={dropX}
                    y2={JAR_H}
                    stroke="#CBD5E1"
                    strokeWidth={1.5}
                    strokeDasharray="4 4"
                  />
                  <Circle
                    cx={dropX}
                    cy={32}
                    r={previewFruit.r}
                    fill={previewFruit.color}
                    stroke="#FFFFFF"
                    strokeWidth={2}
                  />
                </G>
              ) : null}

              {bodies.map((b) => {
                const spec = FRUITS[b.tier];
                return (
                  <G key={b.id}>
                    <Circle
                      cx={b.x}
                      cy={b.y}
                      r={spec.r}
                      fill={spec.color}
                      stroke="#FFFFFF"
                      strokeWidth={2}
                    />
                    <Circle cx={b.x} cy={b.y} r={spec.r * 0.55} fill={spec.inner} opacity={0.45} />
                    <Circle cx={b.x - spec.r * 0.25} cy={b.y - 2} r={2} fill="#14213D" />
                    <Circle cx={b.x + spec.r * 0.25} cy={b.y - 2} r={2} fill="#14213D" />
                    <Path
                      d={`M ${b.x} ${b.y - spec.r} L ${b.x + 4} ${b.y - spec.r - 5}`}
                      stroke="#059669"
                      strokeWidth={2.5}
                      strokeLinecap="round"
                    />
                  </G>
                );
              })}
              {mergeRings.map((rg) => (
                <Circle
                  key={rg.id}
                  cx={rg.x}
                  cy={rg.y}
                  r={20 + (16 - rg.ttl) * 2.5}
                  stroke={rg.color}
                  strokeWidth={3}
                  fill="none"
                  opacity={rg.ttl / 16}
                />
              ))}
            </Svg>
            </View>
          </View>
          <Text style={styles.hintBottom}>Tap or drag anywhere in the jar to drop!</Text>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={
            overlay.mode === 'intro'
              ? 'Fruit Merge Drop'
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : 'Jar Overflow!'
          }
          subtitle={
            overlay.mode === 'intro'
              ? '1. Tap or slide to aim.\n2. Drop matching fruits together to merge them into bigger fruits.\n3. Don’t stack above the red dashed line!'
              : overlay.mode === 'paused'
                ? 'Take a quick break before the next drop.'
                : `Juicy run! You scored ${score} points.`
          }
          score={overlay.mode === 'gameover' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Start Dropping'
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
  legendCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surface,
    marginHorizontal: Spacing.lg,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: Radii.pill,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
    gap: 8,
    marginBottom: Spacing.sm,
  },
  legendLabel: {
    ...Typography.badge,
    color: Colors.textSecondary,
    fontSize: 10,
  },
  legendDots: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  legendDot: {
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#FFFFFF',
  },
  legendArrow: {
    color: Colors.textMuted,
    fontSize: 12,
    fontWeight: '800',
  },
  jarWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: Spacing.sm,
  },
  jar: {
    width: JAR_W,
    height: JAR_H,
    backgroundColor: '#FFFFFF',
    borderRadius: Radii.xl,
    borderWidth: 3,
    borderColor: '#94A3B8',
    overflow: 'hidden',
  },
  hintBottom: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginTop: Spacing.xs,
  },
});
