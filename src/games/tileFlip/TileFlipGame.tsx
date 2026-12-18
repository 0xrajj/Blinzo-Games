import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dimensions, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
} from 'react-native-reanimated';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

const GRID_SIZE = 4;
const TOTAL_TILES = GRID_SIZE * GRID_SIZE;
const BOARD_W = Math.min(Dimensions.get('window').width - 44, 340);
const TILE_SIZE = Math.floor((BOARD_W - 32) / GRID_SIZE);

interface AnimatedBlitzTileProps {
  isLit: boolean;
  isWrong: boolean;
  onPress: () => void;
}

const AnimatedBlitzTile: React.FC<AnimatedBlitzTileProps> = ({ isLit, isWrong, onPress }) => {
  const scale = useSharedValue(1);

  useEffect(() => {
    if (isLit || isWrong) {
      scale.value = withSequence(
        withSpring(1.1, { damping: 10, stiffness: 320 }),
        withSpring(1, { damping: 12, stiffness: 260 })
      );
    }
  }, [isLit, isWrong, scale]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View style={animStyle}>
      <Pressable
        onPress={onPress}
        style={[
          styles.tile,
          { width: TILE_SIZE, height: TILE_SIZE },
          isLit ? styles.tileLit : null,
          isWrong ? styles.tileWrong : null,
        ]}
      >
        {isLit ? <Ionicons name="star" size={24} color={Colors.textDark} /> : null}
      </Pressable>
    </Animated.View>
  );
};

export const TileFlipBlitzGame: React.FC = () => {
  const router = useRouter();
  const { highScores, recordGameResult } = useBlinzo();

  const [round, setRound] = useState(1);
  const [phase, setPhase] = useState<'memorize' | 'recall'>('memorize');
  const [targets, setTargets] = useState<number[]>([]);
  const [found, setFound] = useState<number[]>([]);
  const [wrongTile, setWrongTile] = useState<number | null>(null);
  const [lives, setLives] = useState(3);
  const [score, setScore] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearTimer(), [clearTimer]);

  const startRound = useCallback(
    (nextRound: number) => {
      clearTimer();
      const count = Math.min(9, 2 + nextRound);
      const pool = Array.from({ length: TOTAL_TILES }, (_, i) => i);
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      const picked = pool.slice(0, count);

      setRound(nextRound);
      setTargets(picked);
      setFound([]);
      setWrongTile(null);
      setPhase('memorize');
      setShowConfetti(false);

      const revealMs = Math.max(1050, 2000 - nextRound * 90);
      timerRef.current = setTimeout(() => {
        setPhase('recall');
      }, revealMs);
    },
    [clearTimer]
  );

  const resetGame = useCallback(
    (showIntro = false) => {
      clearTimer();
      setLives(3);
      setScore(0);
      setOverlay({ visible: showIntro, mode: 'intro' });
      if (!showIntro) startRound(1);
    },
    [clearTimer, startRound]
  );

  const handleTilePress = (idx: number) => {
    if (overlay.visible || phase !== 'recall' || found.includes(idx)) return;

    if (targets.includes(idx)) {
      AudioService.playEffect('success');
      const nextFound = [...found, idx];
      setFound(nextFound);

      if (nextFound.length === targets.length) {
        const nextScore = score + round * 25 + 15;
        setScore(nextScore);
        setShowConfetti(true);
        AudioService.playEffect('victory');
        timerRef.current = setTimeout(() => {
          startRound(round + 1);
        }, 650);
      }
    } else {
      AudioService.playEffect('gameover');
      setWrongTile(idx);
      const nextLives = lives - 1;
      setLives(nextLives);
      if (nextLives <= 0) {
        const coinsEarned = Math.max(5, Math.floor(score / 15));
        recordGameResult({
          gameId: 'tileFlip',
          score,
          coinsEarned,
          won: round >= 4,
        });
        setOverlay({ visible: true, mode: 'gameover', coinsEarned });
      } else {
        timerRef.current = setTimeout(() => setWrongTile(null), 350);
      }
    }
  };

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Tile Flip Blitz"
          levelLabel={`ROUND ${round} • BEST ${Math.max(highScores.tileFlip, score)}`}
          score={score}
          accentColor={Colors.pink}
          onPause={() => {
            clearTimer();
            setOverlay({ visible: true, mode: 'paused' });
          }}
          onRestart={() => resetGame(false)}
        />

        <View style={styles.statusRow}>
          <View style={styles.heartsRow}>
            {[0, 1, 2].map((i) => (
              <Ionicons
                key={i}
                name={i < lives ? 'heart' : 'heart-outline'}
                size={22}
                color={i < lives ? Colors.coral : Colors.textMuted}
              />
            ))}
          </View>
          <View
            style={[
              styles.phasePill,
              { backgroundColor: phase === 'memorize' ? '#FEF3C7' : '#D1FAE5' },
            ]}
          >
            <Text
              style={[
                styles.phaseText,
                { color: phase === 'memorize' ? '#B45309' : Colors.mintDark },
              ]}
            >
              {phase === 'memorize'
                ? 'MEMORIZE STARS!'
                : `TAP ${found.length} / ${targets.length}`}
            </Text>
          </View>
        </View>

        <View style={styles.boardCenter}>
          <ConfettiBurst active={showConfetti} />
          <View style={[styles.board, Shadows.floating]}>
            {Array.from({ length: TOTAL_TILES }).map((_, idx) => {
              const isLit =
                (phase === 'memorize' && targets.includes(idx)) || found.includes(idx);
              const isWrong = wrongTile === idx;
              return (
                <AnimatedBlitzTile
                  key={idx}
                  isLit={isLit}
                  isWrong={isWrong}
                  onPress={() => handleTilePress(idx)}
                />
              );
            })}
          </View>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={
            overlay.mode === 'intro'
              ? 'Tile Flip Blitz'
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : 'Blitz Over!'
          }
          subtitle={
            overlay.mode === 'intro'
              ? 'Watch the glowing yellow tiles flash, memorize their spots, and tap them back as fast as you can!'
              : overlay.mode === 'paused'
                ? 'Ready for the next memory flash?'
                : `You reached Round ${round} with ${score} points!`
          }
          score={overlay.mode === 'gameover' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Start Blitz'
              : overlay.mode === 'paused'
                ? 'Resume'
                : 'Play Again'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro') {
              setOverlay((o) => ({ ...o, visible: false }));
              startRound(1);
            } else if (overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
              startRound(round);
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
  statusRow: {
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
  phasePill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  phaseText: {
    ...Typography.badge,
  },
  boardCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  board: {
    width: BOARD_W,
    backgroundColor: '#FFFFFF',
    borderRadius: Radii.xl,
    padding: 10,
    borderWidth: 2.5,
    borderColor: Colors.borderSubtle,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    justifyContent: 'center',
  },
  tile: {
    borderRadius: Radii.md,
    backgroundColor: '#E2E8F0',
    borderBottomWidth: 4,
    borderBottomColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileLit: {
    backgroundColor: Colors.yellow,
    borderBottomColor: Colors.orangeDark,
  },
  tileWrong: {
    backgroundColor: Colors.coral,
    borderBottomColor: '#B91C1C',
  },
});
