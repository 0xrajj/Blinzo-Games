import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient as SvgLinearGradient,
  Path,
  Polygon,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import { UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Spacing, Typography } from '@/theme';

type ZoneId = 0 | 1 | 2 | 3 | 4;

export const Penalty2PGame: React.FC = () => {
  const router = useRouter();
  const { recordGameResult, selectedPlayMode } = useBlinzo();
  const isBotMode = selectedPlayMode === 'bot';

  const [size, setSize] = useState({ w: 360, h: 540 });
  const [phase, setPhase] = useState<'striker' | 'keeper' | 'reveal'>('striker');
  const [striker, setStriker] = useState<1 | 2>(1);
  const [round, setRound] = useState(1);
  const [scores, setScores] = useState({ p1: 0, p2: 0 });
  const [strikerZone, setStrikerZone] = useState<ZoneId | null>(null);
  const [keeperZone, setKeeperZone] = useState<ZoneId | null>(null);
  const [animT, setAnimT] = useState(0); // 0 -> 1 during kick reveal
  const [resultText, setResultText] = useState<string | null>(null);
  const [showConfetti, setShowConfetti] = useState(false);

  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    title?: string;
    subtitle?: string;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const resetMatch = (showIntro = false) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    setPhase('striker');
    setStriker(1);
    setRound(1);
    setScores({ p1: 0, p2: 0 });
    setStrikerZone(null);
    setKeeperZone(null);
    setAnimT(0);
    setResultText(null);
    setShowConfetti(false);
    setOverlay({ visible: showIntro, mode: 'intro' });
  };

  const animateShot = useCallback(
    (
      sZone: ZoneId,
      kZone: ZoneId,
      currentStriker: 1 | 2,
      currentRound: number,
      currentScores: { p1: number; p2: number }
    ) => {
      setStrikerZone(sZone);
      setKeeperZone(kZone);
      setPhase('reveal');
      setAnimT(0);
      AudioService.playEffect('whoosh');

      const start = Date.now();
      const duration = 420;
      const stepAnim = () => {
        const t = Math.min(1, (Date.now() - start) / duration);
        setAnimT(t);
        if (t < 1) {
          rafRef.current = requestAnimationFrame(stepAnim);
        } else {
          const scored = sZone !== kZone;
          const nextScores = { ...currentScores };
          if (scored) {
            if (currentStriker === 1) nextScores.p1 += 1;
            else nextScores.p2 += 1;
            setScores(nextScores);
            setResultText('GOAL!!');
            AudioService.playEffect('success');
          } else {
            setResultText('SAVED!!');
            AudioService.playEffect('pop');
          }

          timerRef.current = setTimeout(() => {
            const nextStriker: 1 | 2 = currentStriker === 1 ? 2 : 1;
            const nextRound = currentStriker === 2 ? currentRound + 1 : currentRound;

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
                subtitle: `Shootout Result: P1 ${nextScores.p1} – ${nextScores.p2} ${isBotMode ? 'Bot' : 'P2'}`,
                coinsEarned: winner === 1 ? 30 : 8,
              });
            } else {
              setStriker(nextStriker);
              setRound(nextRound);
              setStrikerZone(null);
              setKeeperZone(null);
              setAnimT(0);
              setResultText(null);
              if (isBotMode && nextStriker === 2) {
                const botShot = Math.floor(Math.random() * 5) as ZoneId;
                setStrikerZone(botShot);
                setPhase('keeper');
              } else {
                setPhase('striker');
              }
            }
          }, 950);
        }
      };

      rafRef.current = requestAnimationFrame(stepAnim);
    },
    [isBotMode, recordGameResult]
  );

  const handleZoneTap = (zone: ZoneId) => {
    if (overlay.visible || phase === 'reveal') return;
    if (phase === 'striker') {
      if (isBotMode && striker === 2) return;
      AudioService.playEffect('tap');
      if (isBotMode && striker === 1) {
        const botDive = Math.floor(Math.random() * 5) as ZoneId;
        animateShot(zone, botDive, striker, round, scores);
      } else {
        setStrikerZone(zone);
        setPhase('keeper');
      }
    } else if (phase === 'keeper') {
      if (strikerZone === null) return;
      animateShot(strikerZone, zone, striker, round, scores);
    }
  };

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 100 && height > 200) setSize({ w: width, h: height });
  };

  const skyH = size.h * 0.24;
  const goalW = size.w * 0.78;
  const goalH = size.h * 0.28;
  const goalX = (size.w - goalW) / 2;
  const goalY = skyH - 10;
  const spotX = size.w / 2;
  const spotY = size.h * 0.84;

  const zoneCoords: Record<ZoneId, { x: number; y: number }> = {
    0: { x: goalX + goalW * 0.18, y: goalY + goalH * 0.26 },
    1: { x: goalX + goalW * 0.82, y: goalY + goalH * 0.26 },
    2: { x: goalX + goalW * 0.5, y: goalY + goalH * 0.45 },
    3: { x: goalX + goalW * 0.18, y: goalY + goalH * 0.78 },
    4: { x: goalX + goalW * 0.82, y: goalY + goalH * 0.78 },
  };

  const targetBall =
    phase === 'reveal' && strikerZone !== null ? zoneCoords[strikerZone] : { x: spotX, y: spotY };
  const ballX = spotX + (targetBall.x - spotX) * animT;
  const ballY =
    spotY + (targetBall.y - spotY) * animT - Math.sin(animT * Math.PI) * 44;
  const ballScale = 1 - animT * 0.34;
  const ballR = 20 * ballScale;

  const keeperRest = { x: size.w / 2, y: goalY + goalH * 0.68 };
  const keeperTarget =
    phase === 'reveal' && keeperZone !== null ? zoneCoords[keeperZone] : keeperRest;
  const keeperX = keeperRest.x + (keeperTarget.x - keeperRest.x) * animT;
  const keeperY = keeperRest.y + (keeperTarget.y - keeperRest.y) * animT;

  const keeperPlayer = striker === 1 ? 2 : 1;

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Penalty Shootout"
          levelLabel={`R${round}/5 • P1 ${scores.p1}-${scores.p2} ${isBotMode ? 'BOT' : 'P2'}`}
          score={scores.p1 + scores.p2}
          accentColor={Colors.mint}
          onPause={() => setOverlay({ visible: true, mode: 'paused' })}
          onRestart={() => resetMatch(false)}
        />

        <View style={styles.pitchFull} onLayout={onLayout}>
          <ConfettiBurst active={showConfetti} />
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Svg width={size.w} height={size.h}>
              <Defs>
                <SvgLinearGradient id="stadiumSky" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0%" stopColor="#0F172A" />
                  <Stop offset="100%" stopColor="#1E3A8A" />
                </SvgLinearGradient>
              </Defs>

              {/* Night Stadium Sky & Stands */}
              <Rect x={0} y={0} width={size.w} height={skyH} fill="url(#stadiumSky)" />
              <Rect x={0} y={skyH - 22} width={size.w} height={22} fill="#1E293B" />
              <SvgText
                x={size.w / 2}
                y={skyH - 7}
                fontSize="10"
                fontWeight="900"
                fill="#FACC15"
                textAnchor="middle"
              >
                BLINZO STADIUM • PENALTY CUP
              </SvgText>

              {/* Lush Mowed Grass Pitch Stripes */}
              {[0, 1, 2, 3, 4, 5, 6, 7].map((stripe) => {
                const sh = (size.h - skyH) / 8;
                return (
                  <Rect
                    key={stripe}
                    x={0}
                    y={skyH + stripe * sh}
                    width={size.w}
                    height={sh + 1}
                    fill={stripe % 2 === 0 ? '#16A34A' : '#15803D'}
                  />
                );
              })}

              {/* 18-Yard Penalty Box & 6-Yard Goal Box */}
              <Polygon
                points={`${size.w * 0.04},${size.h * 0.72} ${size.w * 0.14},${skyH + 6} ${size.w * 0.86},${skyH + 6} ${size.w * 0.96},${size.h * 0.72}`}
                fill="none"
                stroke="rgba(255,255,255,0.6)"
                strokeWidth={3}
              />
              <Polygon
                points={`${size.w * 0.22},${size.h * 0.56} ${size.w * 0.26},${skyH + 6} ${size.w * 0.74},${skyH + 6} ${size.w * 0.78},${size.h * 0.56}`}
                fill="none"
                stroke="rgba(255,255,255,0.45)"
                strokeWidth={2.5}
              />
              {/* Penalty Arc */}
              <Path
                d={`M ${size.w * 0.3} ${size.h * 0.72} Q ${size.w / 2} ${size.h * 0.84} ${size.w * 0.7} ${size.h * 0.72}`}
                fill="none"
                stroke="rgba(255,255,255,0.55)"
                strokeWidth={3}
              />
              {/* Penalty Spot */}
              <Circle cx={spotX} cy={spotY} r={5} fill="#FFFFFF" />

              {/* Goal Net Backdrop & Mesh */}
              <Rect
                x={goalX}
                y={goalY}
                width={goalW}
                height={goalH}
                fill="rgba(255,255,255,0.14)"
                stroke="#FFFFFF"
                strokeWidth={6}
              />
              {[0.2, 0.4, 0.6, 0.8].map((r) => (
                <Line
                  key={`v-${r}`}
                  x1={goalX + goalW * r}
                  y1={goalY}
                  x2={goalX + goalW * r}
                  y2={goalY + goalH}
                  stroke="rgba(255,255,255,0.22)"
                  strokeWidth={1.2}
                />
              ))}
              {[0.25, 0.5, 0.75].map((r) => (
                <Line
                  key={`h-${r}`}
                  x1={goalX}
                  y1={goalY + goalH * r}
                  x2={goalX + goalW}
                  y2={goalY + goalH * r}
                  stroke="rgba(255,255,255,0.22)"
                  strokeWidth={1.2}
                />
              ))}

              {/* Goalkeeper (Jersey, Head, Gloves) */}
              <Rect
                x={keeperX - 18}
                y={keeperY - 14}
                width={36}
                height={34}
                rx={8}
                fill={keeperPlayer === 1 ? Colors.electricBlue : Colors.coral}
                stroke="#FFFFFF"
                strokeWidth={2}
              />
              <Circle cx={keeperX} cy={keeperY - 24} r={10} fill="#FDE68A" stroke="#0F172A" strokeWidth={1.5} />
              <Circle cx={keeperX - 24} cy={keeperY - 6} r={7} fill="#FACC15" stroke="#0F172A" strokeWidth={1.5} />
              <Circle cx={keeperX + 24} cy={keeperY - 6} r={7} fill="#FACC15" stroke="#0F172A" strokeWidth={1.5} />

              {/* Football Shadow & Ball */}
              <Circle cx={ballX + 4} cy={ballY + 6} r={ballR} fill="rgba(0,0,0,0.32)" />
              <Circle
                cx={ballX}
                cy={ballY}
                r={ballR}
                fill="#FFFFFF"
                stroke="#0F172A"
                strokeWidth={2}
              />
              <Circle cx={ballX} cy={ballY} r={ballR * 0.34} fill="#0F172A" />
            </Svg>
          </View>

          <View style={styles.promptBanner}>
            <Text style={styles.promptTitle}>
              {phase === 'reveal'
                ? resultText ?? 'SHOOTING...'
                : phase === 'striker'
                  ? `Player ${striker} (Striker): Aim your shot!`
                  : `${isBotMode ? 'You' : `Player ${keeperPlayer}`} (Keeper): Pick where to dive!`}
            </Text>
          </View>

          {/* Interactive Goal Target Zones */}
          <View
            style={[
              styles.goalTargets,
              {
                top: goalY + 8,
                left: goalX + 8,
                width: goalW - 16,
                height: goalH - 16,
              },
            ]}
          >
            <View style={styles.tRow}>
              <Pressable onPress={() => handleZoneTap(0)} style={styles.tBtn}>
                <View style={styles.reticle} />
              </Pressable>
              <Pressable onPress={() => handleZoneTap(1)} style={styles.tBtn}>
                <View style={styles.reticle} />
              </Pressable>
            </View>
            <View style={styles.tRowCenter}>
              <Pressable onPress={() => handleZoneTap(2)} style={styles.tBtnCenter}>
                <View style={styles.reticle} />
              </Pressable>
            </View>
            <View style={styles.tRow}>
              <Pressable onPress={() => handleZoneTap(3)} style={styles.tBtn}>
                <View style={styles.reticle} />
              </Pressable>
              <Pressable onPress={() => handleZoneTap(4)} style={styles.tBtn}>
                <View style={styles.reticle} />
              </Pressable>
            </View>
          </View>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={
            overlay.title ?? (overlay.mode === 'intro' ? 'Penalty Shootout' : 'Match Paused')
          }
          subtitle={
            overlay.subtitle ??
            (overlay.mode === 'intro'
              ? isBotMode
                ? 'Step up to the spot! Pick a target inside the goal to shoot, then dive as goalkeeper to stop Blinzo Bot!'
                : '2-Player Shootout! Striker secretly picks a corner to shoot, then Goalkeeper dives to save. Best of 5 kicks!'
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
  pitchFull: {
    flex: 1,
    width: '100%',
  },
  promptBanner: {
    marginTop: Spacing.sm,
    alignSelf: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.86)',
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: Radii.pill,
  },
  promptTitle: {
    ...Typography.badge,
    color: '#FFFFFF',
    fontSize: 13,
  },
  goalTargets: {
    position: 'absolute',
    justifyContent: 'space-between',
  },
  tRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flex: 1,
  },
  tRowCenter: {
    alignItems: 'center',
    justifyContent: 'center',
    flex: 0.8,
  },
  tBtn: {
    width: '38%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tBtnCenter: {
    width: '38%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  reticle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: 'rgba(250, 204, 21, 0.85)',
    backgroundColor: 'rgba(15, 23, 42, 0.25)',
  },
});
