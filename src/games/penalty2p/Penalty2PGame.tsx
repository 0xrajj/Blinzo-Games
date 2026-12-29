import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Spacing, Typography } from '@/theme';
import {
  getStadiumLayout,
  GoalkeeperSprite,
  RealisticFootball,
  StadiumBackdrop,
} from './PenaltyVisuals';

type KickOutcome = 'goal' | 'miss' | null;

interface TargetPoint {
  x: number;
  y: number;
}

export const Penalty2PGame: React.FC = () => {
  const router = useRouter();
  const { recordGameResult, selectedPlayMode } = useBlinzo();
  const isBotMode = selectedPlayMode === 'bot';

  const [size, setSize] = useState({ w: 360, h: 560 });
  const layout = useMemo(() => getStadiumLayout(size.w, size.h), [size.h, size.w]);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  const [phase, setPhase] = useState<'striker' | 'keeper' | 'reveal'>('striker');
  const [striker, setStriker] = useState<1 | 2>(1);
  const [round, setRound] = useState(1);
  const [scores, setScores] = useState({ p1: 0, p2: 0 });
  const [p1History, setP1History] = useState<KickOutcome[]>(Array(5).fill(null));
  const [p2History, setP2History] = useState<KickOutcome[]>(Array(5).fill(null));

  const [aimPoint, setAimPoint] = useState<TargetPoint | null>(null);
  const [shotPower, setShotPower] = useState(0.7);
  const [ballState, setBallState] = useState({ x: 180, y: 450, r: 21, spin: 0, shadowY: 456 });
  const [ballTrail, setBallTrail] = useState<Array<{ x: number; y: number; r: number }>>([]);
  const [keeperState, setKeeperState] = useState({ x: 180, y: 180, lean: 0 });
  const [netRipple, setNetRipple] = useState(0);
  const [resultText, setResultText] = useState<string | null>(null);
  const [showConfetti, setShowConfetti] = useState(false);

  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    title?: string;
    subtitle?: string;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const swipeRef = useRef({
    active: false,
    startX: 0,
    startY: 0,
    startTime: 0,
  });
  const pendingShotRef = useRef<{ target: TargetPoint; power: number } | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafRef = useRef<number | null>(null);

  // Sync resting ball/keeper positions when layout changes outside reveal
  useEffect(() => {
    if (phase !== 'reveal') {
      setBallState({
        x: layout.spotX,
        y: layout.spotY,
        r: 21,
        spin: 0,
        shadowY: layout.spotY + 6,
      });
      setKeeperState({
        x: layout.w / 2,
        y: layout.goalY + layout.goalH * 0.78,
        lean: 0,
      });
      setBallTrail([]);
    }
  }, [layout, phase]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  useAppStatePause(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (phase === 'reveal') {
      const L = layoutRef.current;
      pendingShotRef.current = null;
      setBallTrail([]);
      setNetRipple(0);
      setResultText(null);
      setAimPoint(null);
      setBallState({ x: L.spotX, y: L.spotY, r: 21, spin: 0, shadowY: L.spotY + 8 });
      setKeeperState({ x: L.w / 2, y: L.goalY + L.goalH * 0.78, lean: 0 });
      setPhase('striker');
    }
    setOverlay((prev) => (prev.visible ? prev : { visible: true, mode: 'paused' }));
  }, !overlay.visible);

  const resetMatch = (showIntro = false) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    pendingShotRef.current = null;
    setPhase('striker');
    setStriker(1);
    setRound(1);
    setScores({ p1: 0, p2: 0 });
    setP1History(Array(5).fill(null));
    setP2History(Array(5).fill(null));
    setAimPoint(null);
    setBallTrail([]);
    setNetRipple(0);
    setResultText(null);
    setShowConfetti(false);
    setOverlay({ visible: showIntro, mode: 'intro' });
  };

  const executeShot = useCallback(
    (
      shotTarget: TargetPoint,
      power: number,
      keeperTarget: TargetPoint,
      currentStriker: 1 | 2,
      currentRound: number,
      currentScores: { p1: number; p2: number },
      curP1Hist: KickOutcome[],
      curP2Hist: KickOutcome[]
    ) => {
      const L = layoutRef.current;
      setPhase('reveal');
      setAimPoint(null);
      setResultText(null);
      AudioService.playEffect('whoosh');

      const keeperRestX = L.w / 2;
      const keeperRestY = L.goalY + L.goalH * 0.78;
      const diveLean = Math.max(-1, Math.min(1, (keeperTarget.x - keeperRestX) / (L.goalW * 0.35)));
      // True curved football swing (bends outward toward the aimed corner)
      const curveOffset = Math.max(-52, Math.min(52, (shotTarget.x - L.spotX) * 0.34));
      const ctrlX = (L.spotX + shotTarget.x) / 2 + curveOffset;
      const ctrlY = (L.spotY + shotTarget.y) / 2 - 36;

      // Check if shot is inside goal frame, hits post, or goes wide
      const inX = shotTarget.x >= L.goalX + 8 && shotTarget.x <= L.goalX + L.goalW - 8;
      const inY = shotTarget.y >= L.goalY + 8 && shotTarget.y <= L.goalY + L.goalH - 4;
      const hitPost =
        inY &&
        !inX &&
        (Math.abs(shotTarget.x - L.goalX) < 12 ||
          Math.abs(shotTarget.x - (L.goalX + L.goalW)) < 12);

      // Keeper reaches their dive target; check if keeper intercepts ball
      const saveDist = Math.hypot(shotTarget.x - keeperTarget.x, shotTarget.y - keeperTarget.y);
      const isSaved = inX && inY && saveDist <= 38;
      const isGoal = inX && inY && !isSaved;

      const duration = Math.max(260, Math.round(520 - power * 200));
      const start = Date.now();
      let resolved = false;

      const stepAnim = () => {
        const t = Math.min(1, (Date.now() - start) / duration);
        const ease = 1 - Math.pow(1 - t, 2);
        const inv = 1 - ease;

        // Quadratic Bezier curved swing trajectory
        let bx = inv * inv * L.spotX + 2 * inv * ease * ctrlX + ease * ease * shotTarget.x;
        let by = inv * inv * L.spotY + 2 * inv * ease * ctrlY + ease * ease * shotTarget.y;
        if (isSaved && t > 0.72) {
          const deflectT = (t - 0.72) / 0.28;
          bx += diveLean * 44 * deflectT;
          by += 36 * deflectT;
        }

        const r = 21 - ease * 8.5;
        const spin = (shotTarget.x - L.spotX) * 1.1 + t * 720;
        const shadowY = L.spotY + (shotTarget.y - L.spotY) * ease + 8;

        setBallState({ x: bx, y: by, r, spin, shadowY });
        setBallTrail((prev) => [...prev.slice(-4), { x: bx, y: by, r: r * 0.8 }]);
        setKeeperState({
          x: keeperRestX + (keeperTarget.x - keeperRestX) * ease,
          y: keeperRestY + (keeperTarget.y - keeperRestY) * ease,
          lean: diveLean * ease,
        });

        if (isGoal && t > 0.75) {
          setNetRipple(Math.sin(((t - 0.75) / 0.25) * Math.PI));
        }

        if (t < 1) {
          rafRef.current = requestAnimationFrame(stepAnim);
        } else if (!resolved) {
          resolved = true;
          const nextScores = { ...currentScores };
          const nextP1Hist = [...curP1Hist];
          const nextP2Hist = [...curP2Hist];
          const idx = currentRound - 1;

          if (isGoal) {
            if (currentStriker === 1) {
              nextScores.p1 += 1;
              if (idx < 5) nextP1Hist[idx] = 'goal';
              else nextP1Hist.push('goal');
            } else {
              nextScores.p2 += 1;
              if (idx < 5) nextP2Hist[idx] = 'goal';
              else nextP2Hist.push('goal');
            }
            setScores(nextScores);
            setResultText('GOAL!!');
            AudioService.playEffect('success');
          } else {
            if (currentStriker === 1) {
              if (idx < 5) nextP1Hist[idx] = 'miss';
              else nextP1Hist.push('miss');
            } else {
              if (idx < 5) nextP2Hist[idx] = 'miss';
              else nextP2Hist.push('miss');
            }
            setResultText(isSaved ? 'SAVED!!' : hitPost ? 'OFF THE POST!' : 'WIDE!');
            AudioService.playEffect('pop');
          }

          setP1History(nextP1Hist);
          setP2History(nextP2Hist);

          timerRef.current = setTimeout(() => {
            setNetRipple(0);
            const nextStriker: 1 | 2 = currentStriker === 1 ? 2 : 1;
            const nextRound = currentStriker === 2 ? currentRound + 1 : currentRound;

            // Check match winner after 5 rounds (or sudden death)
            if (nextRound > 5 && nextScores.p1 !== nextScores.p2) {
              const winner = nextScores.p1 > nextScores.p2 ? 1 : 2;
              const winnerLabel =
                winner === 1 ? 'Player 1' : isBotMode ? 'Blinzo Bot' : 'Player 2';
              if (winner === 1 || !isBotMode) {
                setShowConfetti(true);
                AudioService.playEffect('victory');
              } else {
                AudioService.playEffect('gameover');
              }
              recordGameResult({
                gameId: 'penalty2p',
                score: Math.max(nextScores.p1, nextScores.p2) * 40,
                coinsEarned: winner === 1 ? 30 : 8,
                won: winner === 1 || !isBotMode,
              });
              setOverlay({
                visible: true,
                mode: winner === 1 || !isBotMode ? 'victory' : 'gameover',
                title: `${winnerLabel} Wins!`,
                subtitle: `Final Shootout: P1 ${nextScores.p1} – ${nextScores.p2} ${isBotMode ? 'Bot' : 'P2'}`,
                coinsEarned: winner === 1 ? 30 : 8,
              });
              return;
            }

            setStriker(nextStriker);
            setRound(nextRound);
            setResultText(null);
            setBallState({
              x: L.spotX,
              y: L.spotY,
              r: 21,
              spin: 0,
              shadowY: L.spotY + 6,
            });
            setKeeperState({
              x: L.w / 2,
              y: L.goalY + L.goalH * 0.78,
              lean: 0,
            });
            setBallTrail([]);

            if (isBotMode && nextStriker === 2) {
              // Bot picks a realistic corner
              const corners = [0.16, 0.34, 0.5, 0.66, 0.84];
              const cx = L.goalX + L.goalW * corners[Math.floor(Math.random() * corners.length)];
              const cy = L.goalY + L.goalH * (0.24 + Math.random() * 0.54);
              pendingShotRef.current = { target: { x: cx, y: cy }, power: 0.78 };
              setPhase('keeper');
            } else {
              setPhase('striker');
            }
          }, 1050);
        }
      };

      rafRef.current = requestAnimationFrame(stepAnim);
    },
    [isBotMode, recordGameResult]
  );

  const clampGoalTarget = (x: number, y: number): TargetPoint => {
    const L = layoutRef.current;
    return {
      x: Math.max(L.goalX - 18, Math.min(L.goalX + L.goalW + 18, x)),
      y: Math.max(L.goalY - 12, Math.min(L.goalY + L.goalH - 4, y)),
    };
  };

  const handleTouchStart = (x: number, y: number) => {
    if (overlay.visible || phase === 'reveal') return;
    swipeRef.current = { active: true, startX: x, startY: y, startTime: Date.now() };
    if (phase === 'striker') {
      setAimPoint(clampGoalTarget(x, Math.min(y, layout.goalY + layout.goalH - 10)));
    }
  };

  const handleTouchMove = (x: number, y: number) => {
    if (!swipeRef.current.active || overlay.visible || phase === 'reveal') return;
    if (phase === 'striker') {
      const L = layoutRef.current;
      // Map upward swipe from ball spot into goal coordinates
      const dy = swipeRef.current.startY - y;
      const dx = x - swipeRef.current.startX;
      const mappedX = swipeRef.current.startY > L.goalY + L.goalH + 30 ? L.spotX + dx * 1.15 : x;
      const mappedY =
        swipeRef.current.startY > L.goalY + L.goalH + 30
          ? L.goalY + L.goalH - Math.max(10, Math.min(L.goalH - 10, dy * 0.65))
          : y;
      setAimPoint(clampGoalTarget(mappedX, mappedY));
      const dist = Math.hypot(dx, dy);
      setShotPower(Math.max(0.35, Math.min(1, dist / 220)));
    }
  };

  const handleTouchEnd = (x: number, y: number) => {
    if (!swipeRef.current.active || overlay.visible || phase === 'reveal') return;
    swipeRef.current.active = false;
    const L = layoutRef.current;

    if (phase === 'striker') {
      if (isBotMode && striker === 2) return;
      const elapsed = Math.max(80, Date.now() - swipeRef.current.startTime);
      const dy = swipeRef.current.startY - y;
      const dx = x - swipeRef.current.startX;
      const dist = Math.hypot(dx, dy);
      const power = dist > 18 ? Math.max(0.4, Math.min(1, dist / (elapsed * 0.85))) : 0.72;
      const target = aimPoint ?? clampGoalTarget(x, Math.min(y, L.goalY + L.goalH * 0.55));

      AudioService.playEffect('tap');
      if (isBotMode && striker === 1) {
        // Bot dives toward a random goal area
        const botX = L.goalX + L.goalW * (0.16 + Math.random() * 0.68);
        const botY = L.goalY + L.goalH * (0.28 + Math.random() * 0.5);
        executeShot(target, power, { x: botX, y: botY }, striker, round, scores, p1History, p2History);
      } else {
        pendingShotRef.current = { target, power };
        setAimPoint(null);
        setPhase('keeper');
      }
    } else if (phase === 'keeper') {
      const pending = pendingShotRef.current;
      if (!pending) return;
      // Keeper dives to tapped/swiped point inside goal
      const diveX = Math.max(L.goalX + 18, Math.min(L.goalX + L.goalW - 18, x));
      const diveY = Math.max(L.goalY + 24, Math.min(L.goalY + L.goalH - 12, y));
      executeShot(
        pending.target,
        pending.power,
        { x: diveX, y: diveY },
        striker,
        round,
        scores,
        p1History,
        p2History
      );
    }
  };

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 100 && height > 200) setSize({ w: width, h: height });
  };

  const keeperPlayer = striker === 1 ? 2 : 1;

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Penalty Shootout"
          levelLabel={round > 5 ? `SUDDEN DEATH` : `KICK ${round}/5`}
          score={scores.p1 + scores.p2}
          accentColor={Colors.mint}
          onPause={() => setOverlay({ visible: true, mode: 'paused' })}
          onRestart={() => resetMatch(false)}
        />

        {/* Broadcast Penalty Shootout Scoreboard */}
        <View style={styles.scoreboard}>
          <View style={styles.teamCol}>
            <Text style={styles.teamName}>P1 ({scores.p1})</Text>
            <View style={styles.dotsRow}>
              {p1History.slice(0, 5).map((res, i) => (
                <View
                  key={i}
                  style={[
                    styles.kickDot,
                    res === 'goal' && styles.kickGoal,
                    res === 'miss' && styles.kickMiss,
                  ]}
                >
                  {res === 'goal' ? (
                    <Ionicons name="checkmark" size={10} color="#FFFFFF" />
                  ) : res === 'miss' ? (
                    <Ionicons name="close" size={10} color="#FFFFFF" />
                  ) : null}
                </View>
              ))}
            </View>
          </View>

          <View style={styles.vsBadge}>
            <Text style={styles.vsText}>VS</Text>
          </View>

          <View style={[styles.teamCol, { alignItems: 'flex-end' }]}>
            <Text style={styles.teamName}>
              {isBotMode ? 'BOT' : 'P2'} ({scores.p2})
            </Text>
            <View style={styles.dotsRow}>
              {p2History.slice(0, 5).map((res, i) => (
                <View
                  key={i}
                  style={[
                    styles.kickDot,
                    res === 'goal' && styles.kickGoal,
                    res === 'miss' && styles.kickMiss,
                  ]}
                >
                  {res === 'goal' ? (
                    <Ionicons name="checkmark" size={10} color="#FFFFFF" />
                  ) : res === 'miss' ? (
                    <Ionicons name="close" size={10} color="#FFFFFF" />
                  ) : null}
                </View>
              ))}
            </View>
          </View>
        </View>

        <View
          style={styles.pitchFull}
          onLayout={onLayout}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={(e: GestureResponderEvent) =>
            handleTouchStart(e.nativeEvent.locationX, e.nativeEvent.locationY)
          }
          onResponderMove={(e: GestureResponderEvent) =>
            handleTouchMove(e.nativeEvent.locationX, e.nativeEvent.locationY)
          }
          onResponderRelease={(e: GestureResponderEvent) =>
            handleTouchEnd(e.nativeEvent.locationX, e.nativeEvent.locationY)
          }
          {...(Platform.OS === 'web'
            ? ({
                onPointerDown: (e: { nativeEvent: { offsetX: number; offsetY: number } }) =>
                  handleTouchStart(e.nativeEvent.offsetX, e.nativeEvent.offsetY),
                onPointerMove: (e: { nativeEvent: { offsetX: number; offsetY: number } }) =>
                  handleTouchMove(e.nativeEvent.offsetX, e.nativeEvent.offsetY),
                onPointerUp: (e: { nativeEvent: { offsetX: number; offsetY: number } }) =>
                  handleTouchEnd(e.nativeEvent.offsetX, e.nativeEvent.offsetY),
              } as Record<string, unknown>)
            : {})}
        >
          <ConfettiBurst active={showConfetti} />
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <StadiumBackdrop layout={layout} netRipple={netRipple} />

            {/* Live Curved Aim Trajectory & Target Reticle while Striker drags */}
            {phase === 'striker' && aimPoint ? (
              <Svg width={size.w} height={size.h} style={StyleSheet.absoluteFill}>
                <Path
                  d={`M ${layout.spotX} ${layout.spotY} Q ${(layout.spotX + aimPoint.x) / 2 + Math.max(-52, Math.min(52, (aimPoint.x - layout.spotX) * 0.34))} ${(layout.spotY + aimPoint.y) / 2 - 36} ${aimPoint.x} ${aimPoint.y}`}
                  stroke="#FACC15"
                  strokeWidth={3}
                  strokeDasharray="7 5"
                  fill="none"
                />
                <Circle
                  cx={aimPoint.x}
                  cy={aimPoint.y}
                  r={14}
                  fill="rgba(250, 204, 21, 0.25)"
                  stroke="#FACC15"
                  strokeWidth={2.5}
                />
                <Line
                  x1={aimPoint.x - 18}
                  y1={aimPoint.y}
                  x2={aimPoint.x + 18}
                  y2={aimPoint.y}
                  stroke="#FACC15"
                  strokeWidth={1.5}
                />
              </Svg>
            ) : null}

            {/* Goalkeeper */}
            <GoalkeeperSprite
              x={keeperState.x}
              y={keeperState.y}
              diveLean={keeperState.lean}
              jerseyColor={keeperPlayer === 1 ? Colors.electricBlue : Colors.coral}
            />

            {/* Ball Motion Trail */}
            {phase === 'reveal'
              ? ballTrail.map((pt, idx) => (
                  <View
                    key={idx}
                    style={{
                      position: 'absolute',
                      left: pt.x - pt.r,
                      top: pt.y - pt.r,
                      width: pt.r * 2,
                      height: pt.r * 2,
                      borderRadius: pt.r,
                      backgroundColor: `rgba(255, 255, 255, ${0.14 + idx * 0.06})`,
                    }}
                  />
                ))
              : null}

            {/* Football Ground Shadow */}
            <View
              style={[
                styles.ballShadow,
                {
                  left: ballState.x - ballState.r * 0.9,
                  top: ballState.shadowY,
                  width: ballState.r * 1.8,
                  height: ballState.r * 0.65,
                },
              ]}
            />

            {/* Realistic 3D Football */}
            <RealisticFootball
              x={ballState.x}
              y={ballState.y}
              r={ballState.r}
              spinDeg={ballState.spin}
            />
          </View>

          {/* Phase Prompt / Result Banner */}
          <View pointerEvents="none" style={styles.promptBanner}>
            <Text style={styles.promptTitle}>
              {resultText
                ? resultText
                : phase === 'reveal'
                  ? 'SHOOTING...'
                  : phase === 'striker'
                    ? `Player ${striker}: Swipe or tap goal to shoot!`
                    : `${isBotMode ? 'You' : `Player ${keeperPlayer}`} (Keeper): Tap/swipe goal to DIVE!`}
            </Text>
          </View>

          {phase === 'striker' && aimPoint ? (
            <View pointerEvents="none" style={styles.powerPill}>
              <Text style={styles.powerText}>POWER {Math.round(shotPower * 100)}%</Text>
            </View>
          ) : null}
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={
            overlay.title ?? (overlay.mode === 'intro' ? 'Champions Penalty' : 'Match Paused')
          }
          subtitle={
            overlay.subtitle ??
            (overlay.mode === 'intro'
              ? isBotMode
                ? 'Swipe from the ball toward the goal to shoot with power, then tap or swipe inside the goal to dive as Goalkeeper! Best of 5 kicks.'
                : '2-Player Penalty Shootout! Striker swipes to aim & shoot, then Keeper dives to save. Best of 5 kicks!'
              : 'Ready to resume the shootout?')
          }
          coinsEarned={overlay.coinsEarned}
          stars={overlay.mode === 'victory' ? 3 : undefined}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Kick Off'
              : overlay.mode === 'paused'
                ? 'Resume'
                : 'Rematch'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro' || overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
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
    </UniverseBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  scoreboard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: Spacing.lg,
    marginBottom: Spacing.xs,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radii.lg,
    backgroundColor: Colors.surface,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
  },
  teamCol: {
    gap: 4,
  },
  teamName: {
    ...Typography.badge,
    fontSize: 11,
    color: Colors.textPrimary,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 5,
  },
  kickDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#E2E8F0',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  kickGoal: {
    backgroundColor: '#10B981',
    borderColor: '#059669',
  },
  kickMiss: {
    backgroundColor: '#EF4444',
    borderColor: '#DC2626',
  },
  vsBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
    backgroundColor: '#0F172A',
  },
  vsText: {
    ...Typography.badge,
    fontSize: 10,
    color: '#FACC15',
  },
  pitchFull: {
    flex: 1,
    width: '100%',
  },
  ballShadow: {
    position: 'absolute',
    borderRadius: 999,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },
  promptBanner: {
    position: 'absolute',
    top: 10,
    alignSelf: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    borderWidth: 1.5,
    borderColor: 'rgba(250, 204, 21, 0.65)',
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: Radii.pill,
  },
  promptTitle: {
    ...Typography.badge,
    color: '#FFFFFF',
    fontSize: 12,
  },
  powerPill: {
    position: 'absolute',
    bottom: 18,
    alignSelf: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  powerText: {
    ...Typography.badge,
    fontSize: 11,
    color: '#FACC15',
  },
});
