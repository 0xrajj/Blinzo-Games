import React, { useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { GameDefinition } from '@/types';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';
import { AudioService } from '@/services/audio/audioService';
import { GameArtwork } from './GameArtwork';

interface GameCardProps {
  game: GameDefinition;
  highScore: number;
  onPress?: () => void;
  onSelect?: (gameId: GameDefinition['id']) => void;
  compact?: boolean;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export const GameCard: React.FC<GameCardProps> = React.memo(({
  game,
  highScore,
  onPress,
  onSelect,
  compact = false,
}) => {
  const scale = useSharedValue(1);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = useCallback(() => {
    scale.value = withSpring(0.96, { damping: 20, stiffness: 620, mass: 0.45 });
  }, [scale]);

  const handlePressOut = useCallback(() => {
    scale.value = withSpring(1, { damping: 18, stiffness: 560, mass: 0.45 });
  }, [scale]);

  const handlePress = useCallback(() => {
    AudioService.playEffect('select');
    if (onSelect) {
      onSelect(game.id);
    } else {
      onPress?.();
    }
  }, [game.id, onPress, onSelect]);

  return (
    <AnimatedPressable
      onPress={handlePress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={[styles.outer, Shadows.card, animStyle, compact ? styles.compactOuter : null]}
    >
      <LinearGradient
        colors={game.gradientColors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.card, compact ? styles.compactCard : null]}
      >
        <View style={styles.topRow}>
          <View style={styles.badgesRow}>
            <View style={styles.categoryPill}>
              <Text style={styles.categoryText}>{game.category}</Text>
            </View>
            {game.is3D ? (
              <View style={styles.tag3D}>
                <Text style={styles.tag3DText}>3D</Text>
              </View>
            ) : null}
            {game.isKids ? (
              <View style={styles.tagKids}>
                <Text style={styles.tag3DText}>KIDS</Text>
              </View>
            ) : null}
          </View>
          <View style={styles.difficultyPill}>
            <Text style={styles.difficultyText}>{game.difficulty}</Text>
          </View>
        </View>

        <View style={[styles.bodyRow, compact ? styles.compactBody : null]}>
          <View style={styles.artworkWrap}>
            <GameArtwork gameId={game.id} size={compact ? 64 : 78} />
          </View>
          <View style={styles.infoWrap}>
            <Text style={[Typography.cardTitle, styles.title]} numberOfLines={1}>
              {game.title}
            </Text>
            <Text style={styles.tagline} numberOfLines={2}>
              {compact ? game.tagline : game.description}
            </Text>
          </View>
        </View>

        <View style={styles.footerRow}>
          <View style={styles.scorePill}>
            <Ionicons name="trophy" size={13} color={Colors.yellow} />
            <Text style={styles.scoreText}>Best: {highScore}</Text>
          </View>
          <View style={styles.playPill}>
            <Ionicons name="play" size={14} color={Colors.textDark} />
            <Text style={styles.playText}>PLAY</Text>
          </View>
        </View>
      </LinearGradient>
    </AnimatedPressable>
  );
});

const styles = StyleSheet.create({
  outer: {
    borderRadius: Radii.lg,
    marginBottom: Spacing.md,
  },
  compactOuter: {
    width: 248,
    marginRight: Spacing.md,
    marginBottom: 0,
  },
  card: {
    borderRadius: Radii.lg,
    padding: Spacing.lg,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.25)',
  },
  compactCard: {
    padding: Spacing.md,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  badgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  categoryPill: {
    backgroundColor: 'rgba(15, 8, 40, 0.32)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  categoryText: {
    ...Typography.badge,
    color: Colors.cardLight,
  },
  tag3D: {
    backgroundColor: Colors.yellow,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  tagKids: {
    backgroundColor: '#A7F3D0',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  tag3DText: {
    ...Typography.badge,
    color: Colors.textDark,
  },
  difficultyPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  difficultyText: {
    ...Typography.caption,
    color: Colors.cardLight,
  },
  bodyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: Spacing.xs,
  },
  compactBody: {
    marginVertical: 2,
  },
  artworkWrap: {
    marginRight: Spacing.md,
  },
  infoWrap: {
    flex: 1,
  },
  title: {
    color: Colors.cardLight,
    fontSize: 18,
    marginBottom: 4,
  },
  tagline: {
    ...Typography.body,
    color: 'rgba(255, 255, 255, 0.9)',
    fontSize: 13,
    lineHeight: 18,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: Spacing.md,
  },
  scorePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 8, 40, 0.3)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    gap: 5,
  },
  scoreText: {
    ...Typography.caption,
    color: Colors.cardLight,
  },
  playPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.yellow,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    gap: 4,
  },
  playText: {
    ...Typography.badge,
    color: Colors.textDark,
    fontSize: 12,
  },
});
