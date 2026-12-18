import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Dimensions,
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
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { BouncyButton, UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';
import {
  calculateLevelScore,
  checkArrowPath,
  findHintArrowId,
} from './engine';
import { ARROW_ESCAPE_LEVELS } from './levels';
import { ArrowDirection, ArrowTile } from './types';

const DIRECTION_ROTATION: Record<ArrowDirection, string> = {
  up: '0deg',
  right: '90deg',
  down: '180deg',
  left: '270deg',
};

const DIRECTION_VECTOR: Record<ArrowDirection, { x: number; y: number }> = {
  up: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};

interface AnimatedArrowCellProps {
  tile: ArrowTile;
  cellSize: number;
  isHinted: boolean;
  isExiting: boolean;
  blockedTick: number;
  onPress: () => void;
}

const AnimatedArrowCell: React.FC<AnimatedArrowCellProps> = ({
  tile,
  cellSize,
  isHinted,
  isExiting,
  blockedTick,
  onPress,
}) => {
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const opacity = useSharedValue(1);
  const scale = useSharedValue(1);
  const hintPulse = useSharedValue(1);

  useEffect(() => {
    if (isExiting) {
      const vec = DIRECTION_VECTOR[tile.direction];
      tx.value = withTiming(vec.x * 260, { duration: 280, easing: Easing.in(Easing.cubic) });
      ty.value = withTiming(vec.y * 260, { duration: 280, easing: Easing.in(Easing.cubic) });
      opacity.value = withTiming(0, { duration: 260 });
      scale.value = withTiming(0.85, { duration: 260 });
    }
  }, [isExiting, opacity, scale, tile.direction, tx, ty]);

  useEffect(() => {
    if (blockedTick > 0) {
      const vec = DIRECTION_VECTOR[tile.direction];
      tx.value = withSequence(
        withTiming(vec.x * 8, { duration: 60 }),
        withTiming(-vec.x * 6, { duration: 60 }),
        withTiming(vec.x * 4, { duration: 50 }),
        withSpring(0, { damping: 14, stiffness: 300 })
      );
      ty.value = withSequence(
        withTiming(vec.y * 8, { duration: 60 }),
        withTiming(-vec.y * 6, { duration: 60 }),
        withTiming(vec.y * 4, { duration: 50 }),
        withSpring(0, { damping: 14, stiffness: 300 })
      );
    }
  }, [blockedTick, tile.direction, tx, ty]);

  useEffect(() => {
    if (isHinted) {
      hintPulse.value = withRepeat(
        withSequence(
          withTiming(1.08, { duration: 450 }),
          withTiming(0.96, { duration: 450 })
        ),
        -1,
        true
      );
    } else {
      hintPulse.value = 1;
    }
  }, [hintPulse, isHinted]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [
      { translateX: tx.value },
      { translateY: ty.value },
      { scale: scale.value * hintPulse.value },
    ],
  }));

  return (
    <Animated.View
      style={[
        styles.arrowTileWrap,
        {
          width: cellSize - 6,
          height: cellSize - 6,
        },
        animStyle,
      ]}
    >
      <Pressable
        onPress={onPress}
        style={[
          styles.arrowTile,
          { backgroundColor: tile.color },
          isHinted ? styles.hintedTile : null,
        ]}
      >
        <View style={styles.tileGloss} />
        <View style={{ transform: [{ rotate: DIRECTION_ROTATION[tile.direction] }] }}>
          <Ionicons
            name="arrow-up"
            size={Math.max(22, Math.floor(cellSize * 0.52))}
            color={Colors.textDark}
          />
        </View>
      </Pressable>
    </Animated.View>
  );
};

