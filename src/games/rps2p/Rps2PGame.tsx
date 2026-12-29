import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

type Choice = 'rock' | 'paper' | 'scissors';

const CHOICES: Array<{
  id: Choice;
  emoji: string;
  label: string;
  colors: readonly [string, string];
}> = [
  { id: 'rock', emoji: '✊', label: 'ROCK', colors: ['#F59E0B', '#D97706'] },
  { id: 'paper', emoji: '✋', label: 'PAPER', colors: ['#3B82F6', '#1D4ED8'] },
  { id: 'scissors', emoji: '✌️', label: 'SCISSORS', colors: ['#EC4899', '#BE185D'] },
];

const WIN_ROUNDS = 3;

function judge(p1: Choice, p2: Choice): 0 | 1 | 2 {
  if (p1 === p2) return 0;
  if (
    (p1 === 'rock' && p2 === 'scissors') ||
    (p1 === 'paper' && p2 === 'rock') ||
    (p1 === 'scissors' && p2 === 'paper')
  ) {
    return 1;
  }
  return 2;
}

export const Rps2PGame: React.FC = () => {
  const router = useRouter();
  const { recordGameResult, selectedPlayMode } = useBlinzo();
  const isBotMode = selectedPlayMode === 'bot';

  const [p1Pick, setP1Pick] = useState<Choice | null>(null);
  const [p2Pick, setP2Pick] = useState<Choice | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [roundMsg, setRoundMsg] = useState(
    isBotMode ? 'PICK YOUR MOVE TO CLASH!' : 'BOTH PLAYERS PICK SECRETLY!'
  );
  const [scores, setScores] = useState({ p1: 0, p2: 0 });
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    title?: string;
    subtitle?: string;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const clashScale = useSharedValue(1);
  const clashAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: clashScale.value }],
  }));

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const resetMatch = (showIntro = false) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setP1Pick(null);
    setP2Pick(null);
    setRevealed(false);
    setRoundMsg(isBotMode ? 'PICK YOUR MOVE TO CLASH!' : 'BOTH PLAYERS PICK SECRETLY!');
    setScores({ p1: 0, p2: 0 });
    setShowConfetti(false);
    setOverlay({ visible: showIntro, mode: 'intro' });
  };

  const resolveRound = (c1: Choice, c2: Choice) => {
    setRevealed(true);
    clashScale.value = withSequence(
      withSpring(1.18, { damping: 8, stiffness: 320 }),
      withSpring(1, { damping: 12, stiffness: 220 })
    );

    const w = judge(c1, c2);
    const next = { ...scores };
    if (w === 1) {
      next.p1 += 1;
      setRoundMsg('YOU WIN THE ROUND!');
      AudioService.playEffect('success');
    } else if (w === 2) {
      next.p2 += 1;
      setRoundMsg(isBotMode ? 'BOT WINS THE ROUND!' : 'PLAYER 2 WINS THE ROUND!');
      AudioService.playEffect('pop');
    } else {
      setRoundMsg('DRAW! CLASH AGAIN!');
      AudioService.playEffect('tap');
    }
    setScores(next);

    timerRef.current = setTimeout(() => {
      if (next.p1 >= WIN_ROUNDS || next.p2 >= WIN_ROUNDS) {
        const winner = next.p1 >= WIN_ROUNDS ? 1 : 2;
        const winnerLabel = winner === 1 ? 'Player 1' : isBotMode ? 'Blinzo Bot' : 'Player 2';
        if (winner === 1 || !isBotMode) {
          setShowConfetti(true);
          AudioService.playEffect('victory');
        } else {
          AudioService.playEffect('gameover');
        }
        recordGameResult({
          gameId: 'rps2p',
          score: next.p1 * 40,
          coinsEarned: winner === 1 ? 25 : 8,
          won: winner === 1 || !isBotMode,
        });
        setOverlay({
          visible: true,
          mode: winner === 1 || !isBotMode ? 'victory' : 'gameover',
          title: `${winnerLabel} Wins!`,
          subtitle: `Final Score: P1 ${next.p1} – ${next.p2} ${isBotMode ? 'Bot' : 'P2'}`,
          coinsEarned: winner === 1 ? 25 : 8,
        });
      } else {
        setP1Pick(null);
        setP2Pick(null);
        setRevealed(false);
        setRoundMsg(isBotMode ? 'PICK YOUR NEXT MOVE!' : 'NEXT ROUND! PICK SECRETLY!');
      }
    }, 1050);
  };

  const pick = (player: 1 | 2, choice: Choice) => {
    if (overlay.visible || revealed) return;
    if (isBotMode && player === 2) return;
    AudioService.playEffect('tap');
    if (player === 1) {
      if (p1Pick) return;
      setP1Pick(choice);
      if (isBotMode) {
        // Event handler (not render) — safe random bot move
        // eslint-disable-next-line react-hooks/purity
        const botChoice = CHOICES[Math.floor(Math.random() * CHOICES.length)].id;
        setP2Pick(botChoice);
        resolveRound(choice, botChoice);
        return;
      }
      if (p2Pick) resolveRound(choice, p2Pick);
    } else {
      if (p2Pick) return;
      setP2Pick(choice);
      if (p1Pick) resolveRound(p1Pick, choice);
    }
  };

  const getEmoji = (c: Choice | null) => CHOICES.find((x) => x.id === c)?.emoji ?? '❓';

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Rock Paper Scissors"
          levelLabel={`P1 ${scores.p1} – ${scores.p2} ${isBotMode ? 'BOT' : 'P2'}`}
          score={scores.p1 + scores.p2}
          accentColor={Colors.pink}
          onPause={() => setOverlay({ visible: true, mode: 'paused' })}
          onRestart={() => resetMatch(false)}
        />

        <View style={styles.fullArena}>
          <ConfettiBurst active={showConfetti} />

          {/* Top Half: Bot Status OR Player 2 Choices */}
          {isBotMode ? (
            <View style={[styles.playerHalf, styles.p2Half]}>
              <View style={[styles.botAvatarCard, Shadows.floating]}>
                <Text style={styles.botEmoji}>🤖</Text>
                <Text style={styles.botTitle}>Blinzo Bot</Text>
                <Text style={styles.botSub}>
                  {revealed ? `Played ${p2Pick?.toUpperCase()}` : 'Ready to clash!'}
                </Text>
              </View>
            </View>
          ) : (
            <View style={[styles.playerHalf, styles.p2Half]}>
              <Text style={styles.playerLabel}>
                PLAYER 2 {p2Pick && !revealed ? '• LOCKED IN ✓' : ''}
              </Text>
              <View style={styles.choiceRow}>
                {CHOICES.map((c) => (
                  <Pressable
                    key={c.id}
                    onPress={() => pick(2, c.id)}
                    style={({ pressed }) => [
                      styles.choiceCardWrap,
                      pressed && styles.pressed,
                      Shadows.button,
                    ]}
                  >
                    <LinearGradient colors={c.colors} style={styles.choiceGrad}>
                      <Text style={styles.choiceEmoji}>{c.emoji}</Text>
                      <Text style={styles.choiceLabel}>{c.label}</Text>
                    </LinearGradient>
                  </Pressable>
                ))}
              </View>
            </View>
          )}

          {/* Center Clash Strip */}
          <Animated.View style={[styles.centerClash, clashAnimStyle]}>
            <View style={styles.revealSlot}>
              <Text style={styles.revealEmoji}>
                {revealed ? getEmoji(p2Pick) : p2Pick ? '🔒' : '⏳'}
              </Text>
              <Text style={styles.revealSub}>{isBotMode ? 'BOT' : 'P2'}</Text>
            </View>
            <View style={styles.vsBadge}>
              <Text style={styles.vsText}>{roundMsg}</Text>
            </View>
            <View style={styles.revealSlot}>
              <Text style={styles.revealEmoji}>
                {revealed ? getEmoji(p1Pick) : p1Pick ? '🔒' : '⏳'}
              </Text>
              <Text style={styles.revealSub}>P1</Text>
            </View>
          </Animated.View>

          {/* Bottom Half: Player 1 Choices */}
          <View style={[styles.playerHalf, styles.p1Half]}>
            <View style={styles.choiceRow}>
              {CHOICES.map((c) => (
                <Pressable
                  key={c.id}
                  onPress={() => pick(1, c.id)}
                  style={({ pressed }) => [
                    styles.choiceCardWrap,
                    pressed && styles.pressed,
                    Shadows.button,
                  ]}
                >
                  <LinearGradient colors={c.colors} style={styles.choiceGrad}>
                    <Text style={styles.choiceEmoji}>{c.emoji}</Text>
                    <Text style={styles.choiceLabel}>{c.label}</Text>
                  </LinearGradient>
                </Pressable>
              ))}
            </View>
            <Text style={styles.playerLabel}>
              {isBotMode ? 'YOUR MOVE' : `PLAYER 1 ${p1Pick && !revealed ? '• LOCKED IN ✓' : ''}`}
            </Text>
          </View>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={
            overlay.title ??
            (overlay.mode === 'intro' ? 'Rock Paper Scissors' : 'Match Paused')
          }
          subtitle={
            overlay.subtitle ??
            (overlay.mode === 'intro'
              ? isBotMode
                ? 'Tap Rock, Paper, or Scissors to clash against Blinzo Bot! First to 3 round wins takes the trophy.'
                : '2-Player Secret Duel! Each player locks in Rock, Paper, or Scissors on their half. First to 3 round wins!'
              : 'Ready to resume the duel?')
          }
          coinsEarned={overlay.coinsEarned}
          stars={overlay.mode === 'victory' ? 3 : undefined}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Start Duel'
              : overlay.mode === 'paused'
                ? 'Resume'
                : 'Rematch'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro' || overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
            } else {
              resetMatch(false);
            }
          }}
          secondaryLabel={overlay.mode === 'paused' ? 'Restart' : undefined}
          onSecondary={overlay.mode === 'paused' ? () => resetMatch(false) : undefined}
          tertiaryLabel={overlay.mode !== 'intro' ? 'Back to Hub' : undefined}
          onTertiary={overlay.mode !== 'intro' ? () => router.back() : undefined}
        />
      </SafeAreaView>
    </UniverseBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  fullArena: {
    flex: 1,
    width: '100%',
    justifyContent: 'space-between',
  },
  playerHalf: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
  },
  p2Half: {
    backgroundColor: 'rgba(244, 63, 94, 0.1)',
  },
  p1Half: {
    backgroundColor: 'rgba(37, 99, 235, 0.1)',
  },
  botAvatarCard: {
    alignItems: 'center',
    backgroundColor: Colors.surface,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
    borderRadius: Radii.xl,
    borderWidth: 2,
    borderColor: Colors.coral,
    gap: 4,
  },
  botEmoji: { fontSize: 44 },
  botTitle: { ...Typography.cardTitle, color: Colors.textPrimary, fontSize: 17 },
  botSub: { ...Typography.caption, color: Colors.textSecondary },
  playerLabel: {
    ...Typography.badge,
    fontSize: 12,
    color: Colors.textPrimary,
    backgroundColor: 'rgba(255,255,255,0.9)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  choiceRow: {
    flexDirection: 'row',
    gap: Spacing.md,
    width: '100%',
    maxWidth: 420,
  },
  choiceCardWrap: {
    flex: 1,
    borderRadius: Radii.xl,
    overflow: 'hidden',
  },
  choiceGrad: {
    paddingVertical: Spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: Radii.xl,
  },
  pressed: {
    opacity: 0.9,
    transform: [{ scale: 0.96 }],
  },
  choiceEmoji: {
    fontSize: 40,
  },
  choiceLabel: {
    ...Typography.badge,
    fontSize: 11,
    color: '#FFFFFF',
  },
  centerClash: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#0F172A',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    gap: Spacing.sm,
  },
  revealSlot: {
    alignItems: 'center',
    minWidth: 48,
  },
  revealEmoji: {
    fontSize: 30,
  },
  revealSub: {
    ...Typography.badge,
    fontSize: 10,
    color: '#94A3B8',
  },
  vsBadge: {
    flex: 1,
    alignItems: 'center',
  },
  vsText: {
    ...Typography.badge,
    color: '#FACC15',
    fontSize: 12,
    textAlign: 'center',
  },
});
