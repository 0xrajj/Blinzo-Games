import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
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
import { BouncyButton, UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useTimeoutRegistry } from '@/hooks/useTimeoutRegistry';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

interface WordPuzzle {
  word: string;
  emoji: string;
  hint: string;
  category: string;
}

const WORD_PUZZLES: WordPuzzle[] = [
  { word: 'DOG', emoji: '🐶', hint: 'Friendly barking pet', category: 'Animals' },
  { word: 'CAT', emoji: '🐱', hint: 'Purring furry friend', category: 'Animals' },
  { word: 'SUN', emoji: '☀️', hint: 'Bright daytime star', category: 'Space' },
  { word: 'BEE', emoji: '🐝', hint: 'Makes golden honey', category: 'Nature' },
  { word: 'BUS', emoji: '🚌', hint: 'Big city ride', category: 'Travel' },
  { word: 'CUP', emoji: '☕', hint: 'Holds warm drinks', category: 'Home' },
  { word: 'KEY', emoji: '🔑', hint: 'Unlocks a door', category: 'Objects' },
  { word: 'OWL', emoji: '🦉', hint: 'Wise night bird', category: 'Animals' },
  { word: 'ANT', emoji: '🐜', hint: 'Tiny strong builder', category: 'Nature' },
  { word: 'MAP', emoji: '🗺️', hint: 'Guides your trip', category: 'Travel' },
  { word: 'STAR', emoji: '⭐', hint: 'Shines bright at night', category: 'Space' },
  { word: 'FROG', emoji: '🐸', hint: 'Green pond jumper', category: 'Animals' },
  { word: 'CAKE', emoji: '🎂', hint: 'Sweet birthday treat', category: 'Food' },
  { word: 'LION', emoji: '🦁', hint: 'King of the jungle', category: 'Animals' },
  { word: 'MOON', emoji: '🌙', hint: 'Orbits planet Earth', category: 'Space' },
  { word: 'FISH', emoji: '🐟', hint: 'Swims in water', category: 'Animals' },
  { word: 'LEAF', emoji: '🍃', hint: 'Grows on a tree', category: 'Nature' },
  { word: 'FIRE', emoji: '🔥', hint: 'Hot glowing flame', category: 'Nature' },
  { word: 'RAIN', emoji: '🌧️', hint: 'Falls from dark clouds', category: 'Nature' },
  { word: 'SNOW', emoji: '❄️', hint: 'Cold white flakes', category: 'Nature' },
  { word: 'BOAT', emoji: '⛵', hint: 'Sails on the ocean', category: 'Travel' },
  { word: 'BIKE', emoji: '🚲', hint: 'Two-wheeled pedal ride', category: 'Travel' },
  { word: 'BOOK', emoji: '📖', hint: 'Full of stories', category: 'School' },
  { word: 'BELL', emoji: '🔔', hint: 'Rings loud and clear', category: 'Objects' },
  { word: 'GIFT', emoji: '🎁', hint: 'Wrapped surprise box', category: 'Objects' },
  { word: 'CORN', emoji: '🌽', hint: 'Yellow cob veggie', category: 'Food' },
  { word: 'PEAR', emoji: '🍐', hint: 'Sweet green fruit', category: 'Food' },
  { word: 'MILK', emoji: '🥛', hint: 'White calcium drink', category: 'Food' },
  { word: 'RICE', emoji: '🍚', hint: 'Tiny white grain', category: 'Food' },
  { word: 'BIRD', emoji: '🐦', hint: 'Flies with feathers', category: 'Animals' },
  { word: 'BEAR', emoji: '🐻', hint: 'Big fuzzy forest animal', category: 'Animals' },
  { word: 'DUCK', emoji: '🦆', hint: 'Quacks on the lake', category: 'Animals' },
  { word: 'CRAB', emoji: '🦀', hint: 'Walks sideways on sand', category: 'Animals' },
  { word: 'WOLF', emoji: '🐺', hint: 'Howls at the moon', category: 'Animals' },
  { word: 'DRUM', emoji: '🥁', hint: 'Hit it for a beat', category: 'Music' },
  { word: 'WAVE', emoji: '🌊', hint: 'Rolls to the beach', category: 'Nature' },
  { word: 'SEED', emoji: '🌱', hint: 'Grows into a plant', category: 'Nature' },
  { word: 'KITE', emoji: '🪁', hint: 'Flies on windy days', category: 'Play' },
  { word: 'LAMP', emoji: '💡', hint: 'Brightens a dark room', category: 'Home' },
  { word: 'RING', emoji: '💍', hint: 'Sparkles on a finger', category: 'Objects' },
  { word: 'APPLE', emoji: '🍎', hint: 'Crunchy red fruit', category: 'Food' },
  { word: 'ROBOT', emoji: '🤖', hint: 'Beep boop machine helper', category: 'Tech' },
  { word: 'TIGER', emoji: '🐯', hint: 'Striped big cat', category: 'Animals' },
  { word: 'WHALE', emoji: '🐋', hint: 'Giant ocean mammal', category: 'Animals' },
  { word: 'SHARK', emoji: '🦈', hint: 'Finned sea hunter', category: 'Animals' },
  { word: 'HORSE', emoji: '🐴', hint: 'Fast galloping runner', category: 'Animals' },
  { word: 'ZEBRA', emoji: '🦓', hint: 'Black and white stripes', category: 'Animals' },
  { word: 'KOALA', emoji: '🐨', hint: 'Sleepy tree climber', category: 'Animals' },
  { word: 'PANDA', emoji: '🐼', hint: 'Loves eating bamboo', category: 'Animals' },
  { word: 'SNAKE', emoji: '🐍', hint: 'Slithering reptile', category: 'Animals' },
  { word: 'PIZZA', emoji: '🍕', hint: 'Cheesy sliced favorite', category: 'Food' },
  { word: 'MANGO', emoji: '🥭', hint: 'Sweet tropical fruit', category: 'Food' },
  { word: 'LEMON', emoji: '🍋', hint: 'Sour yellow citrus', category: 'Food' },
  { word: 'GRAPE', emoji: '🍇', hint: 'Grows in purple bunches', category: 'Food' },
  { word: 'BREAD', emoji: '🍞', hint: 'Baked warm loaf', category: 'Food' },
  { word: 'CANDY', emoji: '🍬', hint: 'Sweet sugary treat', category: 'Food' },
  { word: 'HONEY', emoji: '🍯', hint: 'Golden bee nectar', category: 'Food' },
  { word: 'CLOCK', emoji: '⏰', hint: 'Shows hours & minutes', category: 'Objects' },
  { word: 'PHONE', emoji: '📱', hint: 'Pocket call device', category: 'Tech' },
  { word: 'TRAIN', emoji: '🚂', hint: 'Rides on steel tracks', category: 'Travel' },
  { word: 'PLANE', emoji: '✈️', hint: 'Flies high above clouds', category: 'Travel' },
  { word: 'EARTH', emoji: '🌍', hint: 'Our blue home planet', category: 'Space' },
  { word: 'COMET', emoji: '☄️', hint: 'Icy flying space rock', category: 'Space' },
  { word: 'CLOUD', emoji: '☁️', hint: 'Fluffy sky puff', category: 'Nature' },
  { word: 'OCEAN', emoji: '🌊', hint: 'Vast salty blue sea', category: 'Nature' },
  { word: 'PLANT', emoji: '🪴', hint: 'Green leafy living thing', category: 'Nature' },
  { word: 'MUSIC', emoji: '🎵', hint: 'Rhythm and melody', category: 'Music' },
  { word: 'PIANO', emoji: '🎹', hint: 'Black and white keys', category: 'Music' },
  { word: 'CHESS', emoji: '♟️', hint: 'Checkmate board game', category: 'Play' },
  { word: 'CROWN', emoji: '👑', hint: 'Worn by royalty', category: 'Objects' },
  { word: 'PLANET', emoji: '🪐', hint: 'Orbits around a star', category: 'Space' },
  { word: 'ROCKET', emoji: '🚀', hint: 'Blasts off to space', category: 'Space' },
  { word: 'GALAXY', emoji: '🌌', hint: 'Billions of stars together', category: 'Space' },
  { word: 'BANANA', emoji: '🍌', hint: 'Curved yellow fruit', category: 'Food' },
  { word: 'ORANGE', emoji: '🍊', hint: 'Juicy citrus sphere', category: 'Food' },
  { word: 'COOKIE', emoji: '🍪', hint: 'Crispy baked snack', category: 'Food' },
  { word: 'DONUT', emoji: '🍩', hint: 'Sweet fried ring', category: 'Food' },
  { word: 'CARROT', emoji: '🥕', hint: 'Crunchy bunny veggie', category: 'Food' },
  { word: 'TOMATO', emoji: '🍅', hint: 'Red juicy salad fruit', category: 'Food' },
  { word: 'MONKEY', emoji: '🐒', hint: 'Swings through trees', category: 'Animals' },
  { word: 'TURTLE', emoji: '🐢', hint: 'Carries its own shell', category: 'Animals' },
  { word: 'RABBIT', emoji: '🐰', hint: 'Long-eared hopper', category: 'Animals' },
  { word: 'SPIDER', emoji: '🕷️', hint: 'Spins silky webs', category: 'Animals' },
  { word: 'GUITAR', emoji: '🎸', hint: 'Six-stringed instrument', category: 'Music' },
  { word: 'CAMERA', emoji: '📷', hint: 'Captures photo memories', category: 'Tech' },
  { word: 'LAPTOP', emoji: '💻', hint: 'Portable computer', category: 'Tech' },
  { word: 'BRIDGE', emoji: '🌉', hint: 'Crosses over water', category: 'Travel' },
  { word: 'CASTLE', emoji: '🏰', hint: 'Stone fortress home', category: 'Objects' },
  { word: 'ISLAND', emoji: '🏝️', hint: 'Land surrounded by sea', category: 'Nature' },
  { word: 'FOREST', emoji: '🌲', hint: 'Dense woodland trees', category: 'Nature' },
  { word: 'DOLPHIN', emoji: '🐬', hint: 'Smart leaping sea friend', category: 'Animals' },
  { word: 'PENGUIN', emoji: '🐧', hint: 'Tuxedo ice swimmer', category: 'Animals' },
  { word: 'GIRAFFE', emoji: '🦒', hint: 'Tallest land animal', category: 'Animals' },
  { word: 'RAINBOW', emoji: '🌈', hint: 'Seven colorful sky arcs', category: 'Nature' },
  { word: 'VOLCANO', emoji: '🌋', hint: 'Erupts hot glowing lava', category: 'Nature' },
  { word: 'DIAMOND', emoji: '💎', hint: 'Hardest sparkling gem', category: 'Objects' },
  { word: 'BALLOON', emoji: '🎈', hint: 'Floats filled with air', category: 'Play' },
  { word: 'TROPHY', emoji: '🏆', hint: 'Award for champions', category: 'Play' },
  { word: 'COMPASS', emoji: '🧭', hint: 'Always points north', category: 'Travel' },
  { word: 'POPCORN', emoji: '🍿', hint: 'Crunchy movie snack', category: 'Food' },
];

