import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dimensions, GestureResponderEvent, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
} from 'react-native-reanimated';
import { UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

type Dir = 'up' | 'down' | 'left' | 'right';
type Grid = number[][];

const BOARD_W = Math.min(Dimensions.get('window').width - 36, 340);
const TILE_SIZE = Math.floor((BOARD_W - 40) / 4);

const TILE_STYLE: Record<number, { bg: string; text: string }> = {
  0: { bg: '#E2E8F0', text: 'transparent' },
  2: { bg: '#FFFBEB', text: '#14213D' },
  4: { bg: '#FEF08A', text: '#14213D' },
  8: { bg: '#FDBA74', text: '#FFFFFF' },
  16: { bg: '#FF7A1A', text: '#FFFFFF' },
  32: { bg: '#FF5A5F', text: '#FFFFFF' },
  64: { bg: '#EF4444', text: '#FFFFFF' },
  128: { bg: '#38BDF8', text: '#FFFFFF' },
  256: { bg: '#2563EB', text: '#FFFFFF' },
  512: { bg: '#10B981', text: '#FFFFFF' },
  1024: { bg: '#EC4899', text: '#FFFFFF' },
  2048: { bg: '#FFC800', text: '#14213D' },
};

function spawnTile(grid: Grid): Grid {
  const empty: Array<{ r: number; c: number }> = [];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      if (grid[r][c] === 0) empty.push({ r, c });
    }
  }
  if (empty.length === 0) return grid;
  const pick = empty[Math.floor(Math.random() * empty.length)];
  const next = grid.map((row) => [...row]);
  next[pick.r][pick.c] = Math.random() < 0.85 ? 2 : 4;
  return next;
}

function createInitialGrid(): Grid {
  const empty = Array.from({ length: 4 }, () => Array(4).fill(0));
  return spawnTile(spawnTile(empty));
}

function slideLineLeft(line: number[]): { result: number[]; gained: number } {
  const nonZero = line.filter((v) => v !== 0);
  const out: number[] = [];
  let gained = 0;
  for (let i = 0; i < nonZero.length; i++) {
    if (i + 1 < nonZero.length && nonZero[i] === nonZero[i + 1]) {
      const merged = nonZero[i] * 2;
      out.push(merged);
      gained += merged;
      i += 1;
    } else {
      out.push(nonZero[i]);
    }
  }
  while (out.length < 4) out.push(0);
  return { result: out, gained };
}

function moveGrid(grid: Grid, dir: Dir): { next: Grid; moved: boolean; gained: number } {
  let next: Grid = grid.map((r) => [...r]);
  let gained = 0;
  let moved = false;

  const getLine = (idx: number) => {
    if (dir === 'left') return next[idx];
    if (dir === 'right') return [...next[idx]].reverse();
    const col = [next[0][idx], next[1][idx], next[2][idx], next[3][idx]];
    return dir === 'up' ? col : col.reverse();
  };

  const setLine = (idx: number, vals: number[]) => {
    const ordered = dir === 'right' || dir === 'down' ? [...vals].reverse() : vals;
    if (dir === 'left' || dir === 'right') {
      for (let c = 0; c < 4; c++) {
        if (next[idx][c] !== ordered[c]) moved = true;
        next[idx][c] = ordered[c];
      }
    } else {
      for (let r = 0; r < 4; r++) {
        if (next[r][idx] !== ordered[r]) moved = true;
        next[r][idx] = ordered[r];
      }
    }
  };

  for (let i = 0; i < 4; i++) {
    const { result, gained: g } = slideLineLeft(getLine(i));
    gained += g;
    setLine(i, result);
  }

  if (moved) next = spawnTile(next);
  return { next, moved, gained };
}

function hasAnyMove(grid: Grid): boolean {
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      if (grid[r][c] === 0) return true;
      if (r + 1 < 4 && grid[r][c] === grid[r + 1][c]) return true;
      if (c + 1 < 4 && grid[r][c] === grid[r][c + 1]) return true;
    }
  }
  return false;
}

