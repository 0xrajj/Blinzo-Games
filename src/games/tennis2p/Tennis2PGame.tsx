import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GestureResponderEvent, LayoutChangeEvent, Platform, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import Svg, {
  Defs,
  Line,
  LinearGradient as SvgLinearGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Spacing, Typography } from '@/theme';

const PADDLE_W = 94;
const PADDLE_H = 16;
const BALL_R = 11;
const WIN_SCORE = 7;

const StaticTennisCourt = React.memo<{ w: number; h: number }>(({ w, h }) => (
  <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
    <Defs>
      <SvgLinearGradient id="courtGrad" x1="0" y1="0" x2="0" y2="1">
        <Stop offset="0%" stopColor="#065F46" />
        <Stop offset="50%" stopColor="#047857" />
        <Stop offset="100%" stopColor="#065F46" />
      </SvgLinearGradient>
    </Defs>
    <Rect x={0} y={0} width={w} height={h} fill="url(#courtGrad)" />
    <Rect
      x={10}
      y={10}
      width={Math.max(10, w - 20)}
      height={Math.max(10, h - 20)}
      fill="none"
      stroke="rgba(255,255,255,0.6)"
      strokeWidth={3}
    />
    <Line
      x1={10}
      y1={h / 2}
      x2={w - 10}
      y2={h / 2}
      stroke="#FFFFFF"
      strokeWidth={4}
      strokeDasharray="10 6"
    />
    <Line
      x1={w / 2}
      y1={h * 0.22}
      x2={w / 2}
      y2={h * 0.78}
      stroke="rgba(255,255,255,0.35)"
      strokeWidth={2}
    />
  </Svg>
));