function scrambleWord(word: string): Array<{ id: number; char: string; used: boolean }> {
  const chars = word.split('');
  for (let i = chars.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  if (chars.join('') === word && chars.length > 1) {
    [chars[0], chars[1]] = [chars[1], chars[0]];
  }
  return chars.map((char, id) => ({ id, char, used: false }));
}

export const WordScrambleGame: React.FC = () => {
  const router = useRouter();
  const { gameProgress, recordGameResult } = useBlinzo();
  const unlockedWord = Math.min(
    WORD_PUZZLES.length,
    Math.max(1, gameProgress.wordScramble?.unlockedLevel ?? 1)
  );

  const [puzzleIdx, setPuzzleIdx] = useState(() => Math.max(0, unlockedWord - 1));
  const puzzle = WORD_PUZZLES[puzzleIdx] ?? WORD_PUZZLES[0];

  const [pool, setPool] = useState(() => scrambleWord(puzzle.word));
  const [pickedIds, setPickedIds] = useState<number[]>([]);
  const [hintUsed, setHintUsed] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [score, setScore] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const cardShake = useSharedValue(0);
  const cardScale = useSharedValue(1);

  const loadPuzzle = (idx: number, showIntro = false) => {
    const p = WORD_PUZZLES[idx] ?? WORD_PUZZLES[0];
    setPuzzleIdx(idx);
    setPool(scrambleWord(p.word));
    setPickedIds([]);
    setHintUsed(false);
    setShowConfetti(false);
    setOverlay({ visible: showIntro, mode: 'intro' });
  };

  const handleUseHint = () => {
    if (hintUsed || overlay.visible || pickedIds.length >= puzzle.word.length) return;
    const neededChar = puzzle.word[pickedIds.length];
    const matchTile = pool.find((t) => !t.used && t.char === neededChar);
    if (!matchTile) return;
    setHintUsed(true);
    handlePickLetter(matchTile.id);
  };

  const handlePickLetter = (id: number) => {
    if (overlay.visible) return;
    const tile = pool.find((t) => t.id === id);
    if (!tile || tile.used) return;

    AudioService.playEffect('tap');
    const nextPool = pool.map((t) => (t.id === id ? { ...t, used: true } : t));
    const nextPicked = [...pickedIds, id];
    setPool(nextPool);
    setPickedIds(nextPicked);

    if (nextPicked.length === puzzle.word.length) {
      const spelled = nextPicked
        .map((pid) => nextPool.find((t) => t.id === pid)?.char ?? '')
        .join('');

      if (spelled === puzzle.word) {
        const nextScore = score + puzzle.word.length * 20;
        setScore(nextScore);
        setShowConfetti(true);
        AudioService.playEffect('victory');
        cardScale.value = withSequence(
          withSpring(1.08, { damping: 10, stiffness: 300 }),
          withSpring(1, { damping: 12, stiffness: 250 })
        );

        const isLast = puzzleIdx >= WORD_PUZZLES.length - 1;
        recordGameResult({
          gameId: 'wordScramble',
          score: nextScore,
          coinsEarned: 15 + Math.floor(puzzleIdx / 10) * 3,
          levelCompleted: puzzleIdx + 1,
          won: true,
        });

        scheduleTimeout(() => {
          setOverlay({
            visible: true,
            mode: 'victory',
            coinsEarned: 20,
          });
        }, 420);
      } else {
        AudioService.playEffect('gameover');
        cardShake.value = withSequence(
          withTiming(-10, { duration: 50 }),
          withTiming(10, { duration: 50 }),
          withSpring(0, { damping: 14, stiffness: 300 })
        );
        scheduleTimeout(() => {
          setPool((curr) => curr.map((t) => ({ ...t, used: false })));
          setPickedIds([]);
        }, 350);
      }
    }
  };

  const { scheduleTimeout } = useTimeoutRegistry();
  const handleClear = () => {
    AudioService.playEffect('tap');
    setPool((curr) => curr.map((t) => ({ ...t, used: false })));
    setPickedIds([]);
  };

  const cardAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: cardScale.value }, { translateX: cardShake.value }],
  }));

  const hasNext = puzzleIdx < WORD_PUZZLES.length - 1;

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Word Scramble"
          levelLabel={`WORD ${puzzleIdx + 1} / ${WORD_PUZZLES.length}`}
          score={score}
          accentColor={Colors.mintDark}
          onPause={() => setOverlay({ visible: true, mode: 'paused' })}
          onRestart={() => loadPuzzle(puzzleIdx, false)}
        />

        <View style={styles.center}>
          <ConfettiBurst active={showConfetti} />

          <Animated.View style={[styles.clueCard, Shadows.floating, cardAnimStyle]}>
            <View style={styles.catBadge}>
              <Text style={styles.catText}>{puzzle.category.toUpperCase()}</Text>
            </View>
            <Text style={styles.clueEmoji}>{puzzle.emoji}</Text>
            <Text style={styles.clueHint}>{puzzle.hint}</Text>

            {/* Answer Slots */}
            <View style={styles.slotsRow}>
              {puzzle.word.split('').map((_, idx) => {
                const pid = pickedIds[idx];
                const char =
                  pid !== undefined ? pool.find((t) => t.id === pid)?.char ?? '' : '';
                return (
                  <View key={idx} style={[styles.slot, char ? styles.slotFilled : null]}>
                    <Text style={styles.slotText}>{char}</Text>
                  </View>
                );
              })}
            </View>
          </Animated.View>

          {/* Letter Pool */}
          <View style={styles.poolRow}>
            {pool.map((tile) => (
              <Pressable
                key={tile.id}
                disabled={tile.used}
                onPress={() => handlePickLetter(tile.id)}
                style={[
                  styles.letterBtn,
                  Shadows.button,
                  tile.used ? styles.letterBtnUsed : null,
                ]}
              >
                <Text style={styles.letterText}>{tile.char}</Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.actionRow}>
            <BouncyButton
              label={hintUsed ? 'Hint Used' : 'Hint Letter'}
              size="sm"
              colors={hintUsed ? ['#E2E8F0', '#CBD5E1'] : ['#FACC15', '#F59E0B']}
              lipColor={hintUsed ? '#94A3B8' : '#D97706'}
              textColor={hintUsed ? '#64748B' : '#0F172A'}
              onPress={handleUseHint}
            />
            <BouncyButton
              label="Clear"
              size="sm"
              colors={['#FFFFFF', '#F1F5F9']}
              lipColor="#CBD5E1"
              textColor={Colors.textPrimary}
              onPress={handleClear}
            />
            <BouncyButton
              label="Words"
              size="sm"
              colors={['#38BDF8', '#0EA5E9']}
              lipColor="#0284C7"
              textColor="#FFFFFF"
              onPress={() => setShowPicker(true)}
            />
          </View>
        </View>

        <Modal visible={showPicker} transparent animationType="fade" onRequestClose={() => setShowPicker(false)}>
          <Pressable style={styles.modalBackdrop} onPress={() => setShowPicker(false)}>
            <Pressable style={[styles.pickerCard, Shadows.floating]} onPress={(e) => e.stopPropagation()}>
              <View style={styles.pickerHeader}>
                <Text style={styles.pickerTitle}>Select Word (1–100)</Text>
                <Pressable onPress={() => setShowPicker(false)} hitSlop={8}>
                  <Ionicons name="close" size={22} color="#334155" />
                </Pressable>
              </View>
              <ScrollView contentContainerStyle={styles.pickerGrid}>
                {WORD_PUZZLES.map((w, idx) => {
                  const locked = idx + 1 > unlockedWord;
                  return (
                    <Pressable
                      key={idx}
                      disabled={locked}
                      onPress={() => {
                        setShowPicker(false);
                        loadPuzzle(idx, false);
                      }}
                      style={[
                        styles.levelTile,
                        idx === puzzleIdx && styles.levelTileActive,
                        locked && { opacity: 0.45 },
                      ]}
                    >
                      {locked ? (
                        <Ionicons name="lock-closed" size={13} color="#94A3B8" />
                      ) : (
                        <>
                          <Text style={[styles.levelTileNum, idx === puzzleIdx && { color: '#FFFFFF' }]}>{idx + 1}</Text>
                          <Text style={[styles.levelTileSub, idx === puzzleIdx && { color: '#DCFCE7' }]}>{w.word.length}L</Text>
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
          title={
            overlay.mode === 'intro'
              ? 'Word Scramble'
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : 'Word Spelled!'
          }
          subtitle={
            overlay.mode === 'intro'
              ? 'Look at the emoji picture clue and tap the scrambled letter tiles in order to spell the word!'
              : overlay.mode === 'paused'
                ? 'Take a quick break!'
                : `Awesome spelling! "${puzzle.word}" is right!`
          }
          score={overlay.mode === 'victory' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          stars={overlay.mode === 'victory' ? 3 : undefined}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Start Spelling'
              : overlay.mode === 'paused'
                ? 'Resume'
                : hasNext
                  ? 'Next Word'
                  : 'Play Again'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro' || overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
            } else {
              loadPuzzle(hasNext ? puzzleIdx + 1 : 0, false);
            }
          }}
          secondaryLabel={overlay.mode === 'paused' ? 'Restart' : undefined}
          onSecondary={overlay.mode === 'paused' ? () => loadPuzzle(puzzleIdx, false) : undefined}
          tertiaryLabel={overlay.mode !== 'intro' ? 'Back to Hub' : undefined}
          onTertiary={overlay.mode !== 'intro' ? () => router.back() : undefined}
        />
      </SafeAreaView>
    </UniverseBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
  },
  clueCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: Radii.xl,
    padding: Spacing.xl,
    alignItems: 'center',
    borderWidth: 2.5,
    borderColor: Colors.borderSubtle,
    marginBottom: Spacing.xxl,
  },
  clueEmoji: {
    fontSize: 64,
  },
  clueHint: {
    ...Typography.body,
    color: Colors.textSecondary,
    marginTop: Spacing.xs,
    marginBottom: Spacing.lg,
  },
  slotsRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  slot: {
    width: 44,
    height: 50,
    borderRadius: Radii.md,
    backgroundColor: '#F1F5F9',
    borderWidth: 2,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotFilled: {
    backgroundColor: '#FEF3C7',
    borderColor: Colors.yellow,
  },
  slotText: {
    fontSize: 22,
    fontWeight: '900',
    color: Colors.textPrimary,
  },
  poolRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 10,
    marginBottom: Spacing.xl,
  },
  letterBtn: {
    width: 52,
    height: 56,
    borderRadius: Radii.md,
    backgroundColor: Colors.mint,
    borderBottomWidth: 4,
    borderBottomColor: Colors.mintDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  letterBtnUsed: {
    opacity: 0.28,
  },
  letterText: {
    fontSize: 24,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  catBadge: {
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: Radii.pill,
    marginBottom: 4,
  },
  catText: {
    fontSize: 10,
    fontWeight: '900',
    color: '#0284C7',
    letterSpacing: 0.6,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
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
  pickerGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  levelTile: {
    width: 52,
    height: 46,
    borderRadius: Radii.md,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelTileActive: { backgroundColor: Colors.mintDark },
  levelTileNum: { ...Typography.badge, color: '#1E293B', fontSize: 13 },
  levelTileSub: { fontSize: 8.5, fontWeight: '700', color: '#64748B', marginTop: -2 },
});
