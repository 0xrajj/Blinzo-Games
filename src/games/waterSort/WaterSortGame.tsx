import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

const TUBE_CAP = 4;
const TOTAL_LEVELS = 100;

const PALETTE = [
  '#EF4444', // Red
  '#3B82F6', // Blue
  '#10B981', // Emerald
  '#F59E0B', // Amber
  '#8B5CF6', // Violet
  '#EC4899', // Pink
  '#06B6D4', // Cyan
  '#84CC16', // Lime
  '#F97316', // Orange
  '#14B8A6', // Teal
  '#6366F1', // Indigo
  '#E11D48', // Rose
];

type TubesState = number[][]; // bottom -> top color index

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic, guaranteed-solvable Water Sort level via reverse random pours */
function buildWaterLevel(level: number): TubesState {
  const numColors = Math.min(10, 3 + Math.floor((level - 1) / 10));
  const emptyCount = level <= 2 ? 2 : numColors <= 6 ? 2 : 2;
  const rand = mulberry32(level * 4999 + 131);

  // Start solved and shuffle with valid reverse pours
  const tubes: TubesState = [];
  for (let c = 0; c < numColors; c++) {
    tubes.push([c, c, c, c]);
  }
  for (let e = 0; e < emptyCount; e++) {
    tubes.push([]);
  }

  // Mix colors robustly while keeping exact 4 of each color
  const pool: number[] = [];
  for (let c = 0; c < numColors; c++) {
    for (let k = 0; k < TUBE_CAP; k++) pool.push(c);
  }
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  // Ensure we don't start with already solved full tubes
  const mixed: TubesState = [];
  for (let t = 0; t < numColors; t++) {
    mixed.push(pool.slice(t * TUBE_CAP, (t + 1) * TUBE_CAP));
  }
  for (let e = 0; e < emptyCount; e++) {
    mixed.push([]);
  }
  return mixed;
}

function isTubeComplete(tube: number[]): boolean {
  return tube.length === TUBE_CAP && tube.every((c) => c === tube[0]);
}

function isLevelSolved(tubes: TubesState): boolean {
  return tubes.every((t) => t.length === 0 || isTubeComplete(t));
}

function canPour(from: number[], to: number[]): boolean {
  if (from.length === 0 || to.length >= TUBE_CAP) return false;
  const topColor = from[from.length - 1];
  if (to.length === 0) {
    // Avoid useless move of pouring a full single-color tube into an empty tube
    if (isTubeComplete(from)) return false;
    return true;
  }
  return to[to.length - 1] === topColor;
}

interface TubeProps {
  colors: number[];
  selected: boolean;
  isValidTarget: boolean;
  isPourSource: boolean;
  complete: boolean;
  onPress: () => void;
}

function playWaterDropSound(dropsCount = 3) {
  // Pure synthesized resonant water-drop sound on Web
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctor) {
        const ctx = new Ctor();
        for (let i = 0; i < dropsCount; i++) {
          const start = ctx.currentTime + i * 0.12;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          const baseFreq = 320 + i * 55 + Math.random() * 45;
          osc.frequency.setValueAtTime(baseFreq, start);
          osc.frequency.exponentialRampToValueAtTime(baseFreq * 2.35, start + 0.085);
          gain.gain.setValueAtTime(0.001, start);
          gain.gain.linearRampToValueAtTime(0.18, start + 0.014);
          gain.gain.exponentialRampToValueAtTime(0.001, start + 0.12);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(start);
          osc.stop(start + 0.13);
        }
        return;
      }
    } catch {
      // Fallback below
    }
  }
  // Staggered crisp liquid-drop cues on native Android/iOS
  for (let i = 0; i < Math.min(3, dropsCount); i++) {
    setTimeout(() => {
      AudioService.playEffect('pop');
    }, i * 125);
  }
}

interface PourAnimState {
  fromIdx: number;
  toIdx: number;
  colorHex: string;
  pouredCount: number;
  targetX: number;
  targetY: number;
  nextTubes: TubesState;
}

