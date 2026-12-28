import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Dimensions,
  GestureResponderEvent,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { useTimeoutRegistry } from '@/hooks/useTimeoutRegistry';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';
import {
  AnimatedCatchBurst,
  AnimatedCatchPopup,
  CatchBurst,
  CatchPopup,
  FallingItem,
  ItemKind,
  LaneBackdrop,
  NeonPaddle,
  renderFallingItemSvg,
  renderSvgDefs,
} from './TwoHandsVisuals';

const { width: WINDOW_W, height: WINDOW_H } = Dimensions.get('window');
const ARENA_W = Math.min(WINDOW_W - 24, 392);
const LANE_GAP = 10;
const LANE_W = (ARENA_W - LANE_GAP) / 2;
const ARENA_H = Math.max(360, Math.min(450, WINDOW_H - 230));
const PADDLE_W = 68;
const PADDLE_Y = ARENA_H - 46;
const FEVER_THRESHOLD = 5;

export const TwoHandsChallengeGame: React.FC = () => {
  const router = useRouter();
  const { highScores, recordGameResult } = useBlinzo();

  const [leftX, setLeftX] = useState((LANE_W - PADDLE_W) / 2);
  const [rightX, setRightX] = useState((LANE_W - PADDLE_W) / 2);
  const [items, setItems] = useState<FallingItem[]>([]);
  const [bursts, setBursts] = useState<CatchBurst[]>([]);
  const [popups, setPopups] = useState<CatchPopup[]>([]);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [lives, setLives] = useState(3);
  const [leftShield, setLeftShield] = useState(false);
  const [rightShield, setRightShield] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);

  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const simRef = useRef({
    leftX: (LANE_W - PADDLE_W) / 2,
    rightX: (LANE_W - PADDLE_W) / 2,
    items: [] as FallingItem[],
    score: 0,
    combo: 0,
    lives: 3,
    leftShield: false,
    rightShield: false,
    nextId: 1,
    spawnAccum: 0,
    lastFrame: 0,
    playing: false,
    keys: { a: false, d: false, left: false, right: false },
  });

  const rafRef = useRef<number | null>(null);
  const arenaRef = useRef<React.ComponentRef<typeof View> | null>(null);
  const arenaOriginXRef = useRef(0);

  // Reanimated arena shake + danger flash
  const shakeX = useSharedValue(0);
  const dangerOpacity = useSharedValue(0);

  const arenaAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }],
  }));

  const dangerFlashStyle = useAnimatedStyle(() => ({
    opacity: dangerOpacity.value,
  }));

  const triggerBombFeedback = useCallback(() => {
    shakeX.value = withSequence(
      withTiming(-8, { duration: 40 }),
      withTiming(8, { duration: 40 }),
      withTiming(-5, { duration: 40 }),
      withTiming(5, { duration: 40 }),
      withTiming(0, { duration: 40 })
    );
    dangerOpacity.value = withSequence(
      withTiming(0.35, { duration: 60 }),
      withTiming(0, { duration: 240 })
    );
  }, [dangerOpacity, shakeX]);

  const { scheduleTimeout } = useTimeoutRegistry();
  const addEffect = useCallback(
    (lane: 'left' | 'right', x: number, y: number, text: string, color: string) => {
      const id = Date.now() + Math.random();
      setBursts((prev) => [...prev.slice(-5), { id, lane, x, y, color }]);
      setPopups((prev) => [...prev.slice(-5), { id: id + 0.1, lane, x, y, text, color }]);
      scheduleTimeout(() => {
        setBursts((prev) => prev.filter((b) => b.id !== id));
        setPopups((prev) => prev.filter((p) => p.id !== id + 0.1));
      }, 660);
    },
    [scheduleTimeout]
  );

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
      stopLoop();
      setOverlay({ visible: true, mode: 'paused' });
    }
  }, [stopLoop]);

  useAppStatePause(handleBackgroundPause, !overlay.visible);

  // Keyboard support on Web (A/D for Left Hand, ArrowLeft/ArrowRight for Right Hand)
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (down: boolean) => (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'a') simRef.current.keys.a = down;
      if (k === 'd') simRef.current.keys.d = down;
      if (e.key === 'ArrowLeft') simRef.current.keys.left = down;
      if (e.key === 'ArrowRight') simRef.current.keys.right = down;
    };
    const handleDown = onKey(true);
    const handleUp = onKey(false);
    window.addEventListener('keydown', handleDown);
    window.addEventListener('keyup', handleUp);
    return () => {
      window.removeEventListener('keydown', handleDown);
      window.removeEventListener('keyup', handleUp);
    };
  }, []);

  const endGame = useCallback(() => {
    const s = simRef.current;
    s.playing = false;
    stopLoop();
    AudioService.playEffect('gameover');
    const coinsEarned = Math.max(5, Math.floor(s.score / 3));
    recordGameResult({
      gameId: 'twoHands',
      score: s.score,
      coinsEarned,
      won: s.score >= 40,
    });
    setOverlay({ visible: true, mode: 'gameover', coinsEarned });
  }, [recordGameResult, stopLoop]);

  const startLoop = useCallback(() => {
    stopLoop();
    simRef.current.lastFrame = 0;

    const tick = (now: number) => {
      const s = simRef.current;
      if (!s.playing) return;

      const dt =
        s.lastFrame === 0
          ? 1
          : Math.min(2.2, Math.max(0.4, (now - s.lastFrame) / 16.667));
      s.lastFrame = now;

      // Apply keyboard movement if held on Web
      const keyStep = 6.2 * dt;
      if (s.keys.a) {
        s.leftX = Math.max(4, s.leftX - keyStep);
        setLeftX(s.leftX);
      }
      if (s.keys.d) {
        s.leftX = Math.min(LANE_W - PADDLE_W - 4, s.leftX + keyStep);
        setLeftX(s.leftX);
      }
      if (s.keys.left) {
        s.rightX = Math.max(4, s.rightX - keyStep);
        setRightX(s.rightX);
      }
      if (s.keys.right) {
        s.rightX = Math.min(LANE_W - PADDLE_W - 4, s.rightX + keyStep);
        setRightX(s.rightX);
      }

      s.spawnAccum += dt;
      const spawnEvery = Math.max(24, 42 - Math.floor(s.score / 14));
      if (s.spawnAccum >= spawnEvery) {
        s.spawnAccum = 0;
        const lane: 'left' | 'right' = Math.random() < 0.5 ? 'left' : 'right';
        const roll = Math.random();
        const needsHeart = s.lives < 3 && roll < 0.05;
        const needsShield = !(lane === 'left' ? s.leftShield : s.rightShield) && roll >= 0.05 && roll < 0.11;

        let kind: ItemKind = 'star';
        if (needsHeart) kind = 'heart';
        else if (needsShield) kind = 'shield';
        else if (roll < 0.31) kind = 'bomb';
        else if (roll < 0.49) kind = 'gem';

        const speed = Math.min(5.6, 2.4 + s.score * 0.016);
        s.nextId += 1;
        s.items.push({
          id: s.nextId,
          lane,
          x: 22 + Math.random() * (LANE_W - 44),
          y: -22,
          kind,
          speed,
          rot: 0,
          rotSpeed: kind === 'star' || kind === 'gem' ? (Math.random() > 0.5 ? 2.4 : -2.4) : 0,
        });
      }

      const nextItems: FallingItem[] = [];
      for (const item of s.items) {
        item.y += item.speed * dt;
        item.rot = (item.rot + item.rotSpeed * dt) % 360;

        const paddleX = item.lane === 'left' ? s.leftX : s.rightX;
        const hitY = item.y + 14 >= PADDLE_Y && item.y - 14 <= PADDLE_Y + 20;
        const hitX = item.x + 14 >= paddleX && item.x - 14 <= paddleX + PADDLE_W;

        if (hitY && hitX) {
          if (item.kind === 'bomb') {
            const hasShield = item.lane === 'left' ? s.leftShield : s.rightShield;
            if (hasShield) {
              if (item.lane === 'left') {
                s.leftShield = false;
                setLeftShield(false);
              } else {
                s.rightShield = false;
                setRightShield(false);
              }
              AudioService.playEffect('pop');
              void AudioService.playHaptic('medium');
              addEffect(item.lane, item.x, PADDLE_Y, 'SHIELDED!', '#34D399');
            } else {
              s.lives -= 1;
              s.combo = 0;
              setLives(s.lives);
              setCombo(0);
              setShowConfetti(false);
              triggerBombFeedback();
              AudioService.playEffect('gameover');
              addEffect(item.lane, item.x, PADDLE_Y, '-1 LIFE!', '#F87171');
              if (s.lives <= 0) {
                endGame();
                return;
              }
            }
          } else if (item.kind === 'shield') {
            if (item.lane === 'left') {
              s.leftShield = true;
              setLeftShield(true);
            } else {
              s.rightShield = true;
              setRightShield(true);
            }
            AudioService.playEffect('success');
            addEffect(item.lane, item.x, PADDLE_Y, 'SHIELD!', '#34D399');
          } else if (item.kind === 'heart') {
            s.lives = Math.min(3, s.lives + 1);
            setLives(s.lives);
            AudioService.playEffect('success');
            addEffect(item.lane, item.x, PADDLE_Y, '+1 LIFE!', '#FB7185');
          } else {
            s.combo += 1;
            const isFever = s.combo >= FEVER_THRESHOLD;
            const basePts = item.kind === 'gem' ? 10 : 5;
            const pts = basePts * (isFever ? 2 : 1) + (s.combo > 2 ? 2 : 0);
            s.score += pts;
            setCombo(s.combo);
            setScore(s.score);
            if (s.combo > 0 && s.combo % 10 === 0) {
              setShowConfetti(true);
              scheduleTimeout(() => setShowConfetti(false), 1200);
            }
            AudioService.playEffect('coin');
            addEffect(
              item.lane,
              item.x,
              PADDLE_Y,
              isFever ? `+${pts} 2X!` : `+${pts}`,
              item.kind === 'gem' ? '#67E8F9' : '#FDE047'
            );
          }
          continue;
        }

        if (item.y > ARENA_H + 24) {
          if (item.kind === 'star' || item.kind === 'gem') {
            s.combo = 0;
            setCombo(0);
          }
          continue;
        }
        nextItems.push(item);
      }

      s.items = nextItems;
      setItems(nextItems.map((it) => ({ ...it })));
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [addEffect, endGame, stopLoop, triggerBombFeedback]);

  const resetGame = useCallback(
    (showIntro = false) => {
      stopLoop();
      const mid = (LANE_W - PADDLE_W) / 2;
      simRef.current = {
        leftX: mid,
        rightX: mid,
        items: [],
        score: 0,
        combo: 0,
        lives: 3,
        leftShield: false,
        rightShield: false,
        nextId: 1,
        spawnAccum: 0,
        lastFrame: 0,
        playing: !showIntro,
        keys: { a: false, d: false, left: false, right: false },
      };
      setLeftX(mid);
      setRightX(mid);
      setItems([]);
      setBursts([]);
      setPopups([]);
      setScore(0);
      setCombo(0);
      setLives(3);
      setLeftShield(false);
      setRightShield(false);
      setShowConfetti(false);
      setOverlay({ visible: showIntro, mode: 'intro' });
      if (!showIntro) startLoop();
    },
    [startLoop, stopLoop]
  );

  /**
   * True Multi-Touch Handler:
   * Reads `e.nativeEvent.touches` so BOTH thumbs can steer Left & Right lanes simultaneously.
   */
  const handleMultiTouch = (e: GestureResponderEvent) => {
    const s = simRef.current;
    if (!s.playing) return;

    const touches =
      e.nativeEvent.touches && e.nativeEvent.touches.length > 0
        ? e.nativeEvent.touches
        : [e.nativeEvent];

    let originX = arenaOriginXRef.current;
    if (Platform.OS === 'web' && arenaRef.current) {
      const el = arenaRef.current as unknown as {
        getBoundingClientRect?: () => { left: number };
      };
      if (typeof el.getBoundingClientRect === 'function') {
        originX = el.getBoundingClientRect().left;
      }
    }

    for (let i = 0; i < touches.length; i++) {
      const t = touches[i];
      const arenaX = t.pageX - originX;
      if (arenaX < LANE_W + LANE_GAP / 2) {
        const clamped = Math.max(4, Math.min(LANE_W - PADDLE_W - 4, arenaX - PADDLE_W / 2));
        s.leftX = clamped;
        setLeftX(clamped);
      } else {
        const rightLocalX = arenaX - (LANE_W + LANE_GAP);
        const clamped = Math.max(4, Math.min(LANE_W - PADDLE_W - 4, rightLocalX - PADDLE_W / 2));
        s.rightX = clamped;
        setRightX(clamped);
      }
    }
  };

  const fever = combo >= FEVER_THRESHOLD;

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Two Hands"
          levelLabel={`BEST ${Math.max(highScores.twoHands, score)}`}
          score={score}
          accentColor={Colors.coral}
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
          <View style={[styles.comboPill, fever && styles.comboPillFever]}>
            <Ionicons
              name={fever ? 'flame' : 'sparkles'}
              size={13}
              color={fever ? '#D97706' : Colors.electricBlue}
            />
            <Text style={[styles.comboText, fever && { color: '#92400E' }]}>
              {fever
                ? `FEVER 2X • x${combo}`
                : combo > 1
                  ? `Combo x${combo}`
                  : 'Catch Stars & Gems'}
            </Text>
          </View>
        </View>

        <View style={styles.arenaWrap}>
          <Animated.View style={arenaAnimStyle}>
            <View
              ref={arenaRef}
              onLayout={() => {
                arenaRef.current?.measureInWindow((wx) => {
                  arenaOriginXRef.current = wx;
                });
              }}
              style={styles.arena}
              onStartShouldSetResponder={() => true}
              onMoveShouldSetResponder={() => true}
              onResponderGrant={(e) => {
                arenaRef.current?.measureInWindow((wx) => {
                  arenaOriginXRef.current = wx;
                });
                handleMultiTouch(e);
              }}
              onResponderMove={handleMultiTouch}
            >
              <ConfettiBurst active={showConfetti} />

              {/* Left Lane */}
              <View
                pointerEvents="none"
                style={[
                  styles.lane,
                  styles.leftLane,
                  Shadows.floating,
                  fever && styles.feverLaneBorder,
                ]}
              >
                <LaneBackdrop side="left" fever={fever} />
                <View style={styles.laneHeader}>
                  <Text style={styles.laneLabel}>LEFT THUMB</Text>
                  {leftShield ? (
                    <View style={styles.shieldTag}>
                      <Ionicons name="shield-checkmark" size={11} color="#10B981" />
                    </View>
                  ) : null}
                </View>

                <Svg width={LANE_W} height={ARENA_H} style={StyleSheet.absoluteFill}>
                  {renderSvgDefs()}
                  {items.filter((i) => i.lane === 'left').map(renderFallingItemSvg)}
                </Svg>

                {bursts
                  .filter((b) => b.lane === 'left')
                  .map((b) => (
                    <AnimatedCatchBurst key={b.id} burst={b} />
                  ))}
                {popups
                  .filter((p) => p.lane === 'left')
                  .map((p) => (
                    <AnimatedCatchPopup key={p.id} popup={p} />
                  ))}

                <NeonPaddle
                  side="left"
                  x={leftX}
                  y={PADDLE_Y}
                  width={PADDLE_W}
                  shielded={leftShield}
                  fever={fever}
                />
                <Text style={styles.thumbZoneText}>SLIDE HERE</Text>
              </View>

              {/* Right Lane */}
              <View
                pointerEvents="none"
                style={[
                  styles.lane,
                  styles.rightLane,
                  Shadows.floating,
                  fever && styles.feverLaneBorder,
                ]}
              >
                <LaneBackdrop side="right" fever={fever} />
                <View style={styles.laneHeader}>
                  <Text style={styles.laneLabel}>RIGHT THUMB</Text>
                  {rightShield ? (
                    <View style={styles.shieldTag}>
                      <Ionicons name="shield-checkmark" size={11} color="#10B981" />
                    </View>
                  ) : null}
                </View>

                <Svg width={LANE_W} height={ARENA_H} style={StyleSheet.absoluteFill}>
                  {renderSvgDefs()}
                  {items.filter((i) => i.lane === 'right').map(renderFallingItemSvg)}
                </Svg>

                {bursts
                  .filter((b) => b.lane === 'right')
                  .map((b) => (
                    <AnimatedCatchBurst key={b.id} burst={b} />
                  ))}
                {popups
                  .filter((p) => p.lane === 'right')
                  .map((p) => (
                    <AnimatedCatchPopup key={p.id} popup={p} />
                  ))}

                <NeonPaddle
                  side="right"
                  x={rightX}
                  y={PADDLE_Y}
                  width={PADDLE_W}
                  shielded={rightShield}
                  fever={fever}
                />
                <Text style={styles.thumbZoneText}>SLIDE HERE</Text>
              </View>

              {/* Bomb Danger Flash Overlay */}
              <Animated.View
                pointerEvents="none"
                style={[StyleSheet.absoluteFill, styles.dangerFlash, dangerFlashStyle]}
              />
            </View>
          </Animated.View>

          {Platform.OS === 'web' ? (
            <Text style={styles.webHint}>PC Tip: Use A/D (Left) & ←/→ (Right) keys together!</Text>
          ) : null}
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={
            overlay.mode === 'intro'
              ? 'Two Hands Challenge'
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : 'Challenge Over!'
          }
          subtitle={
            overlay.mode === 'intro'
              ? 'Slide BOTH thumbs simultaneously!\n• Stars (+5) & Gems (+10) — reach 5 Combo for 2x FEVER!\n• Catch Shields & Hearts, dodge Red Bombs!'
              : overlay.mode === 'paused'
                ? 'Shake out your thumbs and jump back in!'
                : `Great coordination! You scored ${score} points.`
          }
          score={overlay.mode === 'gameover' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Start Challenge'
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
    gap: 5,
    backgroundColor: Colors.surface,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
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
  comboPillFever: {
    backgroundColor: '#FEF08A',
    borderColor: '#F59E0B',
  },
  comboText: {
    ...Typography.badge,
    fontSize: 11,
    color: Colors.textPrimary,
  },
  arenaWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: Spacing.md,
  },
  arena: {
    width: ARENA_W,
    height: ARENA_H,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  lane: {
    width: LANE_W,
    height: ARENA_H,
    borderRadius: Radii.xl,
    borderWidth: 2,
    overflow: 'hidden',
  },
  leftLane: {
    borderColor: 'rgba(251, 113, 133, 0.55)',
  },
  rightLane: {
    borderColor: 'rgba(56, 189, 248, 0.55)',
  },
  feverLaneBorder: {
    borderColor: '#FACC15',
    borderWidth: 2.5,
  },
  laneHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    marginTop: 10,
    zIndex: 5,
  },
  laneLabel: {
    ...Typography.badge,
    color: 'rgba(255, 255, 255, 0.68)',
    fontSize: 10,
    letterSpacing: 0.8,
  },
  shieldTag: {
    backgroundColor: 'rgba(16, 185, 129, 0.25)',
    borderRadius: 999,
    padding: 2,
  },
  thumbZoneText: {
    position: 'absolute',
    bottom: 8,
    left: 0,
    right: 0,
    textAlign: 'center',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: 'rgba(255, 255, 255, 0.28)',
  },
  dangerFlash: {
    backgroundColor: '#EF4444',
    borderRadius: Radii.xl,
  },
  webHint: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginTop: Spacing.xs,
  },
});
