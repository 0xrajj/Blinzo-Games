import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

const TOTAL_LEVELS = 100;
const TRAY_SIZE = 5;
const PLATE_COLORS = [
  '#EF4444', // Red
  '#38BDF8', // Sky
  '#22C55E', // Green
  '#FACC15', // Amber
  '#E879F9', // Fuchsia
  '#FB923C', // Orange
  '#2DD4BF', // Teal
  '#818CF8', // Indigo
];

interface BoltItem {
  id: string;
  x: number; // 0..1 relative to board
  y: number;
  color: string;
  removed: boolean;
}

interface PlateItem {
  id: string;
  x: number; // top-left 0..1
  y: number;
  w: number;
  h: number;
  color: string;
  boltIds: string[];
  dropped: boolean;
}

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

/** Deterministic 100-level Bolt Out generator with guaranteed-pairable screws */
const boltLevelCache = new Map<number, { plates: PlateItem[]; bolts: BoltItem[] }>();

function buildBoltLevel(level: number): { plates: PlateItem[]; bolts: BoltItem[] } {
  const clamped = Math.max(1, Math.min(TOTAL_LEVELS, level));
  const cached = boltLevelCache.get(clamped);
  if (cached) {
    return {
      plates: cached.plates.map((p) => ({ ...p, dropped: false })),
      bolts: cached.bolts.map((b) => ({ ...b, removed: false })),
    };
  }

  const rand = mulberry32(clamped * 7331 + 199);
  const plateCount = Math.min(9, 4 + Math.floor((clamped - 1) / 12));
  const plates: PlateItem[] = [];
  const bolts: BoltItem[] = [];
  let bIdx = 1;

  for (let i = 0; i < plateCount; i++) {
    const color = PLATE_COLORS[(i + clamped) % PLATE_COLORS.length];
    const isHoriz = (i + clamped) % 2 === 0;
    const w = isHoriz ? 0.44 + rand() * 0.16 : 0.18 + rand() * 0.08;
    const h = isHoriz ? 0.16 + rand() * 0.07 : 0.36 + rand() * 0.14;
    const x = 0.07 + rand() * Math.max(0.1, 0.86 - w);
    const y = 0.07 + rand() * Math.max(0.1, 0.86 - h);

    // Every plate has exactly 2 matching screws (always forms clean solvable pairs!)
    const b1: BoltItem = {
      id: `b_${bIdx++}`,
      x: isHoriz ? x + 0.065 : x + w / 2,
      y: isHoriz ? y + h / 2 : y + 0.065,
      color,
      removed: false,
    };
    const b2: BoltItem = {
      id: `b_${bIdx++}`,
      x: isHoriz ? x + w - 0.065 : x + w / 2,
      y: isHoriz ? y + h / 2 : y + h - 0.065,
      color,
      removed: false,
    };
    bolts.push(b1, b2);
    plates.push({
      id: `pl_${i}`,
      x,
      y,
      w,
      h,
      color,
      boltIds: [b1.id, b2.id],
      dropped: false,
    });
  }

  boltLevelCache.set(clamped, { plates, bolts });
  return {
    plates: plates.map((p) => ({ ...p, dropped: false })),
    bolts: bolts.map((b) => ({ ...b, removed: false })),
  };
}

