import React, { useCallback, useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { AudioService } from '@/services/audio/audioService';
import { Radii, Shadows, Spacing, Typography } from '@/theme';

const PLATE_COLORS = ['#EF4444', '#3B82F6', '#10B981', '#F59E0B', '#EC4899'];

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

function buildBoltLevel(level: number): { plates: PlateItem[]; bolts: BoltItem[] } {
  const plateCount = Math.min(5, 3 + Math.floor((level - 1) / 3));
  const plates: PlateItem[] = [];
  const bolts: BoltItem[] = [];
  let bIdx = 1;

  for (let i = 0; i < plateCount; i++) {
    const color = PLATE_COLORS[i % PLATE_COLORS.length];
    const isHoriz = i % 2 === 0;
    const x = 0.14 + (i * 0.11) % 0.35;
    const y = 0.14 + (i * 0.14) % 0.5;
    const w = isHoriz ? 0.56 : 0.24;
    const h = isHoriz ? 0.18 : 0.42;

    const b1: BoltItem = {
      id: `b_${bIdx++}`,
      x: isHoriz ? x + 0.08 : x + w / 2,
      y: isHoriz ? y + h / 2 : y + 0.08,
      color,
      removed: false,
    };
    const b2: BoltItem = {
      id: `b_${bIdx++}`,
      x: isHoriz ? x + w - 0.08 : x + w / 2,
      y: isHoriz ? y + h / 2 : y + h - 0.08,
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

  return { plates, bolts };
}

export const BoltOutGame: React.FC = () => {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const { gameProgress, recordGameResult } = useBlinzo();
  const unlockedLevel = Math.max(1, gameProgress.boltOut?.unlockedLevel ?? 1);

  const [levelNum, setLevelNum] = useState(() => unlockedLevel);
  const initial = useMemo(() => buildBoltLevel(levelNum), [levelNum]);
  const [plates, setPlates] = useState<PlateItem[]>(initial.plates);
  const [bolts, setBolts] = useState<BoltItem[]>(initial.bolts);
  const [tray, setTray] = useState<string[]>([]);
  const [lives, setLives] = useState(3);
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    title?: string;
    subtitle?: string;
    score?: number;
    coinsEarned?: number;
  }>({ visible: false, mode: 'paused' });

  const boardSize = Math.min(width - 32, height - 280, 360);

  const loadLevel = useCallback((lvl: number) => {
    const data = buildBoltLevel(lvl);
    setLevelNum(lvl);
    setPlates(data.plates);
    setBolts(data.bolts);
    setTray([]);
    setLives(3);
    setShowConfetti(false);
    setOverlay({ visible: false, mode: 'paused' });
  }, []);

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
          AudioService.playEffect('coin');
        }
      }

      // Check which plates now have 0 bolts left and drop them!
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
        const coinsEarned = 15 + levelNum * 3;
        const score = levelNum * 120 + lives * 40;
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
            title: `Level ${levelNum} Unbolted!`,
            subtitle: `All plates dropped cleanly!`,
            score,
            coinsEarned,
          });
        }, 320);
        return;
      }

      // Lose 1 life if tray overflows (>= 5) without clearing a pair
      if (!clearedPair && filteredTray.length >= 5) {
        const nextLives = Math.max(0, lives - 1);
        setLives(nextLives);
        setTray([]);
        AudioService.playEffect('gameover');
        if (nextLives === 0) {
          setOverlay({
            visible: true,
            mode: 'gameover',
            title: 'Tray Overflowed!',
            subtitle: 'Out of hearts! Match same-color screws to keep the tray clear.',
          });
        }
      }
    },
    [bolts, levelNum, lives, overlay.visible, plates, recordGameResult, tray]
  );

  return (
    <View style={styles.root}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} hitSlop={8} style={styles.iconBtn}>
            <Ionicons name="chevron-back" size={24} color="#F8FAFC" />
          </Pressable>
          <View style={styles.levelPill}>
            <Text style={styles.levelText}>LVL {levelNum}</Text>
          </View>
          <Pressable onPress={() => loadLevel(levelNum)} style={styles.iconBtn}>
            <Ionicons name="refresh" size={20} color="#F8FAFC" />
          </Pressable>
        </View>

        <View style={styles.heartsRow}>
          {Array.from({ length: 3 }).map((_, idx) => (
            <Ionicons
              key={idx}
              name={idx < lives ? 'heart' : 'heart-outline'}
              size={24}
              color={idx < lives ? '#FF4D6D' : '#475569'}
            />
          ))}
        </View>

        {/* Screw Tray (5 slots) */}
        <View style={styles.trayBar}>
          {Array.from({ length: 5 }).map((_, i) => (
            <View
              key={i}
              style={[
                styles.traySlot,
                tray[i] ? { backgroundColor: tray[i], borderColor: '#FFFFFF' } : null,
              ]}
            />
          ))}
        </View>

        <View style={styles.boardWrap}>
          <ConfettiBurst active={showConfetti} />
          <View style={[styles.woodBoard, { width: boardSize, height: boardSize }, Shadows.floating]}>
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
                      backgroundColor: `${pl.color}D8`,
                    },
                  ]}
                />
              )
            )}

            {bolts.map((b) =>
              b.removed ? null : (
                <Pressable
                  key={b.id}
                  onPress={() => handleBoltTap(b.id)}
                  hitSlop={10}
                  style={[
                    styles.boltBtn,
                    {
                      left: b.x * boardSize - 15,
                      top: b.y * boardSize - 15,
                      backgroundColor: b.color,
                    },
                  ]}
                >
                  <Ionicons name="add" size={16} color="#FFFFFF" />
                </Pressable>
              )
            )}
          </View>
        </View>

        <Text style={styles.hintText}>
          Tap matching-color screws to drop every plate off the board!
        </Text>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={overlay.title ?? 'Bolt Out'}
          subtitle={overlay.subtitle ?? ''}
          score={overlay.score}
          coinsEarned={overlay.coinsEarned}
          stars={lives}
          primaryLabel={overlay.mode === 'victory' ? 'Next Level' : 'Retry'}
          onPrimary={() => loadLevel(overlay.mode === 'victory' ? levelNum + 1 : levelNum)}
          tertiaryLabel="Back to Hub"
          onTertiary={() => router.back()}
        />
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#1E293B' },
  safeArea: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.xs,
  },
  iconBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  levelPill: { backgroundColor: '#334155', paddingHorizontal: 14, paddingVertical: 6, borderRadius: Radii.pill },
  levelText: { ...Typography.badge, color: '#F8FAFC', fontSize: 12 },
  heartsRow: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 6 },
  trayBar: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
    marginTop: 12,
    backgroundColor: '#0F172A',
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: Radii.pill,
  },
  traySlot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#334155',
    backgroundColor: '#1E293B',
  },
  boardWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  woodBoard: {
    backgroundColor: '#785937',
    borderRadius: Radii.xl,
    borderWidth: 4,
    borderColor: '#4A2C1D',
    position: 'relative',
    overflow: 'hidden',
  },
  plate: {
    position: 'absolute',
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.45)',
  },
  boltBtn: {
    position: 'absolute',
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
  },
  hintText: {
    ...Typography.caption,
    color: '#94A3B8',
    textAlign: 'center',
    paddingBottom: Spacing.md,
  },
});