export const Tennis2PGame: React.FC = () => {
  const router = useRouter();
  const { recordGameResult, selectedPlayMode, selectedDifficulty } = useBlinzo();
  const isBotMode = selectedPlayMode === 'bot';

  const [size, setSize] = useState({ w: 360, h: 520 });
  const sizeRef = useRef({ w: 360, h: 520 });

  const [p1Score, setP1Score] = useState(0);
  const [p2Score, setP2Score] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);

  const p1XVal = useSharedValue(180 - PADDLE_W / 2);
  const p1YVal = useSharedValue(482);
  const p2XVal = useSharedValue(180 - PADDLE_W / 2);
  const bxVal = useSharedValue(180 - BALL_R);
  const byVal = useSharedValue(260 - BALL_R);

  const p1Style = useAnimatedStyle(() => ({
    transform: [{ translateX: p1XVal.value }, { translateY: p1YVal.value }],
  }));
  const p2Style = useAnimatedStyle(() => ({
    transform: [{ translateX: p2XVal.value }, { translateY: 38 - PADDLE_H / 2 }],
  }));
  const ballStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: bxVal.value }, { translateY: byVal.value }],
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
    vx: 3.4,
    vy: 5.2,
    p1Score: 0,
    p2Score: 0,
    lastTime: 0,
  });

  const keysRef = useRef<Record<string, boolean>>({});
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

  const serveBall = useCallback((towardsPlayer: 1 | 2) => {
    const { w, h } = sizeRef.current;
    const s = simRef.current;
    s.bx = w / 2;
    s.by = h / 2;
    const angle = (Math.random() - 0.5) * 0.9;
    const spd = 5.6;
    s.vx = Math.sin(angle) * spd;
    s.vy = (towardsPlayer === 1 ? 1 : -1) * Math.cos(angle) * spd;
  }, []);

  const syncNodes = useCallback(() => {
    const s = simRef.current;
    const { h } = sizeRef.current;
    p1XVal.value = s.p1X - PADDLE_W / 2;
    p1YVal.value = h - 38 - PADDLE_H / 2;
    p2XVal.value = s.p2X - PADDLE_W / 2;
    bxVal.value = s.bx - BALL_R;
    byVal.value = s.by - BALL_R;
  }, [bxVal, byVal, p1XVal, p1YVal, p2XVal]);

  const resetMatch = useCallback(
    (showIntro = false) => {
      const { w, h } = sizeRef.current;
      simRef.current = {
        playing: !showIntro,
        p1X: w / 2,
        p2X: w / 2,
        bx: w / 2,
        by: h / 2,
        vx: 3.2,
        vy: 5.2,
        p1Score: 0,
        p2Score: 0,
        lastTime: 0,
      };
      setP1Score(0);
      setP2Score(0);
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

  useEffect(() => {
    const tick = (now: number) => {
      const s = simRef.current;
      const { w, h } = sizeRef.current;
      const p1Y = h - 38;
      const p2Y = 38;

      if (s.playing) {
        if (s.lastTime === 0) s.lastTime = now;
        const dt = Math.min(0.05, (now - s.lastTime) / 1000);
        s.lastTime = now;
        const step = dt * 60;

        if (keysRef.current['a']) s.p1X -= 7 * step;
        if (keysRef.current['d']) s.p1X += 7 * step;
        if (isBotMode) {
          const botMax = (selectedDifficulty === 'easy' ? 3.2 : selectedDifficulty === 'hard' ? 7.6 : 5.2) * step;
          const diff = s.bx - s.p2X;
          s.p2X += Math.max(-botMax, Math.min(botMax, diff * 0.14 * step));
        } else {
          if (keysRef.current['arrowleft']) s.p2X -= 7 * step;
          if (keysRef.current['arrowright']) s.p2X += 7 * step;
        }

        s.p1X = Math.max(PADDLE_W / 2 + 8, Math.min(w - PADDLE_W / 2 - 8, s.p1X));
        s.p2X = Math.max(PADDLE_W / 2 + 8, Math.min(w - PADDLE_W / 2 - 8, s.p2X));

        s.bx += s.vx * step;
        s.by += s.vy * step;

        if (s.bx - BALL_R <= 6) {
          s.bx = 6 + BALL_R;
          s.vx = Math.abs(s.vx);
          AudioService.playEffect('tap');
        } else if (s.bx + BALL_R >= w - 6) {
          s.bx = w - 6 - BALL_R;
          s.vx = -Math.abs(s.vx);
          AudioService.playEffect('tap');
        }

        // Bottom paddle (Player 1)
        if (
          s.vy > 0 &&
          s.by + BALL_R >= p1Y - PADDLE_H / 2 &&
          s.by - BALL_R <= p1Y + PADDLE_H / 2 &&
          Math.abs(s.bx - s.p1X) <= PADDLE_W / 2 + BALL_R * 0.6
        ) {
          const hitOffset = (s.bx - s.p1X) / (PADDLE_W / 2);
          const speed = Math.min(10.5, Math.hypot(s.vx, s.vy) * 1.04);
          const angle = hitOffset * 1.05;
          s.vx = Math.sin(angle) * speed;
          s.vy = -Math.cos(angle) * speed;
          s.by = p1Y - PADDLE_H / 2 - BALL_R - 1;
          AudioService.playEffect('pop');
        }

        // Top paddle (Player 2)
        if (
          s.vy < 0 &&
          s.by - BALL_R <= p2Y + PADDLE_H / 2 &&
          s.by + BALL_R >= p2Y - PADDLE_H / 2 &&
          Math.abs(s.bx - s.p2X) <= PADDLE_W / 2 + BALL_R * 0.6
        ) {
          const hitOffset = (s.bx - s.p2X) / (PADDLE_W / 2);
          const speed = Math.min(10.5, Math.hypot(s.vx, s.vy) * 1.04);
          const angle = hitOffset * 1.05;
          s.vx = Math.sin(angle) * speed;
          s.vy = Math.cos(angle) * speed;
          s.by = p2Y + PADDLE_H / 2 + BALL_R + 1;
          AudioService.playEffect('pop');
        }

        // Scoring
        if (s.by > h + 16) {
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
              title: 'Player 2 (Top) Wins!',
              subtitle: `Final Score: ${s.p2Score} – ${s.p1Score}`,
              coinsEarned: 30,
            });
          } else {
            serveBall(1);
          }
        } else if (s.by < -16) {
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
          } else {
            serveBall(2);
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
  }, [recordGameResult, serveBall, stopLoop, syncNodes]);

  const handleTouch = (e: GestureResponderEvent) => {
    if (!simRef.current.playing) return;
    const { w, h } = sizeRef.current;
    const touches = e.nativeEvent.touches?.length
      ? e.nativeEvent.touches
      : [e.nativeEvent];

    for (const t of touches) {
      const tx = Math.max(PADDLE_W / 2 + 8, Math.min(w - PADDLE_W / 2 - 8, t.locationX));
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
    <View style={{ flex: 1, backgroundColor: '#065F46' }}>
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
                onPointerMove: (e: { nativeEvent: { offsetX: number; offsetY: number }; buttons?: number }) => {
                  if (!simRef.current.playing) return;
                  const { w, h } = sizeRef.current;
                  const tx = Math.max(
                    PADDLE_W / 2 + 8,
                    Math.min(w - PADDLE_W / 2 - 8, e.nativeEvent.offsetX)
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
            <StaticTennisCourt w={size.w} h={size.h} />

            {/* P2 Top Racket */}
            <Animated.View
              style={[styles.paddle, { backgroundColor: Colors.coral }, p2Style]}
            />

            {/* P1 Bottom Racket */}
            <Animated.View
              style={[styles.paddle, { backgroundColor: Colors.electricBlue }, p1Style]}
            />

            {/* 3D Glossy Tennis Ball */}
            <Animated.View style={[styles.tennisBall, ballStyle]}>
              <View style={styles.ballGlint} />
            </Animated.View>

            <View style={[styles.scoreTag, styles.scoreTop]}>
              <Text style={styles.scoreTagText}>P2: {p2Score}</Text>
            </View>
            <View style={[styles.scoreTag, styles.scoreBottom]}>
              <Text style={styles.scoreTagText}>P1: {p1Score}</Text>
            </View>
          </View>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={overlay.title ?? (overlay.mode === 'intro' ? 'Tennis 2P Court' : 'Match Paused')}
          subtitle={
            overlay.subtitle ??
            (overlay.mode === 'intro'
              ? 'Full-screen 2-Player rally! Top player slides the top half, bottom player slides the bottom half (Web: A/D & Left/Right arrows). First to 7 wins!'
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
  paddle: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: PADDLE_W,
    height: PADDLE_H,
    borderRadius: 8,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    elevation: 4,
  },
  tennisBall: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: BALL_R * 2,
    height: BALL_R * 2,
    borderRadius: BALL_R,
    backgroundColor: '#EAB308',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 3, height: 5 },
    shadowOpacity: 0.32,
    shadowRadius: 3,
    elevation: 5,
  },
  ballGlint: {
    position: 'absolute',
    top: 3,
    left: 4,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FEF9C3',
  },
  scoreTag: {
    position: 'absolute',
    right: 18,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  scoreTop: { top: 18 },
  scoreBottom: { bottom: 18 },
  scoreTagText: {
    ...Typography.badge,
    color: '#FFFFFF',
    fontSize: 12,
  },
});