export const BoltOutGame: React.FC = () => {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const { gameProgress, recordGameResult } = useBlinzo();
  const unlockedLevel = Math.min(
    TOTAL_LEVELS,
    Math.max(1, gameProgress.boltOut?.unlockedLevel ?? 1)
  );

  const [levelNum, setLevelNum] = useState(() => unlockedLevel);
  const initial = useMemo(() => buildBoltLevel(levelNum), [levelNum]);
  const [plates, setPlates] = useState<PlateItem[]>(initial.plates);
  const [bolts, setBolts] = useState<BoltItem[]>(initial.bolts);
  const [tray, setTray] = useState<string[]>([]);
  const [lives, setLives] = useState(3);
  const [hintUsed, setHintUsed] = useState(false);
  const [hintColor, setHintColor] = useState<string | null>(null);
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
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const boardSize = Math.min(width - 32, height - 295, 376);

  const loadLevel = useCallback((lvl: number) => {
    if (hintTimerRef.current) {
      clearTimeout(hintTimerRef.current);
      hintTimerRef.current = null;
    }
    const clamped = Math.max(1, Math.min(TOTAL_LEVELS, lvl));
    const data = buildBoltLevel(clamped);
    setLevelNum(clamped);
    setPlates(data.plates);
    setBolts(data.bolts);
    setTray([]);
    setLives(3);
    setHintUsed(false);
    setHintColor(null);
    setShowConfetti(false);
    setOverlay({ visible: false, mode: 'paused' });
  }, []);

  const handleUseHint = useCallback(() => {
    if (hintUsed || overlay.visible) return;
    // Prefer a color already sitting inside the tray so the player clears a pair immediately!
    const activeColors = new Set(bolts.filter((b) => !b.removed).map((b) => b.color));
    const targetColor =
      tray.find((c) => activeColors.has(c)) ?? bolts.find((b) => !b.removed)?.color ?? null;
    if (!targetColor) return;
    setHintUsed(true);
    setHintColor(targetColor);
    AudioService.playEffect('select');
    if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    hintTimerRef.current = setTimeout(() => {
      setHintColor(null);
      hintTimerRef.current = null;
    }, 4500);
  }, [bolts, hintUsed, overlay.visible, tray]);

  const handleBoltTap = useCallback(
    (boltId: string) => {
      if (overlay.visible) return;
      const target = bolts.find((b) => b.id === boltId);
      if (!target || target.removed) return;

      AudioService.playEffect('whoosh');
      void AudioService.playHaptic('light');

      const nextBolts = bolts.map((b) => (b.id === boltId ? { ...b, removed: true } : b));
      const nextTray = [...tray, target.color];

      // Auto-clear matching color pairs from the tray
      let clearedPair = false;
      const counts: Record<string, number> = {};
      for (const c of nextTray) counts[c] = (counts[c] ?? 0) + 1;
      let filteredTray = nextTray;
      for (const [col, cnt] of Object.entries(counts)) {
        if (cnt >= 2) {
          let removed = 0;
          filteredTray = filteredTray.filter((c) => {
            if (c === col && removed < 2) {
              removed += 1;
              return false;
            }
            return true;
          });
          clearedPair = true;
          if (hintColor === col) setHintColor(null);
          AudioService.playEffect('coin');
          void AudioService.playHaptic('medium');
        }
      }

      // Drop any plate whose bolts are all removed
      let droppedNow = 0;
      const nextPlates = plates.map((pl) => {
        if (pl.dropped) return pl;
        const allOut = pl.boltIds.every((id) => nextBolts.find((b) => b.id === id)?.removed);
        if (allOut) {
          droppedNow += 1;
          return { ...pl, dropped: true };
        }
        return pl;
      });
      if (droppedNow > 0) AudioService.playEffect('success');

      setBolts(nextBolts);
      setPlates(nextPlates);
      setTray(filteredTray);

      // Check win
      if (nextPlates.every((p) => p.dropped)) {
        const coinsEarned = 14 + Math.floor(levelNum / 5) * 3;
        const score = levelNum * 120 + lives * 45;
        AudioService.playEffect('victory');
        setShowConfetti(true);
        void recordGameResult({
          gameId: 'boltOut',
          score,
          coinsEarned,
          levelCompleted: levelNum,
          won: true,
        });
        setTimeout(() => {
          setOverlay({
            visible: true,
            mode: 'victory',
            title: levelNum >= TOTAL_LEVELS ? 'Master Mechanic!' : `Level ${levelNum} Unbolted!`,
            subtitle: `All ${plates.length} plates dropped cleanly!`,
            score,
            coinsEarned,
          });
        }, 320);
        return;
      }

      // Lose 1 heart if tray overflows (>= TRAY_SIZE) without clearing a pair
      if (!clearedPair && filteredTray.length >= TRAY_SIZE) {
        const nextLives = Math.max(0, lives - 1);
        setLives(nextLives);
        setTray([]);
        AudioService.playEffect('gameover');
        if (nextLives === 0) {
          setOverlay({
            visible: true,
            mode: 'gameover',
            title: 'Tray Overflowed!',
            subtitle: 'Match same-color screws quickly to keep slots clear.',
          });
        }
      }
    },
    [bolts, hintColor, levelNum, lives, overlay.visible, plates, recordGameResult, tray]
  );

  const remainingPlates = plates.filter((p) => !p.dropped).length;

  return (
    <LinearGradient colors={['#1F1510', '#2E1F16', '#140E0A']} style={styles.root}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} hitSlop={8} style={styles.iconBtn}>
            <Ionicons name="chevron-back" size={24} color="#FEF3C7" />
          </Pressable>
          <Pressable
            onPress={() => {
              AudioService.playEffect('tap');
              setShowPicker(true);
            }}
            style={styles.levelPill}
          >
            <Ionicons name="construct" size={14} color="#FBBF24" />
            <Text style={styles.levelText}>LVL {levelNum} • {remainingPlates} left</Text>
            <Ionicons name="chevron-down" size={13} color="#D6D3D1" />
          </Pressable>
          <View style={styles.topRightActions}>
            <Pressable
              onPress={handleUseHint}
              disabled={hintUsed}
              hitSlop={6}
              style={[styles.iconBtn, hintUsed && { opacity: 0.4 }]}
            >
              <Ionicons name="bulb" size={19} color={hintUsed ? '#78716C' : '#FACC15'} />
              {!hintUsed ? (
                <View style={styles.hintDot}>
                  <Text style={styles.hintDotText}>1</Text>
                </View>
              ) : null}
            </Pressable>
            <Pressable onPress={() => loadLevel(levelNum)} style={styles.iconBtn}>
              <Ionicons name="refresh" size={20} color="#FEF3C7" />
            </Pressable>
          </View>
        </View>

        <View style={styles.heartsRow}>
          {Array.from({ length: 3 }).map((_, idx) => (
            <Ionicons
              key={idx}
              name={idx < lives ? 'heart' : 'heart-outline'}
              size={22}
              color={idx < lives ? '#FF4D6D' : '#57534E'}
            />
          ))}
        </View>

        {/* Metallic Screw Tray (5 slots) */}
        <View style={styles.trayBar}>
          {Array.from({ length: TRAY_SIZE }).map((_, i) => (
            <View
              key={i}
              style={[
                styles.traySlot,
                tray[i]
                  ? {
                      backgroundColor: tray[i],
                      borderColor: '#FFFFFF',
                      shadowColor: tray[i],
                      shadowOpacity: 0.7,
                      shadowRadius: 6,
                    }
                  : null,
              ]}
            >
              {tray[i] ? <Ionicons name="add" size={14} color="rgba(255,255,255,0.85)" /> : null}
            </View>
          ))}
        </View>

        {/* Walnut Wood Workshop Board */}
        <View style={styles.boardWrap}>
          <ConfettiBurst active={showConfetti} />
          <View style={[styles.woodBoard, { width: boardSize, height: boardSize }, Shadows.floating]}>
            {/* Subtle horizontal wood grain planks */}
            {Array.from({ length: 6 }).map((_, idx) => (
              <View
                key={`g_${idx}`}
                pointerEvents="none"
                style={[
                  styles.woodGrain,
                  {
                    top: (idx * boardSize) / 6,
                    height: boardSize / 6,
                    backgroundColor: idx % 2 === 0 ? 'rgba(0,0,0,0.08)' : 'rgba(255,237,213,0.05)',
                  },
                ]}
              />
            ))}

            {/* Beveled Acrylic / Metal Plates */}
            {plates.map((pl) =>
              pl.dropped ? null : (
                <View
                  key={pl.id}
                  style={[
                    styles.plate,
                    {
                      left: pl.x * boardSize,
                      top: pl.y * boardSize,
                      width: pl.w * boardSize,
                      height: pl.h * boardSize,
                      backgroundColor: `${pl.color}DD`,
                    },
                  ]}
                >
                  <View style={styles.plateGloss} />
                </View>
              )
            )}

            {/* 3D Metallic Bolts */}
            {bolts.map((b) => {
              if (b.removed) return null;
              const isHint = hintColor === b.color;
              return (
                <Pressable
                  key={b.id}
                  onPress={() => handleBoltTap(b.id)}
                  hitSlop={10}
                  style={[
                    styles.boltBtn,
                    {
                      left: b.x * boardSize - 16,
                      top: b.y * boardSize - 16,
                      backgroundColor: b.color,
                    },
                    isHint && styles.boltHinted,
                  ]}
                >
                  <View style={styles.boltRim}>
                    <Ionicons name="add" size={16} color="rgba(255,255,255,0.92)" />
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Text style={styles.hintText}>
          Tap matching-color screws to pair them & drop every plate!
        </Text>

        {/* 1-100 Level Picker Modal */}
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
                  const pCount = Math.min(9, 4 + Math.floor((num - 1) / 12));
                  return (
                    <Pressable
                      key={num}
                      disabled={locked}
                      onPress={() => {
                        AudioService.playEffect('tap');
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
                        <>
                          <Text style={[styles.levelTileNum, num === levelNum && { color: '#FFFFFF' }]}>{num}</Text>
                          <Text style={[styles.levelTileSub, num === levelNum && { color: '#FEF3C7' }]}>
                            {pCount} pl
                          </Text>
                        </>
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
          title={overlay.title ?? 'Bolt Out'}
          subtitle={overlay.subtitle ?? ''}
          score={overlay.score}
          coinsEarned={overlay.coinsEarned}
          stars={lives}
          primaryLabel={overlay.mode === 'victory' && levelNum < TOTAL_LEVELS ? 'Next Level' : 'Retry'}
          onPrimary={() =>
            loadLevel(overlay.mode === 'victory' && levelNum < TOTAL_LEVELS ? levelNum + 1 : levelNum)
          }
          secondaryLabel="Levels"
          onSecondary={() => {
            setOverlay((o) => ({ ...o, visible: false }));
            setShowPicker(true);
          }}
          tertiaryLabel="Back to Hub"
          onTertiary={() => router.back()}
        />
      </SafeAreaView>
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  safeArea: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.xs,
  },
  topRightActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(254,243,199,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hintDot: {
    position: 'absolute',
    top: -3,
    right: -3,
    width: 15,
    height: 15,
    borderRadius: 8,
    backgroundColor: '#FACC15',
    borderWidth: 1.5,
    borderColor: '#1F1510',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hintDotText: { fontSize: 9, fontWeight: '900', color: '#1F1510' },
  levelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#3B261B',
    borderWidth: 1,
    borderColor: '#6D4C36',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  levelText: { ...Typography.badge, color: '#FEF3C7', fontSize: 12 },
  heartsRow: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 6 },
  trayBar: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
    marginTop: 10,
    backgroundColor: '#160E0A',
    borderWidth: 1.5,
    borderColor: '#4A3122',
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: Radii.pill,
  },
  traySlot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: '#573B2A',
    backgroundColor: '#291B14',
    alignItems: 'center',
    justifyContent: 'center',
  },
  boardWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  woodBoard: {
    backgroundColor: '#6B462B',
    borderRadius: Radii.xl,
    borderWidth: 5,
    borderColor: '#3B2315',
    position: 'relative',
    overflow: 'hidden',
  },
  woodGrain: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.12)',
  },
  plate: {
    position: 'absolute',
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.48)',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.38,
    shadowRadius: 6,
    elevation: 6,
  },
  plateGloss: {
    position: 'absolute',
    top: 2,
    left: 2,
    right: 2,
    height: '32%',
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  boltBtn: {
    position: 'absolute',
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2.5,
    borderColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.45,
    shadowRadius: 4,
    elevation: 8,
  },
  boltRim: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  boltHinted: {
    borderColor: '#FACC15',
    borderWidth: 3.5,
    shadowColor: '#FACC15',
    shadowOpacity: 0.95,
    shadowRadius: 10,
    elevation: 14,
  },
  hintText: {
    ...Typography.caption,
    color: '#D6D3D1',
    textAlign: 'center',
    paddingBottom: Spacing.md,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.58)',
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
  pickerGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  levelTile: {
    width: 54,
    height: 48,
    borderRadius: Radii.md,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelTileActive: { backgroundColor: '#B45309' },
  levelTileNum: { ...Typography.badge, color: '#1E293B', fontSize: 13 },
  levelTileSub: { fontSize: 8.5, fontWeight: '700', color: '#64748B', marginTop: -2 },
});