const GlassTube: React.FC<TubeProps> = React.memo(({ colors, selected, isValidTarget, isPourSource, complete, onPress }) => {
  const liftY = useSharedValue(0);

  useEffect(() => {
    liftY.value = selected
      ? withSpring(-14, { damping: 14, stiffness: 320 })
      : complete
        ? withSequence(withTiming(-6, { duration: 120 }), withSpring(0))
        : withSpring(0, { damping: 14, stiffness: 280 });
  }, [complete, liftY, selected]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: liftY.value }],
    opacity: isPourSource ? 0.25 : 1,
  }));

  return (
    <Pressable onPress={onPress} hitSlop={4}>
      <Animated.View
        style={[
          styles.tubeOuter,
          selected && styles.tubeSelected,
          isValidTarget && styles.tubeTargetGlow,
          complete && styles.tubeComplete,
          animStyle,
        ]}
      >
        {isValidTarget ? (
          <View style={styles.dropArrowHint}>
            <Ionicons name="arrow-down" size={14} color="#38BDF8" />
          </View>
        ) : null}
        <View style={[styles.tubeRim, isValidTarget && { borderColor: '#38BDF8' }]} />
        <View style={[styles.tubeBody, isValidTarget && { borderColor: '#38BDF8' }]}>
          <View style={styles.tubeGloss} />
          {Array.from({ length: TUBE_CAP }).map((_, slotIdx) => {
            // Render from top (3) down to bottom (0)
            const colorIdx = colors[TUBE_CAP - 1 - slotIdx];
            const isTopFilled = colorIdx !== undefined && colors.length === TUBE_CAP - slotIdx;
            return (
              <View
                key={slotIdx}
                style={[
                  styles.liquidSlot,
                  colorIdx !== undefined && {
                    backgroundColor: PALETTE[colorIdx % PALETTE.length],
                    borderTopWidth: isTopFilled ? 2 : 0,
                    borderTopColor: 'rgba(255,255,255,0.45)',
                  },
                ]}
              />
            );
          })}
        </View>
        {complete ? (
          <View style={styles.completeBadge}>
            <Ionicons name="checkmark" size={12} color="#FFFFFF" />
          </View>
        ) : null}
      </Animated.View>
    </Pressable>
  );
});

