import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, {
  Circle,
  Defs,
  G,
  Line,
  Polygon,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { useTimeoutRegistry } from '@/hooks/useTimeoutRegistry';
import { AudioService } from '@/services/audio/audioService';
import { Colors, DarkColors, Radii, Shadows, Spacing, Typography } from '@/theme';
import {
  computeShadowMatch,
  getShadowStitchLevel,
  LightPos,
  projectShape,
  ShadowShapeKind,
  ShadowStitchLevel,
  TOTAL_SHADOW_STITCH_LEVELS,
} from './levels';

const HOLD_LOCK_SECONDS = 0.95;

const LEVEL_RANGES = [
  { label: '1–100', start: 1, end: 100 },
  { label: '101–200', start: 101, end: 200 },
  { label: '201–300', start: 201, end: 300 },
  { label: '301–400', start: 301, end: 400 },
] as const;

function renderShapeSvg(
  key: string,
  kind: ShadowShapeKind,
  cx: number,
  cy: number,
  w: number,
  h: number,
  rotDeg: number,
  fill: string,
  stroke?: string,
  strokeWidth = 0,
  strokeDasharray?: string,
  opacity = 1
) {
  const transform = `rotate(${rotDeg}, ${cx}, ${cy})`;
  if (kind === 'circle') {
    const r = Math.min(w, h) / 2;
    return (
      <Circle
        key={key}
        cx={cx}
        cy={cy}
        r={r}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeDasharray={strokeDasharray}
        opacity={opacity}
      />
    );
  }
  if (kind === 'diamond') {
    const pts = `${cx},${cy - h / 2} ${cx + w / 2},${cy} ${cx},${cy + h / 2} ${cx - w / 2},${cy}`;
    return (
      <Polygon
        key={key}
        points={pts}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeDasharray={strokeDasharray}
        opacity={opacity}
        transform={transform}
      />
    );
  }
  const rx = kind === 'pill' ? Math.min(w, h) / 2 : 9;
  return (
    <Rect
      key={key}
      x={cx - w / 2}
      y={cy - h / 2}
      width={w}
      height={h}
      rx={rx}
      fill={fill}
      stroke={stroke}
      strokeWidth={strokeWidth}
      strokeDasharray={strokeDasharray}
      opacity={opacity}
      transform={transform}
    />
  );
}

export function ShadowStitchGame() {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const { recordGameResult, gameProgress, isDark } = useBlinzo();
  const palette = isDark ? DarkColors : Colors;
  const savedLevel = Math.max(1, gameProgress.shadowStitch?.unlockedLevel ?? 1);
  const { scheduleTimeout, clearAllTimeouts } = useTimeoutRegistry();

  const [levelNum, setLevelNum] = useState(savedLevel);
  const [unlockedLevel, setUnlockedLevel] = useState(savedLevel);
  const [levelData, setLevelData] = useState<ShadowStitchLevel>(() =>
    getShadowStitchLevel(savedLevel)
  );
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [light, setLight] = useState<LightPos>(() => getShadowStitchLevel(savedLevel).startLight);
  const [lockCharge, setLockCharge] = useState(0); // 0..1 Hold-to-Lock ring
  const [phaseFlash, setPhaseFlash] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [snapped, setSnapped] = useState(false);
  const [hintsLeft, setHintsLeft] = useState(3);
  const [showHintBeam, setShowHintBeam] = useState(false);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [showPicker, setShowPicker] = useState(false);
  const [pickerRangeIdx, setPickerRangeIdx] = useState(() =>
    Math.min(3, Math.floor((savedLevel - 1) / 100))
  );
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
    stars?: number;
  }>({ visible: true, mode: 'intro' });

  useEffect(() => {
    setUnlockedLevel((prev) => Math.max(prev, savedLevel));
  }, [savedLevel]);

  // Larger, bolder studio stage
  const stageSize = Math.min(width - 14, height - 255, 440);
  const half = stageSize / 2;
  const toPxX = useCallback((nx: number) => half + nx * (half * 0.86), [half]);
  const toPxY = useCallback((ny: number) => half + ny * (half * 0.86), [half]);
  const toNorm = useCallback(
    (px: number) => Math.max(-0.92, Math.min(0.92, (px - half) / (half * 0.86))),
    [half]
  );

  const activePhase = levelData.phases[phaseIdx] ?? levelData.phases[0];
  const targetLight = activePhase.solutionLight;
  const totalPhases = levelData.phases.length;

  const lastTierRef = useRef<0 | 1 | 2>(0);
  const chargeRef = useRef(0);
  const lockedRef = useRef(false);
  const halfPulseRef = useRef(false);
  const overlayRef = useRef(overlay);
  overlayRef.current = overlay;
  const snappedRef = useRef(snapped);
  snappedRef.current = snapped;
  const lightRef = useRef(light);
  lightRef.current = light;
  const phaseIdxRef = useRef(phaseIdx);
  phaseIdxRef.current = phaseIdx;
  const levelRef = useRef(levelData);
  levelRef.current = levelData;
  const scoreRef = useRef(score);
  scoreRef.current = score;

  useAppStatePause(() => {
    clearAllTimeouts();
    setOverlay((prev) => (prev.visible ? prev : { visible: true, mode: 'paused' }));
  }, !overlay.visible);

  const loadLevel = useCallback(
    (lvl: number, showIntro = false) => {
      clearAllTimeouts();
      lockedRef.current = false;
      lastTierRef.current = 0;
      chargeRef.current = 0;
      halfPulseRef.current = false;
      const clamped = Math.max(1, Math.min(TOTAL_SHADOW_STITCH_LEVELS, lvl));
      const data = getShadowStitchLevel(clamped);
      setLevelNum(clamped);
      setLevelData(data);
      levelRef.current = data;
      setPhaseIdx(0);
      phaseIdxRef.current = 0;
      setLight({ ...data.startLight });
      lightRef.current = { ...data.startLight };
      setLockCharge(0);
      setPhaseFlash(null);
      setSnapped(false);
      setShowHintBeam(false);
      setHintsLeft(3);
      setHintsUsed(0);
      setShowConfetti(false);
      setOverlay({ visible: showIntro, mode: 'intro' });
    },
    [clearAllTimeouts]
  );

  const advanceOrWin = useCallback(() => {
    if (lockedRef.current) return;
    const lvl = levelRef.current;
    const curPhase = phaseIdxRef.current;
    const curTotal = lvl.phases.length;

    if (curPhase + 1 < curTotal) {
      // Lock current beam phase and transition smoothly to next target angle!
      lockedRef.current = true;
      const bonus = 80;
      const nextScore = scoreRef.current + bonus;
      scoreRef.current = nextScore;
      setScore(nextScore);
      setPhaseFlash(`BEAM ${curPhase + 1} LOCKED! +${bonus}`);
      setShowHintBeam(false);
      chargeRef.current = 0;
      setLockCharge(0);
      halfPulseRef.current = false;
      AudioService.playEffect('coin');
      void AudioService.playHaptic('success');

      scheduleTimeout(() => {
        setPhaseIdx(curPhase + 1);
        phaseIdxRef.current = curPhase + 1;
        setPhaseFlash(null);
        lastTierRef.current = 0;
        lockedRef.current = false;
      }, 540);
      return;
    }

    // All phases complete -> celebrate level clear!
    lockedRef.current = true;
    setSnapped(true);
    setShowHintBeam(false);
    setShowConfetti(true);

    const stars = hintsUsed === 0 ? 3 : hintsUsed === 1 ? 2 : 1;
    const gained = 140 + stars * 40 + (lvl.isBoss ? 140 : 0);
    const totalScore = scoreRef.current + gained;
    scoreRef.current = totalScore;
    const nextUnlock = Math.max(
      unlockedLevel,
      Math.min(TOTAL_SHADOW_STITCH_LEVELS, lvl.level + 1)
    );
    setScore(totalScore);
    setUnlockedLevel(nextUnlock);

    AudioService.playEffect('victory');
    void AudioService.playHaptic('success');
    void recordGameResult({
      gameId: 'shadowStitch',
      score: totalScore,
      coinsEarned: lvl.rewardCoins,
      levelCompleted: lvl.level,
      won: true,
    });
    scheduleTimeout(() => {
      setOverlay({
        visible: true,
        mode: 'victory',
        coinsEarned: lvl.rewardCoins,
        stars,
      });
    }, 560);
  }, [hintsUsed, recordGameResult, scheduleTimeout, unlockedLevel]);

  // Smooth Hold-to-Lock charge ring RAF loop
  useEffect(() => {
    let rafId = 0;
    let last = 0;
    const tick = (now: number) => {
      const dt = last === 0 ? 0.016 : Math.min(0.04, Math.max(0.008, (now - last) / 1000));
      last = now;

      if (!overlayRef.current.visible && !snappedRef.current && !lockedRef.current) {
        const lvl = levelRef.current;
        const p = lvl.phases[phaseIdxRef.current] ?? lvl.phases[0];
        const m = computeShadowMatch(lvl.shapes, lightRef.current, p.solutionLight);

        if (m >= lvl.targetThreshold) {
          chargeRef.current = Math.min(1, chargeRef.current + dt / HOLD_LOCK_SECONDS);
          if (chargeRef.current >= 0.5 && !halfPulseRef.current) {
            halfPulseRef.current = true;
            void AudioService.playHaptic('medium');
          }
          setLockCharge(chargeRef.current);
          if (chargeRef.current >= 1) {
            advanceOrWin();
          }
        } else if (chargeRef.current > 0) {
          chargeRef.current = Math.max(0, chargeRef.current - dt * 1.4);
          if (chargeRef.current < 0.3) halfPulseRef.current = false;
          setLockCharge(chargeRef.current);
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [advanceOrWin]);

  const matchRatio = useMemo(
    () => computeShadowMatch(levelData.shapes, light, targetLight),
    [levelData.shapes, light, targetLight]
  );
  const matchPct = snapped ? 100 : Math.round(matchRatio * 100);
  const isCharging = matchRatio >= levelData.targetThreshold && !snapped;

  const targetShadows = useMemo(
    () => levelData.shapes.map((s) => projectShape(s, targetLight)),
    [levelData.shapes, targetLight]
  );
  const liveShadows = useMemo(
    () => levelData.shapes.map((s) => projectShape(s, snapped ? targetLight : light)),
    [levelData.shapes, light, snapped, targetLight]
  );

  const updateLightFromLocal = useCallback(
    (lxPx: number, lyPx: number) => {
      if (overlay.visible || snapped || lockedRef.current) return;
      const next: LightPos = { x: toNorm(lxPx), y: toNorm(lyPx) };
      setLight(next);
      lightRef.current = next;

      const m = computeShadowMatch(levelData.shapes, next, targetLight);
      if (m >= 0.9 && lastTierRef.current < 2) {
        lastTierRef.current = 2;
        void AudioService.playHaptic('light');
      } else if (m >= 0.72 && lastTierRef.current < 1) {
        lastTierRef.current = 1;
        void AudioService.playHaptic('light');
      } else if (m < 0.65) {
        lastTierRef.current = 0;
      }
    },
    [levelData.shapes, overlay.visible, snapped, targetLight, toNorm]
  );

  const stageBoxRef = useRef<React.ComponentRef<typeof View>>(null);
  const handleStagePointer = useCallback(
    (pageX: number, pageY: number) => {
      stageBoxRef.current?.measureInWindow((wx: number, wy: number) => {
        updateLightFromLocal(pageX - wx, pageY - wy);
      });
    },
    [updateLightFromLocal]
  );

  const handleUseHint = () => {
    if (overlay.visible || snapped || hintsLeft <= 0) return;
    setHintsLeft((h) => h - 1);
    setHintsUsed((u) => u + 1);
    setShowHintBeam(true);
    AudioService.playEffect('select');
    void AudioService.playHaptic('light');
  };

  const accent = activePhase.targetColor;
  const statusColor = snapped
    ? '#F59E0B'
    : isCharging
      ? '#10B981'
      : matchRatio >= 0.76
        ? '#0EA5E9'
        : palette.textMuted;

  const lampX = toPxX(snapped ? targetLight.x : light.x);
  const lampY = toPxY(snapped ? targetLight.y : light.y);
  const solX = toPxX(targetLight.x);
  const solY = toPxY(targetLight.y);
  const wallBg = isDark ? levelData.wallBgDark : levelData.wallBgLight;

  const ringR = 25;
  const ringCirc = 2 * Math.PI * ringR;
  const ringDashOffset = ringCirc * (1 - lockCharge);

  const activeRange = LEVEL_RANGES[pickerRangeIdx];

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Shadow Stitch"
          levelLabel={levelData.isBoss ? `MASTER ${levelNum}` : `LV ${levelNum}`}
          score={score}
          accentColor={accent}
          onPause={() => setOverlay({ visible: true, mode: 'paused' })}
          onRestart={() => loadLevel(levelNum, false)}
        />

        {/* Sculpture Title, Phase Dots & Live Alignment Meter */}
        <View style={styles.topDeck}>
          <View
            style={[
              styles.meterCard,
              { backgroundColor: palette.surface, borderColor: palette.borderSubtle },
              Shadows.button,
            ]}
          >
            <View style={styles.meterHeader}>
              <Text style={[styles.sculptureTitle, { color: palette.textPrimary }]}>
                {levelData.title}
              </Text>
              <View style={styles.phaseDots}>
                {levelData.phases.map((_, idx) => {
                  const done = idx < phaseIdx || snapped;
                  const active = idx === phaseIdx && !snapped;
                  return (
                    <View
                      key={idx}
                      style={[
                        styles.phaseDot,
                        {
                          backgroundColor: done
                            ? '#10B981'
                            : active
                              ? accent
                              : isDark
                                ? 'rgba(255,255,255,0.18)'
                                : '#CBD5E1',
                          transform: [{ scale: active ? 1.25 : 1 }],
                        },
                      ]}
                    />
                  );
                })}
              </View>
            </View>
            <View
              style={[
                styles.meterTrack,
                { backgroundColor: isDark ? 'rgba(255,255,255,0.12)' : '#E2E8F0' },
              ]}
            >
              <LinearGradient
                colors={
                  snapped
                    ? ['#F59E0B', '#FDE047']
                    : isCharging
                      ? ['#10B981', '#FDE047']
                      : matchRatio >= 0.72
                        ? ['#0EA5E9', '#10B981']
                        : [accent, '#6366F1']
                }
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={[styles.meterFill, { width: `${Math.max(4, matchPct)}%` }]}
              />
            </View>
            <View style={styles.meterFooter}>
              <Text style={[styles.beamLabel, { color: palette.textMuted }]}>
                BEAM {Math.min(phaseIdx + 1, totalPhases)} OF {totalPhases}
              </Text>
              <Text style={[styles.matchValue, { color: statusColor }]}>
                {snapped
                  ? 'ALL LOCKED!'
                  : isCharging
                    ? `HOLD STEADY… ${Math.round(lockCharge * 100)}%`
                    : `${matchPct}% MATCH`}
              </Text>
            </View>
          </View>
        </View>

        {/* Interactive Light Studio Wall */}
        <View style={styles.stageOuter}>
          <ConfettiBurst active={showConfetti} />
          <View
            ref={stageBoxRef}
            onStartShouldSetResponder={() => true}
            onMoveShouldSetResponder={() => true}
            onResponderGrant={(e) => {
              updateLightFromLocal(e.nativeEvent.locationX, e.nativeEvent.locationY);
            }}
            onResponderMove={(e) => {
              if (Platform.OS === 'web') {
                handleStagePointer(e.nativeEvent.pageX, e.nativeEvent.pageY);
              } else {
                updateLightFromLocal(e.nativeEvent.locationX, e.nativeEvent.locationY);
              }
            }}
            style={[
              styles.stageFrame,
              {
                width: stageSize,
                height: stageSize,
                backgroundColor: wallBg,
                borderColor: snapped
                  ? '#F59E0B'
                  : isCharging
                    ? '#10B981'
                    : palette.borderBright,
              },
              Shadows.card,
            ]}
          >
            <Svg width={stageSize} height={stageSize} pointerEvents="none">
              <Defs>
                <RadialGradient
                  id="spotlightGlow"
                  cx={`${(lampX / stageSize) * 100}%`}
                  cy={`${(lampY / stageSize) * 100}%`}
                  r="80%"
                >
                  <Stop
                    offset="0%"
                    stopColor={snapped || isCharging ? '#FEF08A' : isDark ? '#38BDF8' : '#FFFBEB'}
                    stopOpacity={isDark ? 0.36 : 0.94}
                  />
                  <Stop
                    offset="50%"
                    stopColor={snapped ? '#F59E0B' : accent}
                    stopOpacity={isDark ? 0.16 : 0.18}
                  />
                  <Stop offset="100%" stopColor={wallBg} stopOpacity={0} />
                </RadialGradient>
              </Defs>

              <Rect x={0} y={0} width={stageSize} height={stageSize} fill="url(#spotlightGlow)" />

              {/* Subtle studio alignment grid dots */}
              {[0.25, 0.5, 0.75].map((fx) =>
                [0.25, 0.5, 0.75].map((fy) => (
                  <Circle
                    key={`g-${fx}-${fy}`}
                    cx={stageSize * fx}
                    cy={stageSize * fy}
                    r={1.7}
                    fill={isDark ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.08)'}
                  />
                ))
              )}

              {/* Light rays connecting lamp to shapes */}
              {levelData.shapes.map((s) => (
                <Line
                  key={`ray-${s.id}`}
                  x1={lampX}
                  y1={lampY}
                  x2={toPxX(s.x)}
                  y2={toPxY(s.y)}
                  stroke={snapped || isCharging ? '#FDE047' : accent}
                  strokeWidth={1.3}
                  strokeDasharray="4,6"
                  opacity={snapped || isCharging ? 0.5 : 0.2}
                />
              ))}

              {/* Target silhouette dashed outline on the wall */}
              {targetShadows.map((t) =>
                renderShapeSvg(
                  `tgt-${t.id}`,
                  t.kind,
                  toPxX(t.x),
                  toPxY(t.y),
                  t.w * stageSize * 0.44,
                  t.h * stageSize * 0.44,
                  t.rotDeg,
                  snapped || isCharging ? 'rgba(245,158,11,0.18)' : 'transparent',
                  snapped ? '#F59E0B' : isCharging ? '#10B981' : accent,
                  snapped || isCharging ? 3.2 : 2.5,
                  snapped ? undefined : '8,5',
                  0.94
                )
              )}

              {/* Cast live parallax shadows on the wall */}
              {liveShadows.map((sh) =>
                renderShapeSvg(
                  `shd-${sh.id}`,
                  sh.kind,
                  toPxX(sh.x),
                  toPxY(sh.y),
                  sh.w * stageSize * 0.44,
                  sh.h * stageSize * 0.44,
                  sh.rotDeg,
                  snapped
                    ? '#F59E0B'
                    : isCharging
                      ? '#10B981'
                      : isDark
                        ? 'rgba(2,6,12,0.74)'
                        : 'rgba(15,23,42,0.40)',
                  undefined,
                  0,
                  undefined,
                  snapped ? 0.88 : 0.84
                )
              )}

              {/* Elevated floating paper-craft shapes in foreground */}
              {levelData.shapes.map((s) =>
                renderShapeSvg(
                  `obj-${s.id}`,
                  s.kind,
                  toPxX(s.x),
                  toPxY(s.y),
                  s.w * stageSize * 0.44,
                  s.h * stageSize * 0.44,
                  s.rotDeg,
                  isDark ? 'rgba(248,250,252,0.18)' : s.paperColor,
                  isDark ? 'rgba(255,255,255,0.48)' : 'rgba(255,255,255,0.96)',
                  2.2,
                  undefined,
                  0.94
                )
              )}

              {/* Hint target beacon */}
              {showHintBeam && !snapped && (
                <G>
                  <Circle
                    cx={solX}
                    cy={solY}
                    r={28}
                    fill="rgba(250,204,21,0.2)"
                    stroke="#F59E0B"
                    strokeWidth={2.5}
                    strokeDasharray="5,4"
                  />
                  <Circle cx={solX} cy={solY} r={5.5} fill="#F59E0B" />
                </G>
              )}

              {/* Draggable spotlight handle + Hold-to-Lock charge ring */}
              <G>
                <Circle
                  cx={lampX}
                  cy={lampY}
                  r={ringR}
                  fill={snapped || isCharging ? 'rgba(16,185,129,0.18)' : 'rgba(14,165,233,0.16)'}
                  stroke={isDark ? 'rgba(255,255,255,0.16)' : 'rgba(15,23,42,0.1)'}
                  strokeWidth={4}
                />
                {lockCharge > 0 && (
                  <Circle
                    cx={lampX}
                    cy={lampY}
                    r={ringR}
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth={4.5}
                    strokeDasharray={`${ringCirc}, ${ringCirc}`}
                    strokeDashoffset={ringDashOffset}
                    strokeLinecap="round"
                    transform={`rotate(-90, ${lampX}, ${lampY})`}
                  />
                )}
                <Circle
                  cx={lampX}
                  cy={lampY}
                  r={14}
                  fill={snapped || isCharging ? '#FDE047' : '#FFFFFF'}
                  stroke={snapped ? '#D97706' : isCharging ? '#10B981' : accent}
                  strokeWidth={3.5}
                />
                <Circle
                  cx={lampX}
                  cy={lampY}
                  r={5}
                  fill={snapped ? '#D97706' : isCharging ? '#10B981' : accent}
                />
              </G>
            </Svg>

            {phaseFlash && (
              <View pointerEvents="none" style={styles.phaseFlashPill}>
                <Ionicons name="checkmark-circle" size={16} color="#FEF08A" />
                <Text style={styles.phaseFlashText}>{phaseFlash}</Text>
              </View>
            )}

            {!overlay.visible && !snapped && !phaseFlash && matchRatio < 0.35 && (
              <Text pointerEvents="none" style={[styles.dragHint, { color: palette.textMuted }]}>
                ALIGN &amp; HOLD STEADY TO LOCK
              </Text>
            )}
          </View>
        </View>

        {/* Bottom Action Dock */}
        <View
          style={[
            styles.bottomDock,
            { backgroundColor: palette.glassSurfaceStrong, borderColor: palette.borderSubtle },
            Shadows.button,
          ]}
        >
          <Pressable
            onPress={() => {
              setPickerRangeIdx(Math.min(3, Math.floor((levelNum - 1) / 100)));
              setShowPicker(true);
            }}
            style={[styles.dockBtn, { backgroundColor: palette.surfaceLight }]}
          >
            <Ionicons name="grid" size={16} color={palette.textPrimary} />
            <Text style={[styles.dockText, { color: palette.textPrimary }]}>
              {Math.min(unlockedLevel, TOTAL_SHADOW_STITCH_LEVELS)} / {TOTAL_SHADOW_STITCH_LEVELS}
            </Text>
          </Pressable>
          <Pressable
            onPress={handleUseHint}
            disabled={hintsLeft === 0 || snapped}
            style={[
              styles.dockBtn,
              styles.hintBtn,
              (hintsLeft === 0 || snapped) && { opacity: 0.45 },
            ]}
          >
            <Ionicons name="bulb" size={17} color="#78350F" />
            <Text style={[styles.dockText, { color: '#78350F' }]}>Hint ({hintsLeft})</Text>
          </Pressable>
        </View>
      </SafeAreaView>

      {/* Locked 1–60 Level Selector */}
      <Modal
        visible={showPicker}
        transparent
        animationType="fade"
        onRequestClose={() => setShowPicker(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { maxHeight: '76%', backgroundColor: palette.surface, borderColor: palette.borderSubtle },
            ]}
          >
            <View style={styles.modalHeader}>
              <View>
                <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>
                  Select Studio (1–400)
                </Text>
                <Text style={[styles.modalSub, { color: palette.textMuted }]}>
                  Unlocked {Math.min(TOTAL_SHADOW_STITCH_LEVELS, unlockedLevel)} / {TOTAL_SHADOW_STITCH_LEVELS}
                </Text>
              </View>
              <Pressable onPress={() => setShowPicker(false)} hitSlop={8}>
                <Ionicons name="close-circle" size={28} color={palette.textMuted} />
              </Pressable>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.rangeTabsRow}
            >
              {LEVEL_RANGES.map((range, idx) => {
                const selected = idx === pickerRangeIdx;
                return (
                  <Pressable
                    key={range.label}
                    onPress={() => setPickerRangeIdx(idx)}
                    style={[
                      styles.rangeChip,
                      {
                        backgroundColor: selected ? '#0EA5E9' : palette.surfaceLight,
                        borderColor: selected ? '#0284C7' : palette.borderSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.rangeChipText,
                        { color: selected ? '#FFFFFF' : palette.textSecondary },
                      ]}
                    >
                      {range.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <ScrollView contentContainerStyle={styles.pickerGrid}>
              {Array.from({ length: activeRange.end - activeRange.start + 1 }, (_, i) => {
                const lvl = activeRange.start + i;
                const locked = lvl > unlockedLevel;
                const isBoss = lvl % 5 === 0;
                const active = lvl === levelNum;
                return (
                  <Pressable
                    key={lvl}
                    disabled={locked}
                    onPress={() => {
                      setShowPicker(false);
                      loadLevel(lvl, false);
                    }}
                    style={[
                      styles.lvlTile,
                      {
                        backgroundColor: active
                          ? '#0EA5E9'
                          : isBoss && !locked
                            ? 'rgba(245,158,11,0.18)'
                            : palette.surfaceLight,
                        borderColor: isBoss ? '#F59E0B' : palette.borderSubtle,
                      },
                      locked && { opacity: 0.44 },
                    ]}
                  >
                    {locked ? (
                      <View style={{ alignItems: 'center' }}>
                        <Ionicons name="lock-closed" size={11} color="#94A3B8" />
                        <Text style={styles.lvlLockedText}>{lvl}</Text>
                      </View>
                    ) : (
                      <View style={{ alignItems: 'center' }}>
                        <Text
                          style={[
                            styles.lvlText,
                            { color: active ? '#FFFFFF' : palette.textPrimary },
                          ]}
                        >
                          {lvl}
                        </Text>
                        {isBoss && (
                          <Ionicons
                            name="star"
                            size={10}
                            color={active ? '#FEF08A' : '#D97706'}
                          />
                        )}
                      </View>
                    )}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <GameOverlayModal
        visible={overlay.visible}
        mode={overlay.mode}
        title={
          overlay.mode === 'victory'
            ? levelData.isBoss
              ? 'Masterpiece!'
              : 'Sculpture Complete!'
            : overlay.mode === 'paused'
              ? 'Game Paused'
              : 'Shadow Stitch'
        }
        subtitle={
          overlay.mode === 'intro'
            ? `Align all ${totalPhases} light beams and hold steady to lock each shadow into place!`
            : overlay.mode === 'victory'
              ? `All ${totalPhases} beams locked on ${levelData.title}!`
              : `Beam ${phaseIdx + 1}/${totalPhases} • ${matchPct}% match`
        }
        score={score}
        coinsEarned={overlay.coinsEarned}
        stars={overlay.stars}
        primaryLabel={
          overlay.mode === 'paused'
            ? 'Resume'
            : overlay.mode === 'victory'
              ? levelNum < TOTAL_SHADOW_STITCH_LEVELS
                ? `Level ${levelNum + 1}`
                : 'Play Again'
              : 'Play Now'
        }
        onPrimary={() => {
          if (overlay.mode === 'paused') {
            setOverlay({ visible: false, mode: 'paused' });
          } else if (overlay.mode === 'victory') {
            loadLevel(levelNum < TOTAL_SHADOW_STITCH_LEVELS ? levelNum + 1 : 1, false);
          } else {
            loadLevel(levelNum, false);
          }
        }}
        secondaryLabel={overlay.mode === 'intro' ? 'Back' : 'Restart'}
        onSecondary={() => {
          if (overlay.mode === 'intro') router.back();
          else loadLevel(levelNum, false);
        }}
      />
    </UniverseBackground>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    justifyContent: 'space-between',
    paddingBottom: Spacing.md,
  },
  topDeck: {
    paddingHorizontal: Spacing.md,
  },
  meterCard: {
    borderRadius: Radii.lg,
    borderWidth: 1.2,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 6,
  },
  meterHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sculptureTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  phaseDots: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  phaseDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  meterTrack: {
    width: '100%',
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  meterFill: {
    height: '100%',
    borderRadius: 4,
  },
  meterFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  beamLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  matchValue: {
    ...Typography.badge,
    fontSize: 11,
  },
  stageOuter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageFrame: {
    borderRadius: 24,
    borderWidth: 2.2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  phaseFlashPill: {
    position: 'absolute',
    top: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#10B981',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: Radii.pill,
  },
  phaseFlashText: {
    ...Typography.badge,
    color: '#FFFFFF',
    fontSize: 12,
  },
  dragHint: {
    position: 'absolute',
    bottom: 14,
    ...Typography.badge,
    fontSize: 10,
    letterSpacing: 0.8,
  },
  bottomDock: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 6,
    borderRadius: Radii.pill,
    borderWidth: 1.4,
  },
  dockBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: Radii.pill,
  },
  hintBtn: {
    backgroundColor: '#FDE68A',
    borderWidth: 1,
    borderColor: '#F59E0B',
  },
  dockText: {
    ...Typography.badge,
    fontSize: 12,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(11,17,20,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  modalCard: {
    width: '100%',
    borderRadius: Radii.xl,
    borderWidth: 1.2,
    padding: Spacing.md,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  modalTitle: {
    ...Typography.h3,
  },
  modalSub: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  rangeTabsRow: {
    gap: 6,
    paddingBottom: 10,
  },
  rangeChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    borderWidth: 1.2,
  },
  rangeChipText: {
    fontSize: 11,
    fontWeight: '800',
  },
  pickerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
    paddingBottom: 12,
  },
  lvlTile: {
    width: 48,
    height: 46,
    borderRadius: 11,
    borderWidth: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lvlLockedText: {
    fontSize: 9,
    color: '#94A3B8',
    fontWeight: '700',
  },
  lvlText: {
    ...Typography.badge,
    fontSize: 13,
  },
});