const CandyTile: React.FC<{ value: number }> = ({ value }) => {
  const scale = useSharedValue(1);
  useEffect(() => {
    if (value > 0) {
      scale.value = withSequence(
        withSpring(1.08, { damping: 10, stiffness: 320 }),
        withSpring(1, { damping: 12, stiffness: 260 })
      );
    }
  }, [scale, value]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const st = TILE_STYLE[value] ?? { bg: '#14213D', text: '#FFFFFF' };

  return (
    <Animated.View style={[styles.tile, { backgroundColor: st.bg }, animStyle]}>
      {value > 0 ? (
        <Text
          style={[
            styles.tileText,
            { color: st.text, fontSize: value >= 1024 ? 19 : value >= 128 ? 22 : 26 },
          ]}
        >
          {value}
        </Text>
      ) : null}
    </Animated.View>
  );
};

export const Candy2048Game: React.FC = () => {
  const router = useRouter();
  const { highScores, recordGameResult } = useBlinzo();

  const [grid, setGrid] = useState<Grid>(() => createInitialGrid());
  const [score, setScore] = useState(0);
  const [prevState, setPrevState] = useState<{ grid: Grid; score: number } | null>(null);
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const swipeStartRef = useRef({ x: 0, y: 0 });
  const wonYetRef = useRef(false);

  const performMove = useCallback(
    (dir: Dir) => {
      if (overlay.visible) return;
      setGrid((prev) => {
        const { next, moved, gained } = moveGrid(prev, dir);
        if (!moved) return prev;

        // Save 1-step undo snapshot before applying move
        setPrevState({ grid: prev.map((r) => [...r]), score });
        const nextScore = score + gained;
        setScore(nextScore);
        AudioService.playEffect(gained > 0 ? 'pop' : 'tap');

        if (!wonYetRef.current && next.some((row) => row.some((v) => v >= 2048))) {
          wonYetRef.current = true;
          setShowConfetti(true);
          AudioService.playEffect('victory');
          recordGameResult({
            gameId: 'candy2048',
            score: nextScore,
            coinsEarned: 80,
            won: true,
          });
          setOverlay({ visible: true, mode: 'victory', coinsEarned: 80 });
        } else if (!hasAnyMove(next)) {
          AudioService.playEffect('gameover');
          const coinsEarned = Math.max(5, Math.floor(nextScore / 25));
          recordGameResult({
            gameId: 'candy2048',
            score: nextScore,
            coinsEarned,
            won: nextScore >= 300,
          });
          setOverlay({ visible: true, mode: 'gameover', coinsEarned });
        }
        return next;
      });
    },
    [overlay.visible, recordGameResult, score]
  );

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key.toLowerCase() === 'w') performMove('up');
      if (e.key === 'ArrowDown' || e.key.toLowerCase() === 's') performMove('down');
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') performMove('left');
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') performMove('right');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [performMove]);

  const handleUndo = () => {
    if (!prevState || overlay.visible) return;
    AudioService.playEffect('tap');
    setGrid(prevState.grid);
    setScore(prevState.score);
    setPrevState(null);
  };

  const resetGame = (showIntro = false) => {
    wonYetRef.current = false;
    setGrid(createInitialGrid());
    setScore(0);
    setPrevState(null);
    setShowConfetti(false);
    setOverlay({ visible: showIntro, mode: 'intro' });
  };

  const handleTouchStart = (e: GestureResponderEvent) => {
    swipeStartRef.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
  };

  const handleTouchEnd = (e: GestureResponderEvent) => {
    const dx = e.nativeEvent.pageX - swipeStartRef.current.x;
    const dy = e.nativeEvent.pageY - swipeStartRef.current.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) return;
    if (Math.abs(dx) > Math.abs(dy)) {
      performMove(dx > 0 ? 'right' : 'left');
    } else {
      performMove(dy > 0 ? 'down' : 'up');
    }
  };

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Candy 2048"
          levelLabel={`BEST ${Math.max(highScores.candy2048, score)}`}
          score={score}
          accentColor={Colors.pink}
          onPause={() => setOverlay({ visible: true, mode: 'paused' })}
          onRestart={() => resetGame(false)}
        />

        <Text style={styles.tipText}>Swipe on the board (or tap arrows below) to merge tiles!</Text>

        <View style={styles.center}>
          <ConfettiBurst active={showConfetti} />
          <View
            style={[styles.board, Shadows.floating]}
            onStartShouldSetResponder={() => true}
            onResponderGrant={handleTouchStart}
            onResponderRelease={handleTouchEnd}
          >
            {grid.map((row, r) => (
              <View key={r} style={styles.row}>
                {row.map((val, c) => (
                  <CandyTile key={`${r}-${c}`} value={val} />
                ))}
              </View>
            ))}
          </View>

          {/* Compact Directional Pad + 1-Step Undo */}
          <View style={styles.dpad}>
            <Pressable
              onPress={handleUndo}
              disabled={!prevState}
              style={[styles.dirBtn, Shadows.button, !prevState && { opacity: 0.4 }]}
            >
              <Ionicons name="arrow-undo" size={20} color="#F59E0B" />
            </Pressable>
            <Pressable onPress={() => performMove('left')} style={[styles.dirBtn, Shadows.button]}>
              <Ionicons name="arrow-back" size={20} color={Colors.textPrimary} />
            </Pressable>
            <Pressable onPress={() => performMove('up')} style={[styles.dirBtn, Shadows.button]}>
              <Ionicons name="arrow-up" size={20} color={Colors.textPrimary} />
            </Pressable>
            <Pressable onPress={() => performMove('down')} style={[styles.dirBtn, Shadows.button]}>
              <Ionicons name="arrow-down" size={20} color={Colors.textPrimary} />
            </Pressable>
            <Pressable onPress={() => performMove('right')} style={[styles.dirBtn, Shadows.button]}>
              <Ionicons name="arrow-forward" size={20} color={Colors.textPrimary} />
            </Pressable>
          </View>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={
            overlay.mode === 'intro'
              ? 'Candy 2048'
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : overlay.mode === 'victory'
                  ? '2048 Reached!'
                  : 'No Moves Left!'
          }
          subtitle={
            overlay.mode === 'intro'
              ? 'Swipe or tap the direction arrows to slide tiles. Matching numbers merge and double (2 + 2 = 4, 4 + 4 = 8)!'
              : overlay.mode === 'paused'
                ? 'Take a breather before your next merge.'
                : `Sweet brain work! You scored ${score} points.`
          }
          score={overlay.mode === 'victory' || overlay.mode === 'gameover' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          stars={overlay.mode === 'victory' ? 3 : undefined}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Start Sliding'
              : overlay.mode === 'paused'
                ? 'Resume'
                : 'Play Again'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro' || overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
            } else {
              resetGame(false);
            }
          }}
          secondaryLabel={
            overlay.mode === 'paused'
              ? 'Restart'
              : overlay.mode === 'victory'
                ? 'Keep Playing'
                : undefined
          }
          onSecondary={
            overlay.mode === 'paused'
              ? () => resetGame(false)
              : overlay.mode === 'victory'
                ? () => setOverlay((o) => ({ ...o, visible: false }))
                : undefined
          }
          tertiaryLabel={overlay.mode !== 'intro' ? 'Back to Hub' : undefined}
          onTertiary={overlay.mode !== 'intro' ? () => router.back() : undefined}
        />
      </SafeAreaView>
    </UniverseBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  tipText: {
    ...Typography.caption,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginBottom: Spacing.xs,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.lg,
  },
  board: {
    width: BOARD_W,
    backgroundColor: '#CBD5E1',
    borderRadius: Radii.xl,
    padding: 8,
    gap: 8,
    borderWidth: 2,
    borderColor: '#94A3B8',
  },
  row: {
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
  },
  tile: {
    width: TILE_SIZE,
    height: TILE_SIZE,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 3,
    borderBottomColor: 'rgba(15,23,42,0.14)',
  },
  tileText: {
    fontWeight: '900',
  },
  dpad: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  dirBtn: {
    width: 52,
    height: 46,
    borderRadius: Radii.md,
    backgroundColor: Colors.surface,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
