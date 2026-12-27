import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dimensions, GestureResponderEvent, Platform, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Polyline } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

const { width: WIN_W, height: WIN_H } = Dimensions.get('window');
const STAGE_W = Math.min(WIN_W - 20, 400);
const STAGE_H = Math.max(440, WIN_H - 210);

const FRUIT_TYPES = [
  { name: 'Watermelon', emoji: '🍉', r: 28, splash: '#FF5A5F' },
  { name: 'Orange', emoji: '🍊', r: 25, splash: '#FF7A1A' },
  { name: 'Lemon', emoji: '🍋', r: 24, splash: '#FFC800' },
  { name: 'Strawberry', emoji: '🍓', r: 24, splash: '#F43F5E' },
  { name: 'Pineapple', emoji: '🍍', r: 27, splash: '#F59E0B' },
  { name: 'Kiwi', emoji: '🥝', r: 24, splash: '#10B981' },
  { name: 'Apple', emoji: '🍎', r: 25, splash: '#EF4444' },
] as const;

interface FlyingObject {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  r: number;
  isBomb: boolean;
  typeIdx: number;
  sliced: boolean;
}

interface SplashDot {
  id: number;
  x: number;
  y: number;
  color: string;
  ttl: number;
}

interface SlicedHalf {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  emoji: string;
  ttl: number;
}

interface ScorePopup {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  ttl: number;
}

function distToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export const FruitSliceGame: React.FC = () => {
  const router = useRouter();
  const { highScores, recordGameResult } = useBlinzo();

  const [objects, setObjects] = useState<FlyingObject[]>([]);
  const [halves, setHalves] = useState<SlicedHalf[]>([]);
  const [splashes, setSplashes] = useState<SplashDot[]>([]);
  const [popups, setPopups] = useState<ScorePopup[]>([]);
  const [bladePoints, setBladePoints] = useState<Array<{ x: number; y: number }>>([]);
  const [lives, setLives] = useState(3);
  const [combo, setCombo] = useState(0);
  const [score, setScore] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const simRef = useRef({
    objects: [] as FlyingObject[],
    halves: [] as SlicedHalf[],
    splashes: [] as SplashDot[],
    popups: [] as ScorePopup[],
    blade: [] as Array<{ x: number; y: number }>,
    nextId: 1,
    spawnTick: 16,
    score: 0,
    lives: 3,
    combo: 0,
    comboTimer: 0,
    playing: false,
  });

  const isSwipingWebRef = useRef(false);
  const stageRef = useRef<React.ComponentRef<typeof View> | null>(null);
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

  const endGame = useCallback(
    (reason: 'bomb' | 'missed') => {
      const s = simRef.current;
      s.playing = false;
      stopLoop();
      AudioService.playEffect('gameover');
      const coinsEarned = Math.max(5, Math.floor(s.score / 15));
      recordGameResult({
        gameId: 'fruitSlice',
        score: s.score,
        coinsEarned,
        won: s.score >= 120 && reason !== 'bomb',
      });
      setOverlay({ visible: true, mode: 'gameover', coinsEarned });
    },
    [recordGameResult, stopLoop]
  );

  const startLoop = useCallback(() => {
    stopLoop();
    const tick = () => {
      const s = simRef.current;
      if (!s.playing) return;

      if (s.comboTimer > 0) {
        s.comboTimer -= 1;
        if (s.comboTimer === 0 && s.combo > 0) {
          s.combo = 0;
          setCombo(0);
        }
      }

      // Spawn waves of 1-3 fruits
      s.spawnTick -= 1;
      if (s.spawnTick <= 0) {
        const count = s.score > 140 && Math.random() < 0.35 ? 3 : s.score > 50 ? 2 : 1;
        for (let i = 0; i < count; i++) {
          s.nextId += 1;
          const startX = 48 + Math.random() * (STAGE_W - 96);
          const targetCenter = STAGE_W / 2 + (Math.random() - 0.5) * 100;
          const vx = (targetCenter - startX) * 0.017;
          const vy = -(9.6 + Math.random() * 2.1);
          const isBomb = s.score >= 30 && Math.random() < 0.16;
          const typeIdx = Math.floor(Math.random() * FRUIT_TYPES.length);
          s.objects.push({
            id: s.nextId,
            x: startX,
            y: STAGE_H + 28,
            vx,
            vy,
            rot: Math.random() * 40 - 20,
            vRot: (Math.random() - 0.5) * 4,
            r: isBomb ? 24 : FRUIT_TYPES[typeIdx].r,
            isBomb,
            typeIdx,
            sliced: false,
          });
        }
        s.spawnTick = Math.max(36, 66 - Math.floor(s.score / 22));
      }

      const nextObjects: FlyingObject[] = [];
      for (const obj of s.objects) {
        obj.vy += 0.21;
        obj.x += obj.vx;
        obj.y += obj.vy;
        obj.rot += obj.vRot;

        if (obj.y > STAGE_H + 48 && obj.vy > 0) {
          if (!obj.isBomb && !obj.sliced) {
            s.lives -= 1;
            setLives(s.lives);
            AudioService.playEffect('tap');
            if (s.lives <= 0) {
              endGame('missed');
              return;
            }
          }
          continue;
        }
        nextObjects.push(obj);
      }
      s.objects = nextObjects;

      s.splashes = s.splashes
        .map((sp) => ({ ...sp, ttl: sp.ttl - 1 }))
        .filter((sp) => sp.ttl > 0);

      s.halves = s.halves
        .map((h) => ({
          ...h,
          x: h.x + h.vx,
          y: h.y + h.vy,
          vy: h.vy + 0.26,
          rot: h.rot + (h.vx > 0 ? 5 : -5),
          ttl: h.ttl - 1,
        }))
        .filter((h) => h.y < STAGE_H + 40 && h.ttl > 0);

      s.popups = s.popups
        .map((p) => ({ ...p, y: p.y - 1.1, ttl: p.ttl - 1 }))
        .filter((p) => p.ttl > 0);

      setObjects(s.objects.map((o) => ({ ...o })));
      setHalves([...s.halves]);
      setSplashes([...s.splashes]);
      setPopups([...s.popups]);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [endGame, stopLoop]);

  const resetGame = useCallback(
    (showIntro = false) => {
      stopLoop();
      simRef.current = {
        objects: [],
        halves: [],
        splashes: [],
        popups: [],
        blade: [],
        nextId: 1,
        spawnTick: 14,
        score: 0,
        lives: 3,
        combo: 0,
        comboTimer: 0,
        playing: !showIntro,
      };
      setObjects([]);
      setHalves([]);
      setSplashes([]);
      setPopups([]);
      setBladePoints([]);
      setLives(3);
      setCombo(0);
      setScore(0);
      setShowConfetti(false);
      setOverlay({ visible: showIntro, mode: 'intro' });
      if (!showIntro) startLoop();
    },
    [startLoop, stopLoop]
  );

  const startSwipeAt = (x: number, y: number) => {
    if (!simRef.current.playing || overlay.visible) return;
    const pt = { x: Math.max(0, Math.min(STAGE_W, x)), y: Math.max(0, Math.min(STAGE_H, y)) };
    simRef.current.blade = [pt];
    setBladePoints([pt]);
  };

  const moveSwipeTo = (x: number, y: number) => {
    const s = simRef.current;
    if (!s.playing || overlay.visible) return;
    const pt = { x: Math.max(0, Math.min(STAGE_W, x)), y: Math.max(0, Math.min(STAGE_H, y)) };
    const prev = s.blade[s.blade.length - 1] ?? pt;
    const nextBlade = [...s.blade.slice(-10), pt];
    s.blade = nextBlade;
    setBladePoints(nextBlade);

    for (const obj of s.objects) {
      if (obj.sliced) continue;
      const d = distToSegment(obj.x, obj.y, prev.x, prev.y, pt.x, pt.y);
      if (d <= obj.r + 12) {
        if (obj.isBomb) {
          endGame('bomb');
          return;
        }
        obj.sliced = true;
        s.combo += 1;
        s.comboTimer = 32;
        const pts = 10 + (s.combo > 1 ? s.combo * 5 : 0);
        s.score += pts;
        setCombo(s.combo);
        setScore(s.score);
        if (s.combo >= 4) setShowConfetti(true);
        else setShowConfetti(false);
        AudioService.playEffect('whoosh');

        const spec = FRUIT_TYPES[obj.typeIdx];
        s.nextId += 1;
        s.splashes.push({
          id: s.nextId,
          x: obj.x,
          y: obj.y,
          color: spec.splash,
          ttl: 20,
        });
        s.nextId += 1;
        s.popups.push({
          id: s.nextId,
          x: obj.x,
          y: obj.y - 10,
          text: s.combo > 1 ? `+${pts} x${s.combo}!` : `+${pts}`,
          color: spec.splash,
          ttl: 26,
        });
        s.nextId += 2;
        s.halves.push(
          {
            id: s.nextId,
            x: obj.x - 6,
            y: obj.y,
            vx: -2.6,
            vy: obj.vy * 0.35 - 1.5,
            rot: -20,
            emoji: spec.emoji,
            ttl: 28,
          },
          {
            id: s.nextId + 1,
            x: obj.x + 6,
            y: obj.y,
            vx: 2.6,
            vy: obj.vy * 0.35 - 1.5,
            rot: 20,
            emoji: spec.emoji,
            ttl: 28,
          }
        );
      }
    }
    s.objects = s.objects.filter((o) => !o.sliced);
  };

  const stageOriginRef = useRef({ x: 0, y: 0 });

  const handleTouchStart = (e: GestureResponderEvent) => {
    const { pageX, pageY, locationX, locationY } = e.nativeEvent;
    if (typeof locationX === 'number' && typeof locationY === 'number') {
      stageOriginRef.current = { x: pageX - locationX, y: pageY - locationY };
    }
    startSwipeAt(pageX - stageOriginRef.current.x, pageY - stageOriginRef.current.y);
  };

  const handleTouchMove = (e: GestureResponderEvent) => {
    moveSwipeTo(
      e.nativeEvent.pageX - stageOriginRef.current.x,
      e.nativeEvent.pageY - stageOriginRef.current.y
    );
  };

  const handleTouchEnd = () => {
    simRef.current.blade = [];
    setBladePoints([]);
  };

  const swipeProps =
    Platform.OS === 'web'
      ? {
          onPointerDown: (e: {
            clientX: number;
            clientY: number;
            currentTarget: { getBoundingClientRect: () => { left: number; top: number } };
          }) => {
            isSwipingWebRef.current = true;
            const rect = e.currentTarget.getBoundingClientRect();
            startSwipeAt(e.clientX - rect.left, e.clientY - rect.top);
          },
          onPointerMove: (e: {
            clientX: number;
            clientY: number;
            currentTarget: { getBoundingClientRect: () => { left: number; top: number } };
          }) => {
            if (!isSwipingWebRef.current) return;
            const rect = e.currentTarget.getBoundingClientRect();
            moveSwipeTo(e.clientX - rect.left, e.clientY - rect.top);
          },
          onPointerUp: () => {
            isSwipingWebRef.current = false;
            handleTouchEnd();
          },
          onPointerLeave: () => {
            isSwipingWebRef.current = false;
            handleTouchEnd();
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
          onResponderGrant: handleTouchStart,
          onResponderMove: handleTouchMove,
          onResponderRelease: handleTouchEnd,
          onResponderTerminate: handleTouchEnd,
        };

  const bladeStr = bladePoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Fruit Slice"
          levelLabel={`BEST ${Math.max(highScores.fruitSlice, score)}`}
          score={score}
          accentColor={Colors.orange}
          onPause={() => {
            simRef.current.playing = false;
            stopLoop();
            setOverlay({ visible: true, mode: 'paused' });
          }}
          onRestart={() => resetGame(false)}
        />

        <View style={styles.statusRow}>
          <View style={styles.heartsRow}>
            {[0, 1, 2].map((i) => (
              <Ionicons
                key={i}
                name={i < lives ? 'heart' : 'heart-outline'}
                size={22}
                color={i < lives ? Colors.coral : Colors.textMuted}
              />
            ))}
          </View>
          <View style={[styles.comboPill, combo > 1 ? styles.comboPillHot : null]}>
            <Ionicons name="flash" size={14} color={combo > 1 ? Colors.textDark : Colors.orange} />
            <Text style={[styles.comboText, combo > 1 ? styles.comboTextHot : null]}>
              {combo > 1 ? `COMBO x${combo}!` : 'Swipe 🍉🍊🍓 • Dodge 💣'}
            </Text>
          </View>
        </View>

        <View style={styles.stageWrap}>
          <View
            ref={stageRef}
            style={[styles.stage, Shadows.floating]}
            {...(swipeProps as Record<string, unknown>)}
          >
            <ConfettiBurst active={showConfetti} />

            {/* SVG Juice Splashes & Razor Blade Trail */}
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Svg width={STAGE_W} height={STAGE_H}>
                {splashes.slice(-16).map((sp) => (
                  <Circle
                    key={sp.id}
                    cx={sp.x}
                    cy={sp.y}
                    r={32 - sp.ttl}
                    fill={sp.color}
                    opacity={(sp.ttl / 20) * 0.45}
                  />
                ))}

                {bladePoints.length > 1 ? (
                  <>
                    <Polyline
                      points={bladeStr}
                      fill="none"
                      stroke={Colors.cyanLight}
                      strokeWidth={11}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity={0.45}
                    />
                    <Polyline
                      points={bladeStr}
                      fill="none"
                      stroke="#FFFFFF"
                      strokeWidth={5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </>
                ) : null}
              </Svg>
            </View>

            {/* Sliced Emoji Halves */}
            {halves.map((h) => (
              <View
                key={h.id}
                pointerEvents="none"
                style={[
                  styles.emojiBox,
                  {
                    left: h.x - 18,
                    top: h.y - 18,
                    opacity: h.ttl / 28,
                    transform: [{ rotate: `${h.rot}deg` }, { scale: 0.72 }],
                  },
                ]}
              >
                <Text style={styles.emojiText}>{h.emoji}</Text>
              </View>
            ))}

            {/* Flying Real Fruit & Bomb Emojis */}
            {objects.map((obj) => (
              <View
                key={obj.id}
                pointerEvents="none"
                style={[
                  styles.emojiBox,
                  obj.isBomb ? styles.bombAura : null,
                  {
                    left: obj.x - 24,
                    top: obj.y - 24,
                    transform: [{ rotate: `${obj.rot}deg` }],
                  },
                ]}
              >
                <Text style={styles.emojiText}>
                  {obj.isBomb ? '💣' : FRUIT_TYPES[obj.typeIdx].emoji}
                </Text>
              </View>
            ))}

            {/* Floating Score Popups */}
            {popups.map((p) => (
              <View
                key={p.id}
                pointerEvents="none"
                style={[
                  styles.popupWrap,
                  { left: p.x - 35, top: p.y, opacity: p.ttl / 26 },
                ]}
              >
                <Text style={[styles.popupText, { color: p.color }]}>{p.text}</Text>
              </View>
            ))}
          </View>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={
            overlay.mode === 'intro'
              ? 'Fruit Slice Frenzy'
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : 'Frenzy Over!'
          }
          subtitle={
            overlay.mode === 'intro'
              ? '1. Swipe across flying 🍉🍊🍋🍓🍍🥝🍎 fruits!\n2. Chain quick slices for big Combo multipliers.\n3. Never slice 💣 Bombs or miss 3 fruits!'
              : overlay.mode === 'paused'
                ? 'Sharpen your blade and jump back in!'
                : `Juicy slicing! You scored ${score} points.`
          }
          score={overlay.mode === 'gameover' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Start Slicing'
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
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.sm,
  },
  heartsRow: {
    flexDirection: 'row',
    gap: 4,
  },
  comboPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.surface,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
  },
  comboPillHot: {
    backgroundColor: Colors.yellow,
    borderColor: Colors.orange,
  },
  comboText: {
    ...Typography.caption,
    color: Colors.textPrimary,
  },
  comboTextHot: {
    color: Colors.textDark,
    fontWeight: '900',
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
    backgroundColor: '#FFFBEB',
    borderRadius: Radii.xl,
    borderWidth: 3,
    borderColor: '#FDE68A',
    overflow: 'hidden',
  },
  emojiBox: {
    position: 'absolute',
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bombAura: {
    borderRadius: 24,
    backgroundColor: 'rgba(239, 68, 68, 0.2)',
    borderWidth: 2,
    borderColor: 'rgba(239, 68, 68, 0.55)',
  },
  emojiText: {
    fontSize: 38,
    lineHeight: 44,
  },
  popupWrap: {
    position: 'absolute',
    width: 70,
    alignItems: 'center',
  },
  popupText: {
    fontSize: 16,
    fontWeight: '900',
  },
});
