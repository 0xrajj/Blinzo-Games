import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Dimensions,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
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
  BIOMES,
  BLOCK_PALETTES,
  FallingSlice,
  FloatingPopup,
  GOLD_PALETTE,
  MODE_CONFIGS,
  ShockwaveEffect,
  StackBlock,
  StackGameMode,
} from './types';
import {
  AnimatedFallingSlice,
  AnimatedPopup,
  AnimatedShockwave,
  BLOCK_HEIGHT,
  Block3D,
  SkyBackdrop,
} from './PerfectStackVisuals';

const { width: WINDOW_WIDTH, height: WINDOW_HEIGHT } = Dimensions.get('window');
const PLAY_WIDTH = Math.min(WINDOW_WIDTH - 32, 376);
const PLAY_HEIGHT = Math.max(340, Math.min(430, WINDOW_HEIGHT - 290));
const INITIAL_WIDTH = 164;
const MAX_VISIBLE_BLOCKS = Math.max(8, Math.floor((PLAY_HEIGHT - 96) / BLOCK_HEIGHT));
const STREAK_FOR_EXPAND = 5;
const SLOW_MO_DURATION_MS = 4000;

export const PerfectStackGame: React.FC = () => {
  const router = useRouter();
  const { highScores, recordGameResult } = useBlinzo();

  const [mode, setMode] = useState<StackGameMode>('classic');
  const modeConfig = MODE_CONFIGS[mode];

  const [blocks, setBlocks] = useState<StackBlock[]>([
    {
      id: 0,
      x: (PLAY_WIDTH - INITIAL_WIDTH) / 2,
      width: INITIAL_WIDTH,
      palette: BLOCK_PALETTES[0],
    },
  ]);
  const [fallingSlices, setFallingSlices] = useState<FallingSlice[]>([]);
  const [shockwaves, setShockwaves] = useState<ShockwaveEffect[]>([]);
  const [popups, setPopups] = useState<FloatingPopup[]>([]);

  const [activeX, setActiveX] = useState(0);
  const [activeWidth, setActiveWidth] = useState(INITIAL_WIDTH);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [perfectCount, setPerfectCount] = useState(0);
  const [bonusCoins, setBonusCoins] = useState(0);
  const [focusCharges, setFocusCharges] = useState(modeConfig.initialFocusCharges);
  const [slowMoRemainingMs, setSlowMoRemainingMs] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);

  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const stateRef = useRef({
    x: 0,
    dir: 1,
    speed: modeConfig.baseSpeed,
    width: INITIAL_WIDTH,
    playing: false,
    lastFrameTime: 0,
    slowMoUntil: 0,
    mode: 'classic' as StackGameMode,
  });

  const rafRef = useRef<number | null>(null);
  const dropRef = useRef<() => void>(() => {});
  const focusRef = useRef<() => void>(() => {});

  // Animated stage effects
  const shakeX = useSharedValue(0);
  const towerBounceY = useSharedValue(0);

  const stageAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }],
  }));

  const towerAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: towerBounceY.value }],
  }));

  const triggerShake = useCallback(
    (intensity = 6) => {
      shakeX.value = withSequence(
        withTiming(-intensity, { duration: 40 }),
        withTiming(intensity, { duration: 40 }),
        withTiming(-intensity * 0.6, { duration: 40 }),
        withTiming(intensity * 0.4, { duration: 40 }),
        withTiming(0, { duration: 40 })
      );
    },
    [shakeX]
  );

  const triggerBounce = useCallback(() => {
    towerBounceY.value = withSequence(
      withTiming(3.5, { duration: 55, easing: Easing.out(Easing.quad) }),
      withSpring(0, { damping: 14, stiffness: 260 })
    );
  }, [towerBounceY]);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const startLoop = useCallback(() => {
    stopLoop();
    stateRef.current.lastFrameTime = 0;

    const step = (now: number) => {
      const s = stateRef.current;
      if (!s.playing) return;

      const dt =
        s.lastFrameTime === 0
          ? 1
          : Math.min(2.2, Math.max(0.4, (now - s.lastFrameTime) / 16.667));
      s.lastFrameTime = now;

      const nowEpoch = Date.now();
      const isSlowMo = nowEpoch < s.slowMoUntil;
      const effectiveSpeed = isSlowMo ? s.speed * 0.46 : s.speed;

      if (isSlowMo) {
        setSlowMoRemainingMs(Math.max(0, s.slowMoUntil - nowEpoch));
      } else if (s.slowMoUntil !== 0) {
        s.slowMoUntil = 0;
        setSlowMoRemainingMs(0);
      }

      s.x += s.dir * effectiveSpeed * dt;
      if (s.x + s.width >= PLAY_WIDTH) {
        s.x = PLAY_WIDTH - s.width;
        s.dir = -1;
      } else if (s.x <= 0) {
        s.x = 0;
        s.dir = 1;
      }
      setActiveX(s.x);
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
  }, [stopLoop]);

  useEffect(() => {
    return () => stopLoop();
  }, [stopLoop]);

  const handleBackgroundPause = useCallback(() => {
    if (stateRef.current.playing) {
      stateRef.current.playing = false;
      stopLoop();
      setOverlay({ visible: true, mode: 'paused' });
    }
  }, [stopLoop]);

  useAppStatePause(handleBackgroundPause, !overlay.visible);

  const resetGame = useCallback(
    (showIntro = false, targetMode: StackGameMode = mode) => {
      stopLoop();
      const cfg = MODE_CONFIGS[targetMode];
      const base: StackBlock = {
        id: 0,
        x: (PLAY_WIDTH - INITIAL_WIDTH) / 2,
        width: INITIAL_WIDTH,
        palette: BLOCK_PALETTES[0],
      };

      setBlocks([base]);
      setFallingSlices([]);
      setShockwaves([]);
      setPopups([]);
      setActiveX(0);
      setActiveWidth(INITIAL_WIDTH);
      setScore(0);
      setCombo(0);
      setMaxCombo(0);
      setPerfectCount(0);
      setBonusCoins(0);
      setFocusCharges(cfg.initialFocusCharges);
      setSlowMoRemainingMs(0);
      setShowConfetti(false);

      stateRef.current = {
        x: 0,
        dir: 1,
        speed: cfg.baseSpeed,
        width: INITIAL_WIDTH,
        playing: !showIntro,
        lastFrameTime: 0,
        slowMoUntil: 0,
        mode: targetMode,
      };

      setOverlay({ visible: showIntro, mode: 'intro' });
      if (!showIntro) startLoop();
    },
    [mode, startLoop, stopLoop]
  );

  const handleSelectMode = useCallback(
    (nextMode: StackGameMode) => {
      if (nextMode === mode) return;
      AudioService.playEffect('select');
      setMode(nextMode);
      resetGame(overlay.visible && overlay.mode === 'intro', nextMode);
    },
    [mode, overlay.mode, overlay.visible, resetGame]
  );

  const { scheduleTimeout } = useTimeoutRegistry();
  const addPopup = useCallback((popup: FloatingPopup) => {
    setPopups((prev) => [...prev.slice(-4), popup]);
    scheduleTimeout(() => {
      setPopups((prev) => prev.filter((p) => p.id !== popup.id));
    }, 800);
  }, [scheduleTimeout]);

  const addShockwave = useCallback((wave: ShockwaveEffect) => {
    setShockwaves((prev) => [...prev.slice(-3), wave]);
    scheduleTimeout(() => {
      setShockwaves((prev) => prev.filter((w) => w.id !== wave.id));
    }, 400);
  }, [scheduleTimeout]);

  const handleActivateFocus = useCallback(() => {
    if (overlay.visible || !stateRef.current.playing) return;
    if (focusCharges <= 0 || Date.now() < stateRef.current.slowMoUntil) return;

    AudioService.playEffect('whoosh');
    void AudioService.playHaptic('medium');
    setFocusCharges((c) => Math.max(0, c - 1));
    stateRef.current.slowMoUntil = Date.now() + SLOW_MO_DURATION_MS;
    setSlowMoRemainingMs(SLOW_MO_DURATION_MS);
  }, [focusCharges, overlay.visible]);

  const handleDrop = useCallback(() => {
    if (overlay.visible || !stateRef.current.playing) return;

    const s = stateRef.current;
    const cfg = MODE_CONFIGS[s.mode];
    const prev = blocks[blocks.length - 1];
    const diff = s.x - prev.x;
    const isPerfect = Math.abs(diff) <= cfg.perfectTolerance;

    const placedX = isPerfect ? prev.x : Math.max(s.x, prev.x);
    const placedEnd = isPerfect
      ? prev.x + prev.width
      : Math.min(s.x + s.width, prev.x + prev.width);
    let overlapWidth = placedEnd - placedX;

    const nextScore = score + 1;
    const isGoldenUpcoming = nextScore % 7 === 0;
    const upcomingPalette = isGoldenUpcoming
      ? GOLD_PALETTE
      : BLOCK_PALETTES[nextScore % BLOCK_PALETTES.length];

    // Missed completely
    if (overlapWidth <= 2) {
      s.playing = false;
      stopLoop();
      triggerShake(9);
      AudioService.playEffect('gameover');

      const dropBottom = Math.min(blocks.length, MAX_VISIBLE_BLOCKS) * BLOCK_HEIGHT + 16;
      setFallingSlices((prevSlices) => [
        ...prevSlices.slice(-3),
        {
          id: Date.now(),
          x: s.x,
          bottom: dropBottom,
          width: s.width,
          palette: upcomingPalette,
          dir: diff >= 0 ? 1 : -1,
        },
      ]);

      const totalCoins = Math.max(5, Math.round(score * 2 * cfg.coinMultiplier + bonusCoins));
      recordGameResult({
        gameId: 'perfectStack',
        score,
        coinsEarned: totalCoins,
        won: score >= 10,
      });
      setOverlay({ visible: true, mode: 'gameover', coinsEarned: totalCoins });
      return;
    }

    const nextCombo = isPerfect ? combo + 1 : 0;
    const nextMaxCombo = Math.max(maxCombo, nextCombo);
    const landedBottom = Math.min(blocks.length, MAX_VISIBLE_BLOCKS) * BLOCK_HEIGHT + 16;
    const centerX = placedX + overlapWidth / 2;

    triggerBounce();

    let finalWidth = overlapWidth;
    let finalX = placedX;
    let earnedThisDrop = 0;

    if (isGoldenUpcoming) {
      earnedThisDrop += (isPerfect ? 5 : 3) * cfg.coinMultiplier;
    }

    if (isPerfect) {
      setPerfectCount((c) => c + 1);
      const isStreakExpand = nextCombo > 0 && nextCombo % STREAK_FOR_EXPAND === 0;

      if (isStreakExpand) {
        const expanded = Math.min(INITIAL_WIDTH, overlapWidth + 18);
        const delta = expanded - overlapWidth;
        finalWidth = expanded;
        finalX = Math.max(0, Math.min(PLAY_WIDTH - expanded, placedX - delta / 2));
        setFocusCharges((c) => Math.min(5, c + 1));
        earnedThisDrop += 3 * cfg.coinMultiplier;
        setShowConfetti(true);
        AudioService.playEffect('victory');
        addPopup({
          id: Date.now() + Math.random(),
          text: `STREAK x${nextCombo}!`,
          subtext: delta > 0 ? `+WIDTH & +1 FOCUS` : `+1 FOCUS • +${earnedThisDrop} COINS`,
          x: centerX,
          bottom: landedBottom + 28,
          color: '#FDE047',
        });
      } else {
        setShowConfetti(nextCombo >= 3);
        AudioService.playEffect(isGoldenUpcoming ? 'coin' : 'success');
        addPopup({
          id: Date.now() + Math.random(),
          text: nextCombo > 1 ? `PERFECT x${nextCombo}!` : 'PERFECT!',
          subtext: isGoldenUpcoming ? `+${earnedThisDrop} COINS` : undefined,
          x: centerX,
          bottom: landedBottom + 26,
          color: nextCombo >= 3 ? '#FDE047' : '#FFFFFF',
        });
      }

      addShockwave({
        id: Date.now() + Math.random(),
        x: finalX,
        bottom: landedBottom,
        width: finalWidth,
        color: isGoldenUpcoming ? '#FACC15' : '#FFFFFF',
      });
    } else {
      setShowConfetti(false);
      AudioService.playEffect(isGoldenUpcoming ? 'coin' : 'tap');
      triggerShake(3);

      const cutWidth = s.width - overlapWidth;
      if (cutWidth > 2) {
        const cutX = diff > 0 ? placedEnd : s.x;
        setFallingSlices((prevSlices) => [
          ...prevSlices.slice(-3),
          {
            id: Date.now() + Math.random(),
            x: cutX,
            bottom: landedBottom,
            width: cutWidth,
            palette: upcomingPalette,
            dir: diff > 0 ? 1 : -1,
          },
        ]);
      }

      addPopup({
        id: Date.now() + Math.random(),
        text: isGoldenUpcoming ? `+${earnedThisDrop} COINS` : '+1',
        x: centerX,
        bottom: landedBottom + 24,
        color: isGoldenUpcoming ? '#FDE047' : 'rgba(255,255,255,0.92)',
      });
    }

    if (earnedThisDrop > 0) {
      setBonusCoins((c) => c + earnedThisDrop);
    }

    const nextBlock: StackBlock = {
      id: nextScore,
      x: finalX,
      width: finalWidth,
      palette: upcomingPalette,
      isGolden: isGoldenUpcoming,
      isPerfect,
    };

    setBlocks((b) => [...b, nextBlock]);
    setScore(nextScore);
    setCombo(nextCombo);
    setMaxCombo(nextMaxCombo);
    setActiveWidth(finalWidth);

    // Prepare next moving block
    const nextDir = nextScore % 2 === 0 ? 1 : -1;
    s.x = nextDir === 1 ? 0 : PLAY_WIDTH - finalWidth;
    s.dir = nextDir;
    s.width = finalWidth;
    s.speed = Math.min(cfg.maxSpeed, cfg.baseSpeed + nextScore * cfg.speedStep);
    setActiveX(s.x);
  }, [
    addPopup,
    addShockwave,
    blocks,
    bonusCoins,
    combo,
    maxCombo,
    overlay.visible,
    recordGameResult,
    score,
    stopLoop,
    triggerBounce,
    triggerShake,
  ]);

  dropRef.current = handleDrop;
  focusRef.current = handleActivateFocus;

  // Web keyboard controls (Space / Enter / ArrowDown to drop, F for Focus, P/Esc to pause)
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Space' || e.code === 'ArrowDown' || e.code === 'Enter') {
        if (!overlay.visible) {
          e.preventDefault();
          dropRef.current();
        }
      } else if (e.code === 'KeyF') {
        if (!overlay.visible) {
          e.preventDefault();
          focusRef.current();
        }
      } else if (e.code === 'KeyP' || e.code === 'Escape') {
        if (!overlay.visible && stateRef.current.playing) {
          stateRef.current.playing = false;
          stopLoop();
          setOverlay({ visible: true, mode: 'paused' });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [overlay.visible, stopLoop]);

  const currentBiome = useMemo(() => {
    let chosen = BIOMES[0];
    for (const b of BIOMES) {
      if (score >= b.minBlocks) chosen = b;
    }
    return chosen;
  }, [score]);

  const visibleStart = Math.max(0, blocks.length - MAX_VISIBLE_BLOCKS);
  const visibleBlocks = blocks.slice(visibleStart);
  const activeBottom = visibleBlocks.length * BLOCK_HEIGHT;
  const topBlock = blocks[blocks.length - 1];

  const nextBlockNumber = score + 1;
  const nextIsGolden = nextBlockNumber % 7 === 0;
  const nextPalette = nextIsGolden
    ? GOLD_PALETTE
    : BLOCK_PALETTES[nextBlockNumber % BLOCK_PALETTES.length];

  const feverActive = combo >= 3;
  const slowMoActive = slowMoRemainingMs > 0;
  const speedMultiplier = (stateRef.current.speed / modeConfig.baseSpeed).toFixed(1);
  const streakProgress = combo % STREAK_FOR_EXPAND;

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Perfect Stack"
          levelLabel={`BEST ${Math.max(highScores.perfectStack, score)}`}
          score={score}
          accentColor={modeConfig.accentColor}
          onPause={() => {
            stateRef.current.playing = false;
            stopLoop();
            setOverlay({ visible: true, mode: 'paused' });
          }}
          onRestart={() => resetGame(false)}
        />

        {/* Mode Selector & Live Telemetry */}
        <View style={styles.topBar}>
          <View style={styles.modeRow}>
            {(Object.keys(MODE_CONFIGS) as StackGameMode[]).map((m) => {
              const cfg = MODE_CONFIGS[m];
              const active = mode === m;
              return (
                <Pressable
                  key={m}
                  onPress={() => handleSelectMode(m)}
                  disabled={!overlay.visible && score > 0}
                  style={[
                    styles.modePill,
                    active && { backgroundColor: cfg.accentColor, borderColor: cfg.accentColor },
                    !overlay.visible && score > 0 && !active && { opacity: 0.45 },
                  ]}
                >
                  <Text style={[styles.modePillText, active && { color: '#FFFFFF' }]}>
                    {cfg.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.telemetryRow}>
            <View style={styles.telemetryChip}>
              <Ionicons name="flame" size={13} color={feverActive ? '#F59E0B' : Colors.textMuted} />
              <Text style={styles.telemetryText}>
                {combo > 0 ? `x${combo}` : 'Streak'}
              </Text>
              <View style={styles.streakDots}>
                {Array.from({ length: STREAK_FOR_EXPAND }).map((_, i) => (
                  <View
                    key={i}
                    style={[
                      styles.streakDot,
                      i < streakProgress && { backgroundColor: '#F59E0B' },
                      combo > 0 && streakProgress === 0 && { backgroundColor: '#10B981' },
                    ]}
                  />
                ))}
              </View>
            </View>

            <View style={styles.telemetryChip}>
              <Ionicons name="speedometer-outline" size={13} color={Colors.electricBlue} />
              <Text style={styles.telemetryText}>{speedMultiplier}x</Text>
            </View>

            <View style={styles.telemetryChip}>
              <Ionicons name="cash-outline" size={13} color="#D97706" />
              <Text style={styles.telemetryText}>+{bonusCoins}</Text>
            </View>
          </View>
        </View>

        {/* Main Interactive Stage */}
        <View style={styles.stageWrap}>
          <Animated.View style={stageAnimStyle}>
            <Pressable
              onPressIn={handleDrop}
              style={[
                styles.stage,
                Shadows.floating,
                feverActive && styles.stageFever,
              ]}
            >
              <SkyBackdrop biome={currentBiome} slowMoActive={slowMoActive} />
              <ConfettiBurst active={showConfetti} />

              {/* Biome & Altitude HUD inside stage */}
              <View style={styles.stageHeader} pointerEvents="none">
                <View style={[styles.biomeBadge, { backgroundColor: currentBiome.badgeBg }]}>
                  <Text style={[styles.biomeText, { color: currentBiome.textColor }]}>
                    {currentBiome.name.toUpperCase()} • {score * 10}m
                  </Text>
                </View>

                {nextIsGolden && !overlay.visible ? (
                  <View style={styles.goldenHintBadge}>
                    <Ionicons name="star" size={11} color="#92400E" />
                    <Text style={styles.goldenHintText}>GOLD BLOCK</Text>
                  </View>
                ) : null}
              </View>

              {/* Subtle Alignment Guide Lines from Top Block */}
              {!overlay.visible && (
                <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                  <View
                    style={[
                      styles.guideLine,
                      { left: topBlock.x, bottom: activeBottom + 16 },
                    ]}
                  />
                  <View
                    style={[
                      styles.guideLine,
                      { left: topBlock.x + topBlock.width - 1, bottom: activeBottom + 16 },
                    ]}
                  />
                </View>
              )}

              {/* Tower & Effects */}
              <Animated.View style={[StyleSheet.absoluteFill, towerAnimStyle]} pointerEvents="none">
                {visibleBlocks.map((block, idx) => (
                  <View
                    key={block.id}
                    style={{
                      position: 'absolute',
                      left: block.x,
                      bottom: idx * BLOCK_HEIGHT + 16,
                    }}
                  >
                    <Block3D
                      width={block.width}
                      palette={block.palette}
                      isGolden={block.isGolden}
                    />
                  </View>
                ))}

                {shockwaves.map((wave) => (
                  <AnimatedShockwave key={wave.id} wave={wave} />
                ))}

                {fallingSlices.map((slice) => (
                  <AnimatedFallingSlice key={slice.id} slice={slice} />
                ))}

                {popups.map((popup) => (
                  <AnimatedPopup key={popup.id} popup={popup} />
                ))}
              </Animated.View>

              {/* Subtle Vertical Alignment Guides above Top Block */}
              {!overlay.visible && visibleBlocks.length > 0 ? (() => {
                const topBlock = visibleBlocks[visibleBlocks.length - 1];
                return (
                  <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                    <View
                      style={{
                        position: 'absolute',
                        left: topBlock.x,
                        bottom: visibleBlocks.length * BLOCK_HEIGHT + 16,
                        width: topBlock.width,
                        height: BLOCK_HEIGHT + 28,
                        borderLeftWidth: 1,
                        borderRightWidth: 1,
                        borderColor: feverActive
                          ? 'rgba(250,204,21,0.42)'
                          : 'rgba(255,255,255,0.22)',
                      }}
                    />
                  </View>
                );
              })() : null}

              {/* Moving Active Block */}
              {!overlay.visible ? (
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    left: activeX,
                    bottom: activeBottom + 16,
                  }}
                >
                  <Block3D
                    width={activeWidth}
                    palette={nextPalette}
                    isActive
                    isGolden={nextIsGolden}
                    feverActive={feverActive}
                  />
                </View>
              ) : null}
            </Pressable>
          </Animated.View>
        </View>

        {/* Bottom Tactile Controls */}
        <View style={styles.controlsBar}>
          <Pressable
            onPressIn={handleActivateFocus}
            disabled={overlay.visible || focusCharges <= 0 || slowMoActive}
            style={({ pressed }) => [
              styles.focusBtn,
              Shadows.button,
              slowMoActive && styles.focusBtnActive,
              (overlay.visible || focusCharges <= 0) && !slowMoActive && styles.btnDisabled,
              pressed && { transform: [{ scale: 0.96 }] },
            ]}
          >
            <Ionicons
              name="hourglass-outline"
              size={18}
              color={slowMoActive ? '#FFFFFF' : Colors.electricBlue}
            />
            <View>
              <Text style={[styles.focusTitle, slowMoActive && { color: '#FFFFFF' }]}>
                {slowMoActive ? `${(slowMoRemainingMs / 1000).toFixed(1)}s` : 'FOCUS'}
              </Text>
              <Text style={[styles.focusSub, slowMoActive && { color: '#E0F2FE' }]}>
                {slowMoActive ? 'SLOW-MO' : `${focusCharges} left`}
              </Text>
            </View>
          </Pressable>

          <Pressable
            onPressIn={handleDrop}
            disabled={overlay.visible}
            style={({ pressed }) => [
              styles.dropBtn,
              Shadows.button,
              { backgroundColor: modeConfig.accentColor },
              overlay.visible && styles.btnDisabled,
              pressed && { transform: [{ scale: 0.97 }], opacity: 0.92 },
            ]}
          >
            <Ionicons name="arrow-down-circle" size={22} color="#FFFFFF" />
            <Text style={styles.dropBtnText}>
              {Platform.OS === 'web' ? 'DROP BLOCK (SPACE)' : 'TAP TO DROP'}
            </Text>
          </Pressable>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={
            overlay.mode === 'intro'
              ? 'Perfect Stack'
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : 'Tower Toppled!'
          }
          subtitle={
            overlay.mode === 'intro'
              ? `${modeConfig.label}: ${modeConfig.tagline}. Stack 5 Perfects in a row to widen your block & earn Focus!`
              : overlay.mode === 'paused'
                ? `Mode: ${modeConfig.label} • Altitude: ${score * 10}m`
                : `${score} blocks (${score * 10}m) • ${perfectCount} Perfects • Best Streak x${maxCombo}`
          }
          score={overlay.mode === 'gameover' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Start Stacking'
              : overlay.mode === 'paused'
                ? 'Resume'
                : 'Play Again'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro' || overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
              stateRef.current.playing = true;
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
  topBar: {
    paddingHorizontal: Spacing.lg,
    gap: 8,
    marginBottom: 4,
  },
  modeRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  modePill: {
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surface,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
  },
  modePillText: {
    ...Typography.badge,
    fontSize: 11,
    color: Colors.textSecondary,
  },
  telemetryRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  telemetryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  telemetryText: {
    ...Typography.badge,
    fontSize: 11,
    color: Colors.textPrimary,
  },
  streakDots: {
    flexDirection: 'row',
    gap: 3,
    marginLeft: 2,
  },
  streakDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.borderBright,
  },
  stageWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stage: {
    width: PLAY_WIDTH,
    height: PLAY_HEIGHT,
    borderRadius: Radii.xl,
    borderWidth: 2.5,
    borderColor: Colors.borderSubtle,
    overflow: 'hidden',
  },
  stageFever: {
    borderColor: '#FACC15',
    borderWidth: 3,
  },
  stageHeader: {
    position: 'absolute',
    top: 10,
    left: 12,
    right: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 10,
  },
  biomeBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  biomeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  goldenHintBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF08A',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: '#F59E0B',
  },
  goldenHintText: {
    fontSize: 10,
    fontWeight: '900',
    color: '#92400E',
  },
  guideLine: {
    position: 'absolute',
    top: 38,
    width: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
  },
  controlsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: Spacing.lg,
    paddingTop: 8,
    paddingBottom: Spacing.md,
    maxWidth: 420,
    width: '100%',
    alignSelf: 'center',
  },
  focusBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: Colors.surface,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: Radii.lg,
  },
  focusBtnActive: {
    backgroundColor: Colors.electricBlue,
    borderColor: Colors.electricBlue,
  },
  focusTitle: {
    fontSize: 12,
    fontWeight: '900',
    color: Colors.textPrimary,
    lineHeight: 14,
  },
  focusSub: {
    fontSize: 10,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  dropBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: Radii.lg,
  },
  dropBtnText: {
    fontSize: 14,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  btnDisabled: {
    opacity: 0.5,
  },
});
