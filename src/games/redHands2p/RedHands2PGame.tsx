import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

const WIN_POINTS = 5;

export const RedHands2PGame: React.FC = () => {
  const router = useRouter();
  const { recordGameResult, selectedPlayMode, selectedDifficulty } = useBlinzo();
  const isBotMode = selectedPlayMode === 'bot';

  const [attacker, setAttacker] = useState<1 | 2>(1);
  const [scores, setScores] = useState({ p1: 0, p2: 0 });
  const [banner, setBanner] = useState('P1 ATTACKS • P2 DODGES!');
  const [locked, setLocked] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    title?: string;
    subtitle?: string;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const p1Y = useSharedValue(0);
  const p2Y = useSharedValue(0);
  const dodgedRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const botTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (botTimerRef.current) clearTimeout(botTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isBotMode || overlay.visible || locked) return;
    if (attacker === 2) {
      const delay = 650 + Math.random() * 1100;
      botTimerRef.current = setTimeout(() => {
        handlePlayerTap(2);
      }, delay);
    }
    return () => {
      if (botTimerRef.current) clearTimeout(botTimerRef.current);
    };
  });

  const p1Style = useAnimatedStyle(() => ({
    transform: [{ translateY: p1Y.value }],
  }));
  const p2Style = useAnimatedStyle(() => ({
    transform: [{ translateY: p2Y.value }],
  }));

  const resetMatch = (showIntro = false) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setAttacker(1);
    setScores({ p1: 0, p2: 0 });
    setBanner('P1 ATTACKS • P2 DODGES!');
    setLocked(false);
    setShowConfetti(false);
    dodgedRef.current = false;
    p1Y.value = 0;
    p2Y.value = 0;
    setOverlay({ visible: showIntro, mode: 'intro' });
  };

  const awardPoint = (winner: 1 | 2, reason: string) => {
    const next = { ...scores };
    if (winner === 1) next.p1 += 1;
    else next.p2 += 1;
    setScores(next);
    setBanner(reason);

    if (next.p1 >= WIN_POINTS || next.p2 >= WIN_POINTS) {
      setShowConfetti(true);
      AudioService.playEffect('victory');
      recordGameResult({
        gameId: 'redHands2p',
        score: Math.max(next.p1, next.p2) * 35,
        coinsEarned: 25,
        won: true,
      });
      timerRef.current = setTimeout(() => {
        setOverlay({
          visible: true,
          mode: 'victory',
          title: `Player ${winner} Wins!`,
          subtitle: `Final Score: P1 ${next.p1} – ${next.p2} P2`,
          coinsEarned: 25,
        });
      }, 450);
    }
  };

  const handlePlayerTap = (player: 1 | 2) => {
    if (overlay.visible || locked) return;

    if (player === attacker) {
      // SLAP!
      setLocked(true);
      dodgedRef.current = false;
      const dodgeRate =
        selectedDifficulty === 'easy' ? 0.2 : selectedDifficulty === 'hard' ? 0.68 : 0.42;
      if (isBotMode && player === 1 && Math.random() < dodgeRate) {
        setTimeout(() => {
          dodgedRef.current = true;
          p2Y.value = withSequence(withTiming(-70, { duration: 120 }), withSpring(0));
        }, 105);
      }
      AudioService.playEffect('whoosh');

      if (player === 1) {
        p1Y.value = withSequence(withTiming(-95, { duration: 110 }), withSpring(0));
      } else {
        p2Y.value = withSequence(withTiming(95, { duration: 110 }), withSpring(0));
      }

      // Give defender 180ms reaction window
      timerRef.current = setTimeout(() => {
        if (dodgedRef.current) {
          const nextAttacker: 1 | 2 = attacker === 1 ? 2 : 1;
          setAttacker(nextAttacker);
          setBanner(`DODGED! Now P${nextAttacker} ATTACKS!`);
          AudioService.playEffect('pop');
        } else {
          AudioService.playEffect('success');
          awardPoint(player, `SLAP HIT! P${player} +1`);
        }
        setLocked(false);
      }, 190);
    } else {
      // DEFENDER PULLS BACK!
      dodgedRef.current = true;
      AudioService.playEffect('tap');
      if (player === 1) {
        p1Y.value = withSequence(withTiming(70, { duration: 120 }), withSpring(0));
      } else {
        p2Y.value = withSequence(withTiming(-70, { duration: 120 }), withSpring(0));
      }
    }
  };

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Red Hands 2P"
          levelLabel={`P1 ${scores.p1} – ${scores.p2} P2`}
          score={scores.p1 + scores.p2}
          accentColor={Colors.coral}
          onPause={() => setOverlay({ visible: true, mode: 'paused' })}
          onRestart={() => resetMatch(false)}
        />

        <View style={styles.arena}>
          <ConfettiBurst active={showConfetti} />

          {/* Top Half: Player 2 */}
          <Pressable
            onPress={() => handlePlayerTap(2)}
            style={[
              styles.halfZone,
              styles.topZone,
              attacker === 2 ? styles.attackerZone : styles.defenderZone,
            ]}
          >
            <Text style={styles.playerTag}>
              PLAYER 2 ({attacker === 2 ? 'TAP TO SLAP!' : 'TAP TO DODGE!'})
            </Text>
            <Animated.View style={[styles.handPad, styles.handP2, p2Style, Shadows.floating]}>
              <Text style={styles.handEmoji}>🖐️</Text>
            </Animated.View>
          </Pressable>

          {/* Center Clash Line */}
          <View pointerEvents="none" style={styles.centerPill}>
            <Text style={styles.centerText}>{banner}</Text>
          </View>

          {/* Bottom Half: Player 1 */}
          <Pressable
            onPress={() => handlePlayerTap(1)}
            style={[
              styles.halfZone,
              styles.bottomZone,
              attacker === 1 ? styles.attackerZone : styles.defenderZone,
            ]}
          >
            <Animated.View style={[styles.handPad, styles.handP1, p1Style, Shadows.floating]}>
              <Text style={styles.handEmoji}>🤚</Text>
            </Animated.View>
            <Text style={styles.playerTag}>
              PLAYER 1 ({attacker === 1 ? 'TAP TO SLAP!' : 'TAP TO DODGE!'})
            </Text>
          </Pressable>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={overlay.title ?? (overlay.mode === 'intro' ? 'Red Hands 2P' : 'Game Paused')}
          subtitle={
            overlay.subtitle ??
            (overlay.mode === 'intro'
              ? 'Full-screen 2-Player slap duel! Attacker taps their half to slap; Defender taps their half to pull back and dodge! First to 5 points wins.'
              : 'Ready to resume the slap duel?')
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
  arena: {
    flex: 1,
    width: '100%',
  },
  halfZone: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: Spacing.xl,
  },
  topZone: {
    borderBottomWidth: 2,
    borderBottomColor: 'rgba(255,255,255,0.45)',
  },
  bottomZone: {
    borderTopWidth: 2,
    borderTopColor: 'rgba(255,255,255,0.45)',
  },
  attackerZone: {
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
  },
  defenderZone: {
    backgroundColor: 'rgba(37, 99, 235, 0.14)',
  },
  playerTag: {
    ...Typography.badge,
    color: Colors.textPrimary,
    fontSize: 13,
    backgroundColor: 'rgba(255,255,255,0.85)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  handPad: {
    width: 112,
    height: 112,
    borderRadius: 56,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: '#FFFFFF',
  },
  handP1: {
    backgroundColor: Colors.electricBlue,
  },
  handP2: {
    backgroundColor: Colors.coral,
  },
  handEmoji: {
    fontSize: 52,
  },
  centerPill: {
    position: 'absolute',
    top: '50%',
    alignSelf: 'center',
    transform: [{ translateY: -18 }],
    backgroundColor: '#0F172A',
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: Radii.pill,
    zIndex: 10,
  },
  centerText: {
    ...Typography.badge,
    color: '#FACC15',
    fontSize: 12,
  },
});
