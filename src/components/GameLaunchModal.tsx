import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { GAMES_BY_ID } from '@/games/registry';
import { DifficultyLevel, useBlinzo } from '@/context/BlinzoContext';
import { AudioService } from '@/services/audio/audioService';
import { Colors, DarkColors, Radii, Shadows, Spacing, Typography } from '@/theme';
import { GameArtwork } from './GameArtwork';

export const GameLaunchModal: React.FC = () => {
  const router = useRouter();
  const {
    isDark,
    pendingLaunchGameId,
    cancelLaunchGame,
    setSelectedPlayMode,
    selectedDifficulty,
    setSelectedDifficulty,
    markGameOpened,
  } = useBlinzo();

  if (!pendingLaunchGameId) return null;
  const game = GAMES_BY_ID[pendingLaunchGameId];
  if (!game) return null;
  const palette = isDark ? DarkColors : Colors;

  const launch = (mode: 'bot' | 'friend') => {
    AudioService.playEffect('select');
    setSelectedPlayMode(mode);
    const id = pendingLaunchGameId;
    cancelLaunchGame();
    markGameOpened(id);
    router.push(`/game/${id}`);
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={cancelLaunchGame}>
      <Pressable style={styles.backdrop} onPress={cancelLaunchGame}>
        <Pressable
          style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.borderSubtle, borderWidth: isDark ? 1.5 : 0 }, Shadows.floating]}
          onPress={(e) => e.stopPropagation()}
        >
          <LinearGradient colors={game.gradientColors} style={styles.headerBanner}>
            <GameArtwork gameId={game.id} size={64} />
            <View style={styles.titleBlock}>
              <Text style={styles.gameTitle}>{game.title}</Text>
              <Text style={styles.gameTagline}>{game.tagline}</Text>
            </View>
          </LinearGradient>

          <Text style={[styles.choosePrompt, { color: palette.textSecondary }]}>
            Difficulty & Play Mode
          </Text>

          <View style={styles.diffRow}>
            {(['easy', 'medium', 'hard'] as DifficultyLevel[]).map((lvl) => {
              const active = selectedDifficulty === lvl;
              return (
                <Pressable
                  key={lvl}
                  onPress={() => {
                    AudioService.playEffect('tap');
                    setSelectedDifficulty(lvl);
                  }}
                  style={[
                    styles.diffChip,
                    active &&
                      (lvl === 'easy'
                        ? styles.diffEasy
                        : lvl === 'medium'
                          ? styles.diffMed
                          : styles.diffHard),
                  ]}
                >
                  <Text style={[styles.diffText, active && styles.diffTextActive]}>
                    {lvl.toUpperCase()}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.btnStack}>
            <Pressable
              onPress={() => launch('bot')}
              style={({ pressed }) => [
                styles.modeBtn,
                styles.botBtn,
                pressed && styles.pressed,
                Shadows.button,
              ]}
            >
              <Ionicons name="hardware-chip" size={22} color="#FFFFFF" />
              <View style={styles.btnTextWrap}>
                <Text style={styles.btnTitle}>Play vs Bot</Text>
                <Text style={styles.btnSub}>Solo challenge against Blinzo AI</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#FFFFFF" />
            </Pressable>

            <Pressable
              onPress={() => launch('friend')}
              style={({ pressed }) => [
                styles.modeBtn,
                styles.friendBtn,
                pressed && styles.pressed,
                Shadows.button,
              ]}
            >
              <Ionicons name="people" size={22} color="#FFFFFF" />
              <View style={styles.btnTextWrap}>
                <Text style={styles.btnTitle}>Play vs Friend</Text>
                <Text style={styles.btnSub}>2-Player local duel on one device</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#FFFFFF" />
            </Pressable>
          </View>

          <Pressable onPress={cancelLaunchGame} style={styles.cancelBtn}>
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.58)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 370,
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: Colors.borderSubtle,
    paddingBottom: Spacing.md,
  },
  headerBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.md,
    gap: Spacing.md,
  },
  titleBlock: {
    flex: 1,
  },
  gameTitle: {
    ...Typography.cardTitle,
    color: '#FFFFFF',
    fontSize: 20,
  },
  gameTagline: {
    ...Typography.caption,
    color: 'rgba(255,255,255,0.9)',
    marginTop: 2,
  },
  choosePrompt: {
    ...Typography.badge,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginTop: Spacing.md,
    marginBottom: Spacing.sm,
    fontSize: 12,
  },
  diffRow: {
    flexDirection: 'row',
    marginHorizontal: Spacing.md,
    marginBottom: Spacing.md,
    backgroundColor: '#F1F5F9',
    borderRadius: Radii.pill,
    padding: 4,
    gap: 4,
  },
  diffChip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    alignItems: 'center',
  },
  diffEasy: { backgroundColor: Colors.mint },
  diffMed: { backgroundColor: Colors.electricBlue },
  diffHard: { backgroundColor: Colors.coral },
  diffText: {
    ...Typography.badge,
    fontSize: 11,
    color: Colors.textSecondary,
  },
  diffTextActive: {
    color: '#FFFFFF',
  },
  btnStack: {
    paddingHorizontal: Spacing.md,
    gap: Spacing.sm,
  },
  modeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: 14,
    borderRadius: Radii.lg,
    gap: Spacing.md,
  },
  botBtn: {
    backgroundColor: Colors.electricBlue,
  },
  friendBtn: {
    backgroundColor: Colors.coral,
  },
  pressed: {
    opacity: 0.9,
    transform: [{ scale: 0.98 }],
  },
  btnTextWrap: {
    flex: 1,
  },
  btnTitle: {
    ...Typography.cardTitle,
    color: '#FFFFFF',
    fontSize: 16,
  },
  btnSub: {
    ...Typography.caption,
    color: 'rgba(255,255,255,0.88)',
    fontSize: 11,
  },
  cancelBtn: {
    alignSelf: 'center',
    marginTop: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: 6,
  },
  cancelText: {
    ...Typography.caption,
    color: Colors.textSecondary,
    fontWeight: '700',
  },
});
