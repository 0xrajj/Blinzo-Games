import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  GestureResponderEvent,
  LayoutChangeEvent,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Typography } from '@/theme';
import {
  BounceMark,
  BounceRipple,
  RealisticTennisBall,
  RealisticTennisCourt,
  TennisNet,
  TennisRacket,
} from './TennisVisuals';

const PADDLE_W = 92;
const PADDLE_H = 18;
const BALL_R = 12;
const WIN_SCORE = 7;
const GRAVITY = 0.21;

export const Tennis2PGame: React.FC = () => {
  const router = useRouter();
  const { recordGameResult, selectedPlayMode, selectedDifficulty } = useBlinzo();
  const isBotMode = selectedPlayMode === 'bot';

  const [size, setSize] = useState({ w: 360, h: 520 });
  const sizeRef = useRef({ w: 360, h: 520 });

  const [p1Score, setP1Score] = useState(0);
  const [p2Score, setP2Score] = useState(0);
  const [callout, setCallout] = useState<string | null>(null);
  const [bounces, setBounces] = useState<BounceMark[]>([]);
  const [showConfetti, setShowConfetti] = useState(false);

  const p1XVal = useSharedValue(180 - PADDLE_W / 2);
  const p1YVal = useSharedValue(482);
  const p2XVal = useSharedValue(180 - PADDLE_W / 2);
  const bxVal = useSharedValue(180 - BALL_R);
  const byVal = useSharedValue(260 - BALL_R);
  const bScaleVal = useSharedValue(1);
  const sxVal = useSharedValue(180 - BALL_R);
  const syVal = useSharedValue(260 - BALL_R);
  const sScaleVal = useSharedValue(1);
  const sOpacityVal = useSharedValue(0.35);

  const p1Style = useAnimatedStyle(() => ({
    transform: [{ translateX: p1XVal.value }, { translateY: p1YVal.value }],
  }));
  const p2Style = useAnimatedStyle(() => ({
    transform: [{ translateX: p2XVal.value }, { translateY: 22 }],
  }));
  const ballStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: bxVal.value },
      { translateY: byVal.value },
      { scale: bScaleVal.value },
    ],
  }));
  const shadowStyle = useAnimatedStyle(() => ({
    opacity: sOpacityVal.value,
    transform: [
      { translateX: sxVal.value },
      { translateY: syVal.value },
      { scale: sScaleVal.value },
    ],
  }));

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
    p2X: 180,
    bx: 180,
    by: 260,
    bz: 28,
    vx: 2.6,
    vy: 5.4,
    vz: 3.4,
    bouncesOnSide: 0,
    lastSide: 'bottom' as 'top' | 'bottom',
    servePauseUntil: 0,
    p1Score: 0,
    p2Score: 0,
    lastTime: 0,
  });

  const keysRef = useRef<Record<string, boolean>>({});
  const rafRef = useRef<number | null>(null);
  const calloutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showCallout = useCallback((msg: string) => {
    setCallout(msg);
    if (calloutTimerRef.current) clearTimeout(calloutTimerRef.current);
    calloutTimerRef.current = setTimeout(() => setCallout(null), 1100);
  }, []);

  const addBounceMark = useCallback((x: number, y: number) => {
    const id = Date.now() + Math.random();
    setBounces((prev) => [...prev.slice(-3), { id, x, y }]);
    setTimeout(() => {
      setBounces((prev) => prev.filter((b) => b.id !== id));
    }, 380);
  }, []);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopLoop();
      if (calloutTimerRef.current) clearTimeout(calloutTimerRef.current);
    };
  }, [stopLoop]);

  const handleBackgroundPause = useCallback(() => {
    if (simRef.current.playing) {
      simRef.current.playing = false;
      setOverlay({ visible: true, mode: 'paused' });
    }
  }, []);
  useAppStatePause(handleBackgroundPause, !overlay.visible);

  const serveBall = useCallback((towardsPlayer: 1 | 2) => {
    const { w, h } = sizeRef.current;
    const s = simRef.current;
    s.bx = w / 2;
    s.by = h / 2;
    s.bz = 36;
    const angle = (Math.random() - 0.5) * 0.72;
    const spd = 5.4;
    s.vx = Math.sin(angle) * spd;
    s.vy = (towardsPlayer === 1 ? 1 : -1) * Math.cos(angle) * spd;
    s.vz = 3.2;
    s.bouncesOnSide = 0;
    s.lastSide = towardsPlayer === 1 ? 'bottom' : 'top';
    s.servePauseUntil = Date.now() + 450;
  }, []);

  const syncNodes = useCallback(() => {
    const s = simRef.current;
    const { h } = sizeRef.current;
    p1XVal.value = s.p1X - PADDLE_W / 2;
    p1YVal.value = h - 54;
    p2XVal.value = s.p2X - PADDLE_W / 2;

    const visualY = s.by - s.bz * 0.68;
    bxVal.value = s.bx - BALL_R;
    byVal.value = visualY - BALL_R;
    bScaleVal.value = 1 + Math.min(0.42, s.bz * 0.0065);

    sxVal.value = s.bx - BALL_R;
    syVal.value = s.by - BALL_R * 0.4;
    sScaleVal.value = Math.max(0.48, 1 - s.bz * 0.007);
    sOpacityVal.value = Math.max(0.14, 0.38 - s.bz * 0.003);
  }, [bScaleVal, bxVal, byVal, p1XVal, p1YVal, p2XVal, sOpacityVal, sScaleVal, sxVal, syVal]);

  const resetMatch = useCallback(
    (showIntro = false) => {
      const { w, h } = sizeRef.current;
      simRef.current = {
        playing: !showIntro,
        p1X: w / 2,
        p2X: w / 2,
        bx: w / 2,
        by: h / 2,
        bz: 36,
        vx: 2.4,
        vy: 5.2,
        vz: 3.2,
        bouncesOnSide: 0,
        lastSide: 'bottom',
        servePauseUntil: showIntro ? 0 : Date.now() + 350,
        p1Score: 0,
        p2Score: 0,
        lastTime: 0,
      };
      setP1Score(0);
      setP2Score(0);
      setCallout(null);
      setBounces([]);
      setShowConfetti(false);
      setOverlay({ visible: showIntro, mode: 'intro' });
      requestAnimationFrame(syncNodes);
    },
    [syncNodes]
  );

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

  const awardPoint = useCallback(
    (winner: 1 | 2, reason: string) => {
      const s = simRef.current;
      showCallout(reason);

      if (winner === 2) {
        s.p2Score += 1;
        setP2Score(s.p2Score);
        AudioService.playEffect('coin');
        if (s.p2Score >= WIN_SCORE) {
          s.playing = false;
          setShowConfetti(true);
          AudioService.playEffect('victory');
          recordGameResult({ gameId: 'tennis2p', score: 150, coinsEarned: 30, won: true });
          setOverlay({
            visible: true,
            mode: 'victory',
            title: isBotMode ? 'Bot Wins!' : 'Player 2 (Top) Wins!',
            subtitle: `Final Score: ${s.p2Score} – ${s.p1Score}`,
            coinsEarned: 30,
          });
          return;
        }
        serveBall(1);
      } else {
        s.p1Score += 1;
        setP1Score(s.p1Score);
        AudioService.playEffect('coin');
        if (s.p1Score >= WIN_SCORE) {
          s.playing = false;
          setShowConfetti(true);
          AudioService.playEffect('victory');
          recordGameResult({ gameId: 'tennis2p', score: 150, coinsEarned: 30, won: true });
          setOverlay({
            visible: true,
            mode: 'victory',
            title: 'Player 1 (Bottom) Wins!',
            subtitle: `Final Score: ${s.p1Score} – ${s.p2Score}`,
            coinsEarned: 30,
          });
          return;
        }
        serveBall(2);
      }
    },
    [isBotMode, recordGameResult, serveBall, showCallout]
  );

  useEffect(() => {
    const tick = (now: number) => {
      const s = simRef.current;
      const { w, h } = sizeRef.current;
      const p1Y = h - 40;
      const p2Y = 40;
      const netY = h / 2;

      if (s.playing) {
        if (s.lastTime === 0) s.lastTime = now;
        const dt = Math.min(0.05, (now - s.lastTime) / 1000);
        s.lastTime = now;
        const step = dt * 60;

        if (keysRef.current['a']) s.p1X -= 7.2 * step;
        if (keysRef.current['d']) s.p1X += 7.2 * step;
        if (isBotMode) {
          const botMax =
            (selectedDifficulty === 'easy' ? 3.4 : selectedDifficulty === 'hard' ? 7.8 : 5.4) * step;
          const diff = s.bx - s.p2X;
          s.p2X += Math.max(-botMax, Math.min(botMax, diff * 0.15 * step));
        } else {
          if (keysRef.current['arrowleft']) s.p2X -= 7.2 * step;
          if (keysRef.current['arrowright']) s.p2X += 7.2 * step;
        }

        s.p1X = Math.max(PADDLE_W / 2 + 12, Math.min(w - PADDLE_W / 2 - 12, s.p1X));
        s.p2X = Math.max(PADDLE_W / 2 + 12, Math.min(w - PADDLE_W / 2 - 12, s.p2X));

        if (Date.now() >= s.servePauseUntil) {
          s.bx += s.vx * step;
          s.by += s.vy * step;
          s.vz -= GRAVITY * step;
          s.bz += s.vz * step;

          // Track which half the ball is on; reset bounce count when crossing the net
          const currentSide: 'top' | 'bottom' = s.by < netY ? 'top' : 'bottom';
          if (currentSide !== s.lastSide) {
            s.lastSide = currentSide;
            s.bouncesOnSide = 0;
          }

          // Court Bounce / Tip Detection (1 bounce allowed per side; 2nd bounce = FOUL!)
          if (s.bz <= 0) {
            s.bz = 0;
            s.bouncesOnSide += 1;
            addBounceMark(s.bx, s.by);

            if (s.bouncesOnSide >= 2) {
              // Double-bounce foul!
              AudioService.playEffect('gameover');
              const pointWinner: 1 | 2 = currentSide === 'bottom' ? 2 : 1;
              awardPoint(pointWinner, 'DOUBLE BOUNCE! FOUL!');
              syncNodes();
              rafRef.current = requestAnimationFrame(tick);
              return;
            }

            s.vz = Math.max(3.6, Math.abs(s.vz) * 0.72);
            AudioService.playEffect('tap');
          }

          // Sideline bounce
          if (s.bx - BALL_R <= 14) {
            s.bx = 14 + BALL_R;
            s.vx = Math.abs(s.vx);
            AudioService.playEffect('tap');
          } else if (s.bx + BALL_R >= w - 14) {
            s.bx = w - 14 - BALL_R;
            s.vx = -Math.abs(s.vx);
            AudioService.playEffect('tap');
          }

          // Bottom Racket (Player 1)
          if (
            s.vy > 0 &&
            s.by + BALL_R >= p1Y - PADDLE_H / 2 &&
            s.by - BALL_R <= p1Y + PADDLE_H / 2 &&
            Math.abs(s.bx - s.p1X) <= PADDLE_W / 2 + BALL_R * 0.65
          ) {
            const hitOffset = (s.bx - s.p1X) / (PADDLE_W / 2);
            const speed = Math.min(9.6, Math.max(5.8, Math.hypot(s.vx, s.vy) * 1.03));
            const angle = hitOffset * 0.95;
            s.vx = Math.sin(angle) * speed;
            s.vy = -Math.cos(angle) * speed;
            s.vz = 5.4;
            s.bz = Math.max(s.bz, 6);
            s.bouncesOnSide = 0;
            s.by = p1Y - PADDLE_H / 2 - BALL_R - 1;
            AudioService.playEffect('pop');
          }

          // Top Racket (Player 2)
          if (
            s.vy < 0 &&
            s.by - BALL_R <= p2Y + PADDLE_H / 2 &&
            s.by + BALL_R >= p2Y - PADDLE_H / 2 &&
            Math.abs(s.bx - s.p2X) <= PADDLE_W / 2 + BALL_R * 0.65
          ) {
            const hitOffset = (s.bx - s.p2X) / (PADDLE_W / 2);
            const speed = Math.min(9.6, Math.max(5.8, Math.hypot(s.vx, s.vy) * 1.03));
            const angle = hitOffset * 0.95;
            s.vx = Math.sin(angle) * speed;
            s.vy = Math.cos(angle) * speed;
            s.vz = 5.4;
            s.bz = Math.max(s.bz, 6);
            s.bouncesOnSide = 0;
            s.by = p2Y + PADDLE_H / 2 + BALL_R + 1;
            AudioService.playEffect('pop');
          }

          // Past baseline
          if (s.by > h + 16) {
            awardPoint(2, 'OUT! POINT P2');
          } else if (s.by < -16) {
            awardPoint(1, 'OUT! POINT P1');
          }
        }

        syncNodes();
      } else {
        s.lastTime = 0;
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return stopLoop;
  }, [addBounceMark, awardPoint, isBotMode, selectedDifficulty, stopLoop, syncNodes]);

  const handleTouch = (e: GestureResponderEvent) => {
    if (!simRef.current.playing) return;
    const { w, h } = sizeRef.current;
    const touches = e.nativeEvent.touches?.length
      ? e.nativeEvent.touches
      : [e.nativeEvent];

    for (const t of touches) {
      const tx = Math.max(PADDLE_W / 2 + 12, Math.min(w - PADDLE_W / 2 - 12, t.locationX));
      if (isBotMode || t.locationY >= h / 2) {
        simRef.current.p1X = tx;
      } else {
        simRef.current.p2X = tx;
      }
    }
  };

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 60 && height > 120) {
      sizeRef.current = { w: width, h: height };
      setSize({ w: width, h: height });
      if (!simRef.current.playing && simRef.current.p1Score === 0 && simRef.current.p2Score === 0) {
        simRef.current.p1X = width / 2;
        simRef.current.p2X = width / 2;
        simRef.current.bx = width / 2;
        simRef.current.by = height / 2;
        requestAnimationFrame(syncNodes);
      }
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#0F172A' }}>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Tennis 2P"
          levelLabel={`P2 ${p2Score} – ${p1Score} P1`}
          score={p1Score + p2Score}
          accentColor={Colors.mint}
          onPause={() => {
            simRef.current.playing = false;
            setOverlay({ visible: true, mode: 'paused' });
          }}
          onRestart={() => resetMatch(false)}
        />

        <View
          style={styles.fullCourt}
          onLayout={onLayout}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={handleTouch}
          onResponderMove={handleTouch}
          {...(Platform.OS === 'web'
            ? ({
                onPointerMove: (e: { nativeEvent: { offsetX: number; offsetY: number } }) => {
                  if (!simRef.current.playing) return;
                  const { w, h } = sizeRef.current;
                  const tx = Math.max(
                    PADDLE_W / 2 + 12,
                    Math.min(w - PADDLE_W / 2 - 12, e.nativeEvent.offsetX)
                  );
                  if (isBotMode || e.nativeEvent.offsetY >= h / 2) {
                    simRef.current.p1X = tx;
                  } else {
                    simRef.current.p2X = tx;
                  }
                },
              } as Record<string, unknown>)
            : {})}
        >
          <ConfettiBurst active={showConfetti} />
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <RealisticTennisCourt w={size.w} h={size.h} />

            {/* Bounce Ripples */}
            {bounces.map((b) => (
              <BounceRipple key={b.id} mark={b} />
            ))}

            {/* Real Center Net */}
            <TennisNet w={size.w} h={size.h} />

            {/* P2 Top Racket */}
            <Animated.View style={[styles.racketWrap, p2Style]}>
              <TennisRacket
                width={PADDLE_W}
                height={PADDLE_H}
                color="#E11D48"
                accent="#FB7185"
                isTop
              />
            </Animated.View>

            {/* P1 Bottom Racket */}
            <Animated.View style={[styles.racketWrap, p1Style]}>
              <TennisRacket
                width={PADDLE_W}
                height={PADDLE_H}
                color="#2563EB"
                accent="#38BDF8"
              />
            </Animated.View>

            {/* Ball Ground Shadow */}
            <Animated.View style={[styles.ballShadow, shadowStyle]} />

            {/* 3D Optic-Yellow Tennis Ball */}
            <Animated.View style={[styles.ballWrap, ballStyle]}>
              <RealisticTennisBall radius={BALL_R} />
            </Animated.View>

            {/* Score Tags */}
            <View style={[styles.scoreTag, styles.scoreTop]}>
              <Text style={styles.scoreTagText}>
                {isBotMode ? 'BOT' : 'P2'}: {p2Score}
              </Text>
            </View>
            <View style={[styles.scoreTag, styles.scoreBottom]}>
              <Text style={styles.scoreTagText}>P1: {p1Score}</Text>
            </View>

            {/* Foul / Point Callout */}
            {callout ? (
              <View style={styles.calloutBanner}>
                <Text style={styles.calloutText}>{callout}</Text>
              </View>
            ) : null}
          </View>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={overlay.title ?? (overlay.mode === 'intro' ? 'Grand Slam Tennis' : 'Match Paused')}
          subtitle={
            overlay.subtitle ??
            (overlay.mode === 'intro'
              ? 'Real tennis rules! The ball can bounce ONLY ONCE per side — if it bounces twice on your side, it’s a Double Bounce Foul! First to 7 wins.'
              : 'Ready to resume the rally?')
          }
          coinsEarned={overlay.coinsEarned}
          stars={overlay.mode === 'victory' ? 3 : undefined}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Start Match'
              : overlay.mode === 'paused'
                ? 'Resume'
                : 'Rematch'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro' || overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
              simRef.current.playing = true;
            } else {
              resetMatch(false);
            }
          }}
          secondaryLabel={overlay.mode === 'paused' ? 'Restart' : undefined}
          onSecondary={overlay.mode === 'paused' ? () => resetMatch(false) : undefined}
          tertiaryLabel={overlay.mode !== 'intro' ? 'Back to Hub' : undefined}
          onTertiary={overlay.mode !== 'intro' ? () => router.back() : undefined}
        />
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  fullCourt: {
    flex: 1,
    width: '100%',
  },
  racketWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  ballShadow: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: BALL_R * 2,
    height: BALL_R * 0.9,
    borderRadius: BALL_R,
    backgroundColor: '#000000',
  },
  ballWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: BALL_R * 2,
    height: BALL_R * 2,
  },
  scoreTag: {
    position: 'absolute',
    right: 20,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  scoreTop: { top: 22 },
  scoreBottom: { bottom: 22 },
  scoreTagText: {
    ...Typography.badge,
    color: '#FFFFFF',
    fontSize: 12,
  },
  calloutBanner: {
    position: 'absolute',
    top: '44%',
    alignSelf: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    borderWidth: 2,
    borderColor: '#FACC15',
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: Radii.pill,
  },
  calloutText: {
    ...Typography.badge,
    color: '#FDE047',
    fontSize: 14,
    letterSpacing: 0.8,
  },
});