export const ArrowEscapeGame: React.FC = () => {
  const router = useRouter();
  const { gameProgress, recordGameResult } = useBlinzo();
  const unlockedLevel = Math.min(
    ARROW_ESCAPE_LEVELS.length,
    gameProgress.arrowEscape.unlockedLevel
  );

  const [levelIndex, setLevelIndex] = useState(() => Math.max(0, unlockedLevel - 1));
  const currentLevel = ARROW_ESCAPE_LEVELS[levelIndex] ?? ARROW_ESCAPE_LEVELS[0];

  const [activeArrows, setActiveArrows] = useState<ArrowTile[]>(currentLevel.arrows);
  const [exitingIds, setExitingIds] = useState<Record<string, boolean>>({});
  const [blockedTicks, setBlockedTicks] = useState<Record<string, number>>({});
  const [mistakes, setMistakes] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [score, setScore] = useState(0);
  const [hintsLeft, setHintsLeft] = useState(2);
  const [hintedId, setHintedId] = useState<string | null>(null);
  const [showConfetti, setShowConfetti] = useState(false);

  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
    stars?: number;
  }>({ visible: true, mode: 'intro' });

  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
  }, []);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  const loadLevel = useCallback(
    (idx: number, showIntro = false) => {
      clearTimers();
      const lvl = ARROW_ESCAPE_LEVELS[idx] ?? ARROW_ESCAPE_LEVELS[0];
      setLevelIndex(idx);
      setActiveArrows(lvl.arrows);
      setExitingIds({});
      setBlockedTicks({});
      setMistakes(0);
      setCombo(0);
      setMaxCombo(0);
      setScore(0);
      setHintsLeft(2);
      setHintedId(null);
      setShowConfetti(false);
      setOverlay({ visible: showIntro, mode: 'intro' });
    },
    [clearTimers]
  );

  const handleTilePress = (tile: ArrowTile) => {
    if (overlay.visible || exitingIds[tile.id]) return;

    const result = checkArrowPath(
      tile,
      activeArrows,
      currentLevel.obstacles,
      currentLevel.gridSize
    );

    if (result.clear) {
      AudioService.playEffect('whoosh');
      const nextCombo = combo + 1;
      const nextMaxCombo = Math.max(maxCombo, nextCombo);
      const earnedPts = 25 + nextCombo * 10;
      const nextScore = score + earnedPts;

      setCombo(nextCombo);
      setMaxCombo(nextMaxCombo);
      setScore(nextScore);
      setHintedId(null);
      setExitingIds((prev) => ({ ...prev, [tile.id]: true }));

      const remainingAfter = activeArrows.filter((a) => a.id !== tile.id);
      const t = setTimeout(() => {
        setActiveArrows((prev) => prev.filter((a) => a.id !== tile.id));

        if (remainingAfter.length === 0) {
          const finalScore = calculateLevelScore(
            currentLevel,
            mistakes,
            2 - hintsLeft,
            nextMaxCombo
          );
          const stars = mistakes === 0 ? 3 : mistakes === 1 ? 2 : 1;
          const coinsEarned = currentLevel.baseCoins + stars * 5;
          setScore(finalScore);
          setShowConfetti(true);
          AudioService.playEffect('victory');
          recordGameResult({
            gameId: 'arrowEscape',
            score: finalScore,
            coinsEarned,
            levelCompleted: currentLevel.id,
            won: true,
          });
          setOverlay({
            visible: true,
            mode: 'victory',
            coinsEarned,
            stars,
          });
        }
      }, 270);
      timersRef.current.push(t);
    } else {
      AudioService.playEffect('gameover');
      const nextMistakes = mistakes + 1;
      setMistakes(nextMistakes);
      setCombo(0);
      setBlockedTicks((prev) => ({ ...prev, [tile.id]: (prev[tile.id] ?? 0) + 1 }));

      if (nextMistakes >= currentLevel.maxMistakes) {
        recordGameResult({
          gameId: 'arrowEscape',
          score,
          coinsEarned: 0,
          won: false,
        });
        const t = setTimeout(() => {
          setOverlay({ visible: true, mode: 'gameover' });
        }, 280);
        timersRef.current.push(t);
      }
    }
  };

  const handleUseHint = () => {
    if (hintsLeft <= 0 || overlay.visible) return;
    const hintId = findHintArrowId(
      activeArrows.filter((a) => !exitingIds[a.id]),
      currentLevel.obstacles,
      currentLevel.gridSize
    );
    if (hintId) {
      AudioService.playEffect('select');
      setHintsLeft((h) => h - 1);
      setHintedId(hintId);
    }
  };

  const boardSize = Math.min(Dimensions.get('window').width - 44, 348);
  const cellSize = Math.floor((boardSize - 16) / currentLevel.gridSize);

  const obstacleSet = useMemo(() => {
    const set = new Set<string>();
    currentLevel.obstacles.forEach((o) => set.add(`${o.row},${o.col}`));
    return set;
  }, [currentLevel.obstacles]);

  const arrowByCoord = useMemo(() => {
    const map = new Map<string, ArrowTile>();
    activeArrows.forEach((a) => map.set(`${a.row},${a.col}`, a));
    return map;
  }, [activeArrows]);

  const hasNextLevel = levelIndex < ARROW_ESCAPE_LEVELS.length - 1;

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Arrow Escape"
          levelLabel={`LVL ${currentLevel.id} • ${currentLevel.name}`}
          score={score}
          accentColor={Colors.electricBlue}
          onPause={() => setOverlay({ visible: true, mode: 'paused' })}
          onRestart={() => loadLevel(levelIndex, false)}
        />

        {/* Status Bar: Hearts, Combo, Hint */}
        <View style={styles.statusBar}>
          <View style={styles.heartsRow}>
            {Array.from({ length: currentLevel.maxMistakes }).map((_, idx) => {
              const alive = idx < currentLevel.maxMistakes - mistakes;
              return (
                <Ionicons
                  key={idx}
                  name={alive ? 'heart' : 'heart-outline'}
                  size={22}
                  color={alive ? Colors.coral : Colors.textMuted}
                />
              );
            })}
          </View>

          <View style={styles.comboPill}>
            <Ionicons name="flash" size={14} color={Colors.yellow} />
            <Text style={styles.comboText}>
              x{combo} • {activeArrows.length} left
            </Text>
          </View>

          <BouncyButton
            label={`Hint (${hintsLeft})`}
            size="sm"
            disabled={hintsLeft <= 0}
            colors={[Colors.yellow, Colors.orange]}
            lipColor={Colors.orangeDark}
            textColor={Colors.textDark}
            onPress={handleUseHint}
          />
        </View>

        {/* Puzzle Board */}
        <View style={styles.boardCenter}>
          <ConfettiBurst active={showConfetti} />
          <View
            style={[
              styles.board,
              Shadows.floating,
              { width: cellSize * currentLevel.gridSize + 16, height: cellSize * currentLevel.gridSize + 16 },
            ]}
          >
            {Array.from({ length: currentLevel.gridSize }).map((_, row) => (
              <View key={row} style={styles.boardRow}>
                {Array.from({ length: currentLevel.gridSize }).map((__, col) => {
                  const key = `${row},${col}`;
                  const isObstacle = obstacleSet.has(key);
                  const arrow = arrowByCoord.get(key);

                  return (
                    <View
                      key={col}
                      style={[styles.cellSlot, { width: cellSize, height: cellSize }]}
                    >
                      {isObstacle ? (
                        <View
                          style={[
                            styles.obstacle,
                            { width: cellSize - 8, height: cellSize - 8 },
                          ]}
                        >
                          <Ionicons name="cube" size={Math.floor(cellSize * 0.45)} color="#94A3B8" />
                        </View>
                      ) : arrow ? (
                        <AnimatedArrowCell
                          tile={arrow}
                          cellSize={cellSize}
                          isHinted={hintedId === arrow.id}
                          isExiting={!!exitingIds[arrow.id]}
                          blockedTick={blockedTicks[arrow.id] ?? 0}
                          onPress={() => handleTilePress(arrow)}
                        />
                      ) : null}
                    </View>
                  );
                })}
              </View>
            ))}
          </View>
        </View>

        {/* Level Selector Strip */}
        <View style={styles.levelStripWrap}>
          <Text style={styles.levelStripLabel}>LEVELS</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.levelScroll}
          >
            {ARROW_ESCAPE_LEVELS.map((lvl, idx) => {
              const isUnlocked = lvl.id <= unlockedLevel;
              const isCurrent = idx === levelIndex;
              return (
                <Pressable
                  key={lvl.id}
                  disabled={!isUnlocked}
                  onPress={() => {
                    AudioService.playEffect('tap');
                    loadLevel(idx, false);
                  }}
                  style={[
                    styles.lvlChip,
                    isCurrent ? styles.lvlChipActive : null,
                    !isUnlocked ? styles.lvlChipLocked : null,
                  ]}
                >
                  {isUnlocked ? (
                    <Text
                      style={[
                        styles.lvlChipText,
                        isCurrent ? styles.lvlChipTextActive : null,
                      ]}
                    >
                      {lvl.id}
                    </Text>
                  ) : (
                    <Ionicons name="lock-closed" size={14} color={Colors.textMuted} />
                  )}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* Overlays: Intro, Paused, Victory, Game Over */}
        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={
            overlay.mode === 'intro'
              ? 'Arrow Escape'
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : overlay.mode === 'victory'
                  ? 'Board Cleared!'
                  : 'Path Blocked!'
          }
          subtitle={
            overlay.mode === 'intro'
              ? 'Tap arrows whose path to the edge is completely clear. Avoid crashing into other arrows or crystal blocks!'
              : overlay.mode === 'paused'
                ? 'Take a breather or jump right back into the puzzle.'
                : overlay.mode === 'victory'
                  ? `Awesome logic! You solved "${currentLevel.name}".`
                  : 'Too many collisions! Watch the direction of each arrow and try again.'
          }
          score={overlay.mode === 'victory' || overlay.mode === 'gameover' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          stars={overlay.stars}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Start Puzzle'
              : overlay.mode === 'paused'
                ? 'Resume'
                : overlay.mode === 'victory'
                  ? hasNextLevel
                    ? 'Next Level'
                    : 'Play Again'
                  : 'Try Again'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro' || overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
            } else if (overlay.mode === 'victory') {
              loadLevel(hasNextLevel ? levelIndex + 1 : 0, false);
            } else {
              loadLevel(levelIndex, false);
            }
          }}
          secondaryLabel={
            overlay.mode === 'paused'
              ? 'Restart Level'
              : overlay.mode === 'victory'
                ? 'Replay Level'
                : undefined
          }
          onSecondary={
            overlay.mode === 'paused' || overlay.mode === 'victory'
              ? () => loadLevel(levelIndex, false)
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
  safeArea: {
    flex: 1,
  },
  statusBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    marginTop: Spacing.xs,
  },
  heartsRow: {
    flexDirection: 'row',
    gap: 4,
  },
  comboPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.surface,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
  },
  comboText: {
    ...Typography.caption,
    color: Colors.textPrimary,
  },
  boardCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  board: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radii.xl,
    padding: 8,
    borderWidth: 2.5,
    borderColor: '#CBD5E1',
  },
  boardRow: {
    flexDirection: 'row',
  },
  cellSlot: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: Radii.sm,
  },
  arrowTileWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowTile: {
    width: '100%',
    height: '100%',
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 4,
    borderBottomColor: 'rgba(0,0,0,0.28)',
    overflow: 'hidden',
  },
  hintedTile: {
    borderWidth: 3,
    borderColor: Colors.cardLight,
  },
  tileGloss: {
    position: 'absolute',
    top: 3,
    left: 6,
    right: 6,
    height: 5,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.35)',
  },
  obstacle: {
    borderRadius: Radii.md,
    backgroundColor: '#334155',
    borderWidth: 1.5,
    borderColor: '#64748B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelStripWrap: {
    paddingBottom: Spacing.lg,
  },
  levelStripLabel: {
    ...Typography.badge,
    color: Colors.textSecondary,
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.xs,
  },
  levelScroll: {
    paddingHorizontal: Spacing.lg,
    gap: Spacing.sm,
  },
  lvlChip: {
    width: 40,
    height: 40,
    borderRadius: Radii.md,
    backgroundColor: Colors.surface,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lvlChipActive: {
    backgroundColor: Colors.electricBlue,
    borderColor: Colors.electricBlue,
  },
  lvlChipLocked: {
    opacity: 0.45,
  },
  lvlChipText: {
    ...Typography.cardTitle,
    color: Colors.textPrimary,
    fontSize: 15,
  },
  lvlChipTextActive: {
    color: Colors.cardLight,
  },
});