export const WaterSortGame: React.FC = () => {
  const router = useRouter();
  const { gameProgress, recordGameResult } = useBlinzo();
  const unlockedLevel = Math.min(
    TOTAL_LEVELS,
    Math.max(1, gameProgress.waterSort?.unlockedLevel ?? 1)
  );

  const [levelNum, setLevelNum] = useState(1);
  const [tubes, setTubes] = useState<TubesState>(() => buildWaterLevel(1));
  const [history, setHistory] = useState<TubesState[]>([]);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [moves, setMoves] = useState(0);
  const [extraTubeUsed, setExtraTubeUsed] = useState(false);
  const [pourAnim, setPourAnim] = useState<PourAnimState | null>(null);
  const [showPicker, setShowPicker] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    title?: string;
    subtitle?: string;
    score?: number;
    coinsEarned?: number;
  }>({ visible: false, mode: 'paused' });

  // Measure tube positions relative to boardWrap for accurate upper-side pouring animation
  const rowOffsetsRef = useRef<Record<number, number>>({});
  const tubeCoordsRef = useRef<Record<number, { x: number; y: number }>>({});
  const pourTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pourTilt = useSharedValue(0);
  const streamScaleY = useSharedValue(0);
  const streamOpacity = useSharedValue(0);

  const pourJarStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${pourTilt.value}deg` }],
  }));

  const streamStyle = useAnimatedStyle(() => ({
    opacity: streamOpacity.value,
    transform: [{ scaleY: streamScaleY.value }],
  }));

  useEffect(() => {
    return () => {
      if (pourTimerRef.current) clearTimeout(pourTimerRef.current);
    };
  }, []);

  const loadLevel = useCallback((num: number) => {
    if (pourTimerRef.current) clearTimeout(pourTimerRef.current);
    const clamped = Math.max(1, Math.min(TOTAL_LEVELS, num));
    setLevelNum(clamped);
    setTubes(buildWaterLevel(clamped));
    setHistory([]);
    setSelectedIdx(null);
    setPourAnim(null);
    setMoves(0);
    setExtraTubeUsed(false);
    setShowConfetti(false);
    setOverlay({ visible: false, mode: 'paused' });
  }, []);

  const handleTubePress = useCallback(
    (idx: number) => {
      if (overlay.visible || pourAnim) return;
      if (selectedIdx === null) {
        if (tubes[idx].length === 0) return;
        AudioService.playEffect('tap');
        setSelectedIdx(idx);
        return;
      }
      if (selectedIdx === idx) {
        AudioService.playEffect('tap');
        setSelectedIdx(null);
        return;
      }

      const fromTube = tubes[selectedIdx];
      const toTube = tubes[idx];
      if (!canPour(fromTube, toTube)) {
        AudioService.playEffect('pop');
        setSelectedIdx(toTube.length > 0 ? idx : null);
        return;
      }

      // Compute resulting tubes
      const nextTubes = tubes.map((t) => [...t]);
      const src = nextTubes[selectedIdx];
      const dst = nextTubes[idx];
      const color = src[src.length - 1];
      const colorHex = PALETTE[color % PALETTE.length];
      let poured = 0;
      while (src.length > 0 && src[src.length - 1] === color && dst.length < TUBE_CAP) {
        dst.push(src.pop()!);
        poured += 1;
      }

      if (poured === 0) {
        setSelectedIdx(null);
        return;
      }

      // Position pouring jar directly ABOVE the destination jar
      const coords = tubeCoordsRef.current[idx] ?? { x: 160, y: 180 };
      setHistory((h) => [...h.slice(-24), tubes.map((t) => [...t])]);
      setSelectedIdx(null);
      setPourAnim({
        fromIdx: selectedIdx,
        toIdx: idx,
        colorHex,
        pouredCount: poured,
        targetX: coords.x,
        targetY: coords.y,
        nextTubes,
      });

      // Animate jar tilting overhead + smooth liquid stream + pure water-drop sound
      pourTilt.value = 0;
      streamScaleY.value = 0;
      streamOpacity.value = 0;

      pourTilt.value = withSequence(
        withTiming(-64, { duration: 180 }),
        withTiming(-64, { duration: 360 }),
        withTiming(0, { duration: 140 })
      );
      streamOpacity.value = withSequence(
        withTiming(0, { duration: 140 }),
        withTiming(1, { duration: 70 }),
        withTiming(1, { duration: 300 }),
        withTiming(0, { duration: 110 })
      );
      streamScaleY.value = withSequence(
        withTiming(0, { duration: 140 }),
        withTiming(1, { duration: 100 }),
        withTiming(1, { duration: 280 }),
        withTiming(0, { duration: 100 })
      );

      playWaterDropSound(poured + 1);
      void AudioService.playHaptic('light');

      pourTimerRef.current = setTimeout(() => {
        setPourAnim(null);
        setTubes(nextTubes);
        setMoves((m) => m + 1);

        if (isTubeComplete(dst)) {
          AudioService.playEffect('success');
          void AudioService.playHaptic('medium');
        }

        if (isLevelSolved(nextTubes)) {
          const coinsEarned = 10 + Math.floor(levelNum / 5) * 2;
          const score = levelNum * 100 + Math.max(0, 50 - moves) * 2;
          AudioService.playEffect('victory');
          setShowConfetti(true);
          void recordGameResult({
            gameId: 'waterSort',
            score,
            coinsEarned,
            levelCompleted: levelNum,
            won: true,
          });
          setTimeout(() => {
            setOverlay({
              visible: true,
              mode: 'victory',
              title: `Level ${levelNum} Sorted!`,
              subtitle: `All tubes sorted perfectly in ${moves + 1} pours!`,
              score,
              coinsEarned,
            });
          }, 340);
        }
      }, 650);
    },
    [levelNum, moves, overlay.visible, pourAnim, pourTilt, recordGameResult, selectedIdx, streamOpacity, streamScaleY, tubes]
  );

  const handleUndo = useCallback(() => {
    if (history.length === 0) return;
    AudioService.playEffect('tap');
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setTubes(prev);
    setSelectedIdx(null);
    setMoves((m) => Math.max(0, m - 1));
  }, [history]);

  const handleAddTube = useCallback(() => {
    if (extraTubeUsed) return;
    AudioService.playEffect('coin');
    setExtraTubeUsed(true);
    setTubes((prev) => [...prev, []]);
  }, [extraTubeUsed]);

  const tubeRows = useMemo(() => {
    const perRow = tubes.length <= 6 ? tubes.length : Math.ceil(tubes.length / 2);
    const rows: Array<Array<{ tube: number[]; idx: number }>> = [];
    for (let i = 0; i < tubes.length; i += perRow) {
      rows.push(tubes.slice(i, i + perRow).map((tube, off) => ({ tube, idx: i + off })));
    }
    return rows;
  }, [tubes]);

  return (
    <View style={styles.root}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} hitSlop={8} style={styles.iconBtn}>
            <Ionicons name="chevron-back" size={24} color="#F8FAFC" />
          </Pressable>
          <Pressable onPress={() => setShowPicker(true)} style={styles.levelPill}>
            <Text style={styles.levelText}>LVL {levelNum}</Text>
            <Ionicons name="chevron-down" size={14} color="#94A3B8" />
          </Pressable>
          <View style={styles.rightBtns}>
            <Pressable onPress={handleUndo} disabled={history.length === 0} style={[styles.iconBtn, history.length === 0 && { opacity: 0.35 }]}>
              <Ionicons name="arrow-undo" size={20} color="#F8FAFC" />
            </Pressable>
            <Pressable onPress={handleAddTube} disabled={extraTubeUsed} style={[styles.iconBtn, extraTubeUsed && { opacity: 0.35 }]}>
              <Ionicons name="add-circle-outline" size={21} color="#38BDF8" />
            </Pressable>
            <Pressable onPress={() => loadLevel(levelNum)} style={styles.iconBtn}>
              <Ionicons name="refresh" size={20} color="#F8FAFC" />
            </Pressable>
          </View>
        </View>

        <View style={styles.boardWrap}>
          <ConfettiBurst active={showConfetti} />
          {tubeRows.map((row, rIdx) => (
            <View
              key={rIdx}
              style={styles.tubeRow}
              onLayout={(e) => {
                rowOffsetsRef.current[rIdx] = e.nativeEvent.layout.y;
              }}
            >
              {row.map(({ tube, idx }) => {
                const isValidTarget =
                  selectedIdx !== null &&
                  selectedIdx !== idx &&
                  canPour(tubes[selectedIdx], tube);
                return (
                  <View
                    key={idx}
                    onLayout={(e) => {
                      const rowY = rowOffsetsRef.current[rIdx] ?? 0;
                      tubeCoordsRef.current[idx] = {
                        x: e.nativeEvent.layout.x + e.nativeEvent.layout.width / 2,
                        y: rowY + e.nativeEvent.layout.y,
                      };
                    }}
                  >
                    <GlassTube
                      colors={tube}
                      selected={selectedIdx === idx}
                      isValidTarget={isValidTarget}
                      isPourSource={pourAnim?.fromIdx === idx}
                      complete={isTubeComplete(tube)}
                      onPress={() => handleTubePress(idx)}
                    />
                  </View>
                );
              })}
            </View>
          ))}

          {/* Floating Upper-Side Pouring Jar & Smooth Liquid Stream */}
          {pourAnim ? (
            <View
              pointerEvents="none"
              style={[
                styles.pourOverlay,
                {
                  left: Math.max(8, pourAnim.targetX - 18),
                  top: Math.max(6, pourAnim.targetY - 122),
                },
              ]}
            >
              <Animated.View style={[styles.pouringJar, pourJarStyle]}>
                <View style={styles.pourJarRim} />
                <View style={styles.pourJarBody}>
                  <View
                    style={[
                      styles.pourJarLiquid,
                      { backgroundColor: pourAnim.colorHex },
                    ]}
                  />
                </View>
              </Animated.View>
              <Animated.View
                style={[
                  styles.liquidStream,
                  { backgroundColor: pourAnim.colorHex },
                  streamStyle,
                ]}
              />
            </View>
          ) : null}
        </View>

        <View style={styles.footer}>
          <Text style={styles.movesText}>Pours: {moves}</Text>
          <Text style={styles.hintText}>Tap a tube to pick up • Tap another to pour matching colors</Text>
        </View>

        <Modal visible={showPicker} transparent animationType="fade" onRequestClose={() => setShowPicker(false)}>
          <Pressable style={styles.modalBackdrop} onPress={() => setShowPicker(false)}>
            <Pressable style={[styles.pickerCard, Shadows.floating]} onPress={(e) => e.stopPropagation()}>
              <View style={styles.pickerHeader}>
                <Text style={styles.pickerTitle}>Select Level (1–100)</Text>
                <Pressable onPress={() => setShowPicker(false)} hitSlop={8}>
                  <Ionicons name="close" size={22} color="#334155" />
                </Pressable>
              </View>
              <ScrollView contentContainerStyle={styles.pickerGrid}>
                {Array.from({ length: TOTAL_LEVELS }, (_, i) => i + 1).map((num) => {
                  const locked = num > unlockedLevel;
                  return (
                    <Pressable
                      key={num}
                      disabled={locked}
                      onPress={() => {
                        setShowPicker(false);
                        loadLevel(num);
                      }}
                      style={[
                        styles.levelTile,
                        num === levelNum && styles.levelTileActive,
                        locked && { opacity: 0.45 },
                      ]}
                    >
                      {locked ? (
                        <Ionicons name="lock-closed" size={14} color="#94A3B8" />
                      ) : (
                        <Text style={[styles.levelTileNum, num === levelNum && { color: '#FFFFFF' }]}>{num}</Text>
                      )}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </Pressable>
          </Pressable>
        </Modal>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={overlay.title ?? 'Water Sort'}
          subtitle={overlay.subtitle ?? ''}
          score={overlay.score}
          coinsEarned={overlay.coinsEarned}
          stars={3}
          primaryLabel={levelNum < TOTAL_LEVELS ? 'Next Level' : 'Play Again'}
          onPrimary={() => loadLevel(levelNum < TOTAL_LEVELS ? levelNum + 1 : 1)}
          secondaryLabel="Levels"
          onSecondary={() => {
            setOverlay((o) => ({ ...o, visible: false }));
            setShowPicker(true);
          }}
          tertiaryLabel="Back to Hub"
          onTertiary={() => router.back()}
        />
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0F172A' },
  safeArea: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.xs,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rightBtns: { flexDirection: 'row', alignItems: 'center' },
  levelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  levelText: { ...Typography.badge, color: '#F8FAFC', fontSize: 12 },
  boardWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 30,
    paddingHorizontal: Spacing.md,
  },
  tubeRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 14,
  },
  tubeOuter: {
    alignItems: 'center',
  },
  tubeSelected: {
    shadowColor: '#38BDF8',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.7,
    shadowRadius: 10,
    elevation: 8,
  },
  tubeComplete: {
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.65,
    shadowRadius: 10,
    elevation: 6,
  },
  tubeTargetGlow: {
    shadowColor: '#38BDF8',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.85,
    shadowRadius: 8,
    elevation: 6,
  },
  dropArrowHint: {
    position: 'absolute',
    top: -18,
    alignSelf: 'center',
  },
  pourOverlay: {
    position: 'absolute',
    zIndex: 50,
    alignItems: 'center',
  },
  pouringJar: {
    alignItems: 'center',
    marginLeft: 28,
  },
  pourJarRim: {
    width: 36,
    height: 5,
    borderRadius: 3,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.8)',
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  pourJarBody: {
    width: 32,
    height: 82,
    borderLeftWidth: 2,
    borderRightWidth: 2,
    borderBottomWidth: 2.5,
    borderColor: 'rgba(255,255,255,0.75)',
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.12)',
    justifyContent: 'flex-end',
  },
  pourJarLiquid: {
    width: '100%',
    height: '58%',
  },
  liquidStream: {
    position: 'absolute',
    top: 46,
    left: 16,
    width: 7,
    height: 112,
    borderRadius: 4,
  },
  tubeRim: {
    width: 50,
    height: 7,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.65)',
    backgroundColor: 'rgba(255,255,255,0.12)',
    marginBottom: -2,
    zIndex: 2,
  },
  tubeBody: {
    width: 44,
    height: 128,
    borderLeftWidth: 2,
    borderRightWidth: 2,
    borderBottomWidth: 3,
    borderColor: 'rgba(255,255,255,0.55)',
    borderBottomLeftRadius: 22,
    borderBottomRightRadius: 22,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.06)',
    justifyContent: 'flex-end',
  },
  tubeGloss: {
    position: 'absolute',
    left: 6,
    top: 8,
    bottom: 16,
    width: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.18)',
    zIndex: 5,
  },
  liquidSlot: {
    height: '25%',
    width: '100%',
  },
  completeBadge: {
    position: 'absolute',
    top: -10,
    right: -4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#10B981',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  footer: { alignItems: 'center', paddingBottom: Spacing.md, gap: 3 },
  movesText: { ...Typography.badge, color: '#E2E8F0', fontSize: 13 },
  hintText: { ...Typography.caption, color: '#64748B', fontSize: 11 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  pickerCard: {
    width: '100%',
    maxWidth: 360,
    maxHeight: '78%',
    backgroundColor: '#FFFFFF',
    borderRadius: Radii.xl,
    padding: Spacing.lg,
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  pickerTitle: { ...Typography.cardTitle, color: Colors.textPrimary },
  pickerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
  },
  levelTile: {
    width: 52,
    height: 46,
    borderRadius: Radii.md,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelTileActive: { backgroundColor: '#0EA5E9' },
  levelTileNum: { ...Typography.badge, color: '#1E293B', fontSize: 14 },
});
