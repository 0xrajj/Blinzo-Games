import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dimensions, GestureResponderEvent, Platform, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { UniverseBackground } from '@/components';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

const ARENA_W = Math.min(Dimensions.get('window').width - 28, 380);
const LANE_GAP = 10;
const LANE_W = (ARENA_W - LANE_GAP) / 2;
const ARENA_H = 420;
const PADDLE_W = 64;
const PADDLE_Y = ARENA_H - 44;

type ItemKind = 'star' | 'gem' | 'bomb';

interface FallingItem {
  id: number;
  lane: 'left' | 'right';
  x: number;
  y: number;
  kind: ItemKind;
  speed: number;
}

export const TwoHandsChallengeGame: React.FC = () => {
  const router = useRouter();
  const { highScores, recordGameResult } = useBlinzo();

  const [leftX, setLeftX] = useState((LANE_W - PADDLE_W) / 2);
  const [rightX, setRightX] = useState((LANE_W - PADDLE_W) / 2);
  const [items, setItems] = useState<FallingItem[]>([]);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [lives, setLives] = useState(3);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const simRef = useRef({
    leftX: (LANE_W - PADDLE_W) / 2,
    rightX: (LANE_W - PADDLE_W) / 2,
    items: [] as FallingItem[],
    score: 0,
    combo: 0,
    lives: 3,
    nextId: 1,
    spawnTick: 0,
    playing: false,
    keys: { a: false, d: false, left: false, right: false },
  });
  const rafRef = useRef<number | null>(null);
  const arenaRef = useRef<React.ComponentRef<typeof View> | null>(null);
  const arenaOriginXRef = useRef(0);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => () => stopLoop(), [stopLoop]);

  const handleBackgroundPause = useCallback(() => {
    if (simRef.current.playing) {
      simRef.current.playing = false;
      stopLoop();
      setOverlay({ visible: true, mode: 'paused' });
    }
  }, [stopLoop]);
  useAppStatePause(handleBackgroundPause, !overlay.visible);

  // Optional keyboard support on Web (A/D for Left Hand, ArrowLeft/ArrowRight for Right Hand)
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (down: boolean) => (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'a') simRef.current.keys.a = down;
      if (k === 'd') simRef.current.keys.d = down;
      if (e.key === 'ArrowLeft') simRef.current.keys.left = down;
      if (e.key === 'ArrowRight') simRef.current.keys.right = down;
    };
    const handleDown = onKey(true);
    const handleUp = onKey(false);
    window.addEventListener('keydown', handleDown);
    window.addEventListener('keyup', handleUp);
    return () => {
      window.removeEventListener('keydown', handleDown);
      window.removeEventListener('keyup', handleUp);
    };
  }, []);

  const endGame = useCallback(() => {
    const s = simRef.current;
    s.playing = false;
    stopLoop();
    AudioService.playEffect('gameover');
    const coinsEarned = Math.max(5, Math.floor(s.score / 3));
    recordGameResult({
      gameId: 'twoHands',
      score: s.score,
      coinsEarned,
      won: s.score >= 40,
    });
    setOverlay({ visible: true, mode: 'gameover', coinsEarned });
  }, [recordGameResult, stopLoop]);

  const startLoop = useCallback(() => {
    stopLoop();
    const tick = () => {
      const s = simRef.current;
      if (!s.playing) return;

      // Apply keyboard movement if held on Web
      if (s.keys.a) {
        s.leftX = Math.max(4, s.leftX - 5.5);
        setLeftX(s.leftX);
      }
      if (s.keys.d) {
        s.leftX = Math.min(LANE_W - PADDLE_W - 4, s.leftX + 5.5);
        setLeftX(s.leftX);
      }
      if (s.keys.left) {
        s.rightX = Math.max(4, s.rightX - 5.5);
        setRightX(s.rightX);
      }
      if (s.keys.right) {
        s.rightX = Math.min(LANE_W - PADDLE_W - 4, s.rightX + 5.5);
        setRightX(s.rightX);
      }

      s.spawnTick += 1;
      const spawnEvery = Math.max(26, 44 - Math.floor(s.score / 12));
      if (s.spawnTick >= spawnEvery) {
        s.spawnTick = 0;
        const lane: 'left' | 'right' = Math.random() < 0.5 ? 'left' : 'right';
        const roll = Math.random();
        const kind: ItemKind = roll < 0.25 ? 'bomb' : roll < 0.42 ? 'gem' : 'star';
        const speed = Math.min(5.2, 2.3 + s.score * 0.02);
        s.nextId += 1;
        s.items.push({
          id: s.nextId,
          lane,
          x: 20 + Math.random() * (LANE_W - 40),
          y: -22,
          kind,
          speed,
        });
      }

      const nextItems: FallingItem[] = [];
      for (const item of s.items) {
        item.y += item.speed;
        const paddleX = item.lane === 'left' ? s.leftX : s.rightX;
        const hitY = item.y + 14 >= PADDLE_Y && item.y - 14 <= PADDLE_Y + 18;
        const hitX = item.x + 14 >= paddleX && item.x - 14 <= paddleX + PADDLE_W;

        if (hitY && hitX) {
          if (item.kind === 'bomb') {
            s.lives -= 1;
            s.combo = 0;
            setLives(s.lives);
            setCombo(0);
            AudioService.playEffect('gameover');
            if (s.lives <= 0) {
              endGame();
              return;
            }
          } else {
            s.combo += 1;
            const pts = (item.kind === 'gem' ? 10 : 5) + (s.combo > 2 ? 3 : 0);
            s.score += pts;
            setCombo(s.combo);
            setScore(s.score);
            AudioService.playEffect('coin');
          }
          continue;
        }

        if (item.y > ARENA_H + 24) {
          if (item.kind !== 'bomb') {
            s.combo = 0;
            setCombo(0);
          }
          continue;
        }
        nextItems.push(item);
      }

      s.items = nextItems;
      setItems(nextItems.map((it) => ({ ...it })));
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [endGame, stopLoop]);

  const resetGame = useCallback(
    (showIntro = false) => {
      stopLoop();
      const mid = (LANE_W - PADDLE_W) / 2;
      simRef.current = {
        leftX: mid,
        rightX: mid,
        items: [],
        score: 0,
        combo: 0,
        lives: 3,
        nextId: 1,
        spawnTick: 0,
        playing: !showIntro,
        keys: { a: false, d: false, left: false, right: false },
      };
      setLeftX(mid);
      setRightX(mid);
      setItems([]);
      setScore(0);
      setCombo(0);
      setLives(3);
      setOverlay({ visible: showIntro, mode: 'intro' });
      if (!showIntro) startLoop();
    },
    [startLoop, stopLoop]
  );

  /**
   * True Multi-Touch Handler:
   * Reads `e.nativeEvent.touches` so BOTH thumbs can steer Left & Right lanes simultaneously!
   */
  const handleMultiTouch = (e: GestureResponderEvent) => {
    const s = simRef.current;
    if (!s.playing) return;

    const touches =
      e.nativeEvent.touches && e.nativeEvent.touches.length > 0
        ? e.nativeEvent.touches
        : [e.nativeEvent];

    let originX = arenaOriginXRef.current;
    if (Platform.OS === 'web' && arenaRef.current) {
      const el = arenaRef.current as unknown as {
        getBoundingClientRect?: () => { left: number };
      };
      if (typeof el.getBoundingClientRect === 'function') {
        originX = el.getBoundingClientRect().left;
      }
    }

    for (let i = 0; i < touches.length; i++) {
      const t = touches[i];
      const arenaX = t.pageX - originX;
      if (arenaX < LANE_W + LANE_GAP / 2) {
        const clamped = Math.max(4, Math.min(LANE_W - PADDLE_W - 4, arenaX - PADDLE_W / 2));
        s.leftX = clamped;
        setLeftX(clamped);
      } else {
        const rightLocalX = arenaX - (LANE_W + LANE_GAP);
        const clamped = Math.max(4, Math.min(LANE_W - PADDLE_W - 4, rightLocalX - PADDLE_W / 2));
        s.rightX = clamped;
        setRightX(clamped);
      }
    }
  };

  const renderItemSvg = (item: FallingItem) => {
    if (item.kind === 'bomb') {
      return (
        <G key={item.id}>
          <Circle cx={item.x} cy={item.y} r={14} fill="#1E293B" stroke="#EF4444" strokeWidth={3} />
          <Circle cx={item.x} cy={item.y} r={5} fill="#EF4444" />
          <Circle cx={item.x + 6} cy={item.y - 12} r={3.5} fill={Colors.yellow} />
        </G>
      );
    }
    if (item.kind === 'gem') {
      return (
        <G key={item.id}>
          <Path
            d={`M ${item.x} ${item.y - 14} L ${item.x + 12} ${item.y} L ${item.x} ${
              item.y + 14
            } L ${item.x - 12} ${item.y} Z`}
            fill={Colors.cyan}
            stroke="#FFFFFF"
            strokeWidth={2}
          />
        </G>
      );
    }
    return (
      <G key={item.id}>
        <Path
          d={`M ${item.x} ${item.y - 14} L ${item.x + 4} ${item.y - 4} L ${item.x + 14} ${
            item.y - 3
          } L ${item.x + 6} ${item.y + 4} L ${item.x + 9} ${item.y + 14} L ${item.x} ${
            item.y + 8
          } L ${item.x - 9} ${item.y + 14} L ${item.x - 6} ${item.y + 4} L ${item.x - 14} ${
            item.y - 3
          } L ${item.x - 4} ${item.y - 4} Z`}
          fill={Colors.yellow}
          stroke="#D97706"
          strokeWidth={1.5}
        />
      </G>
    );
  };

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Two Hands"
          levelLabel={`BEST ${Math.max(highScores.twoHands, score)}`}
          score={score}
          accentColor={Colors.coral}
          onPause={() => {
            simRef.current.playing = false;
            stopLoop();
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
          <View style={styles.comboPill}>
            <Text style={styles.comboText}>
              {combo > 1 ? `Combo x${combo}!` : 'Catch Stars & Gems • Dodge Bombs'}
            </Text>
          </View>
        </View>

        <View style={styles.arenaWrap}>
          <View
            ref={arenaRef}
            onLayout={() => {
              arenaRef.current?.measureInWindow((wx) => {
                arenaOriginXRef.current = wx;
              });
            }}
            style={styles.arena}
            onStartShouldSetResponder={() => true}
            onMoveShouldSetResponder={() => true}
            onResponderGrant={(e) => {
              arenaRef.current?.measureInWindow((wx) => {
                arenaOriginXRef.current = wx;
              });
              handleMultiTouch(e);
            }}
            onResponderMove={handleMultiTouch}
          >
            {/* Left Lane */}
            <View pointerEvents="none" style={[styles.lane, styles.leftLane, Shadows.card]}>
              <Text style={styles.laneLabel}>LEFT HAND</Text>
              <Svg width={LANE_W} height={ARENA_H} style={StyleSheet.absoluteFill}>
                {items.filter((i) => i.lane === 'left').map(renderItemSvg)}
              </Svg>
              <View style={[styles.paddle, { left: leftX, backgroundColor: Colors.coral }]} />
            </View>

            {/* Right Lane */}
            <View pointerEvents="none" style={[styles.lane, styles.rightLane, Shadows.card]}>
              <Text style={styles.laneLabel}>RIGHT HAND</Text>
              <Svg width={LANE_W} height={ARENA_H} style={StyleSheet.absoluteFill}>
                {items.filter((i) => i.lane === 'right').map(renderItemSvg)}
              </Svg>
              <View style={[styles.paddle, { left: rightX, backgroundColor: Colors.electricBlue }]} />
            </View>
          </View>
          {Platform.OS === 'web' ? (
            <Text style={styles.webHint}>PC Tip: Use A/D (Left) & ←/→ (Right) keys together!</Text>
          ) : null}
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={
            overlay.mode === 'intro'
              ? 'Two Hands Challenge'
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : 'Challenge Over!'
          }
          subtitle={
            overlay.mode === 'intro'
              ? 'Use BOTH thumbs at the same time!\n• Catch Gold Stars (+5) & Cyan Gems (+10).\n• Dodge dark Red Bombs!'
              : overlay.mode === 'paused'
                ? 'Shake out your thumbs and jump back in!'
                : `Great coordination! You scored ${score} points.`
          }
          score={overlay.mode === 'gameover' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Start Challenge'
              : overlay.mode === 'paused'
                ? 'Resume'
                : 'Play Again'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro' || overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
              simRef.current.playing = true;
              startLoop();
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
    marginBottom: Spacing.sm,
  },
  heartsRow: {
    flexDirection: 'row',
    gap: 4,
  },
  comboPill: {
    backgroundColor: Colors.surface,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
  },
  comboText: {
    ...Typography.caption,
    color: Colors.textPrimary,
  },
  arenaWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: Spacing.md,
  },
  arena: {
    width: ARENA_W,
    height: ARENA_H,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  lane: {
    width: LANE_W,
    height: ARENA_H,
    backgroundColor: '#FFFFFF',
    borderRadius: Radii.xl,
    borderWidth: 2,
    overflow: 'hidden',
  },
  leftLane: {
    borderColor: '#FECDD3',
  },
  rightLane: {
    borderColor: '#BFDBFE',
  },
  laneLabel: {
    ...Typography.badge,
    color: Colors.textMuted,
    textAlign: 'center',
    marginTop: 10,
    fontSize: 10,
  },
  paddle: {
    position: 'absolute',
    top: PADDLE_Y,
    width: PADDLE_W,
    height: 16,
    borderRadius: Radii.pill,
    borderBottomWidth: 3,
    borderBottomColor: 'rgba(0,0,0,0.2)',
  },
  webHint: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginTop: Spacing.xs,
  },
});
