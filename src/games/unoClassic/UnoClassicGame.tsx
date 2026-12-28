import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  GestureResponderEvent,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as Speech from 'expo-speech';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path, Polygon, Text as SvgText } from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';
import {
  createUnoDeck,
  isCardPlayable,
  pickBotCard,
  pickBotColor,
  shuffleCards,
  sortUnoHand,
  UNO_COLORS,
  UNO_HEX,
  UnoCard,
  UnoColor,
} from './unoEngine';
import { UnoCardView } from './UnoCardView';

type PlayerCount = 1 | 2 | 3 | 4;

interface Seat {
  id: number;
  name: string;
  avatar: string;
  isBot: boolean;
  hand: UnoCard[];
  calledUno: boolean;
}

interface GameSnapshot {
  seats: Seat[];
  drawPile: UnoCard[];
  discardPile: UnoCard[];
  activeColor: UnoColor;
  turnIdx: number;
  direction: 1 | -1;
  drewThisTurn: boolean;
  statusMsg: string;
  winnerIdx: number | null;
}

const SEAT_AVATARS = ['😎', '🤖', '🦊', '🐼'];

function buildInitialGame(playerCount: PlayerCount, isFriendMode: boolean): GameSnapshot {
  const deck = createUnoDeck();
  const totalSeats = playerCount === 1 ? 2 : playerCount;
  const seats: Seat[] = [];

  for (let i = 0; i < totalSeats; i++) {
    const isHuman = i === 0 || (isFriendMode && playerCount > 1);
    seats.push({
      id: i,
      name:
        playerCount === 1
          ? i === 0
            ? 'You'
            : 'Bot'
          : isHuman
            ? i === 0
              ? 'You'
              : `P${i + 1}`
            : `Bot ${i}`,
      avatar: SEAT_AVATARS[i % SEAT_AVATARS.length],
      isBot: !isHuman,
      hand: deck.splice(0, 7),
      calledUno: false,
    });
  }

  const firstIdx = deck.findIndex((c) => c.color !== 'wild');
  const firstCard = deck.splice(Math.max(0, firstIdx), 1)[0];

  return {
    seats,
    drawPile: deck,
    discardPile: [firstCard],
    activeColor: firstCard.color === 'wild' ? 'red' : firstCard.color,
    turnIdx: 0,
    direction: 1,
    drewThisTurn: false,
    statusMsg: `${seats[0].name}’s turn`,
    winnerIdx: null,
  };
}

function drawN(
  drawPile: UnoCard[],
  discardPile: UnoCard[],
  n: number
): { drawn: UnoCard[]; nextDraw: UnoCard[]; nextDiscard: UnoCard[] } {
  let d = [...drawPile];
  let disc = [...discardPile];
  const drawn: UnoCard[] = [];

  for (let i = 0; i < n; i++) {
    if (d.length === 0 && disc.length > 1) {
      const top = disc[disc.length - 1];
      d = shuffleCards(disc.slice(0, -1));
      disc = [top];
    }
    if (d.length > 0) drawn.push(d.shift()!);
  }
  return { drawn, nextDraw: d, nextDiscard: disc };
}

/** Swipe-Up (or Tap) Fanned Hand Card */
const SwipeableHandCard: React.FC<{
  card: UnoCard;
  playable: boolean;
  tiltDeg: number;
  overlap: boolean;
  onPlay: (card: UnoCard) => void;
}> = ({ card, playable, tiltDeg, overlap, onPlay }) => {
  const dragY = useSharedValue(0);
  const startRef = useRef({ x: 0, y: 0 });

  const animStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: playable ? dragY.value - 8 : 4 },
      { rotate: `${tiltDeg}deg` },
    ],
  }));

  return (
    <Animated.View
      style={[
        styles.handCardWrap,
        overlap && styles.handCardOverlap,
        animStyle,
      ]}
      onStartShouldSetResponder={() => playable}
      onMoveShouldSetResponder={() => playable}
      onResponderGrant={(e: GestureResponderEvent) => {
        startRef.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
      }}
      onResponderMove={(e: GestureResponderEvent) => {
        if (!playable) return;
        const dy = e.nativeEvent.pageY - startRef.current.y;
        const dx = e.nativeEvent.pageX - startRef.current.x;
        if (Math.abs(dy) > Math.abs(dx) && dy < 0) {
          dragY.value = Math.max(-80, dy);
        }
      }}
      onResponderRelease={(e: GestureResponderEvent) => {
        if (!playable) return;
        const dy = e.nativeEvent.pageY - startRef.current.y;
        const dx = e.nativeEvent.pageX - startRef.current.x;
        const isSwipeUp = dy <= -22 && Math.abs(dy) > Math.abs(dx);
        const isTap = Math.abs(dy) < 10 && Math.abs(dx) < 10;
        if (isSwipeUp || isTap) {
          dragY.value = withTiming(-92, { duration: 130 });
          onPlay(card);
        } else {
          dragY.value = withSpring(0, { damping: 14, stiffness: 260 });
        }
      }}
      onResponderTerminate={() => {
        dragY.value = withSpring(0);
      }}
    >
      <Pressable
        onPress={() => {
          if (playable) onPlay(card);
        }}
        style={playable ? { transform: [{ translateY: -6 }] } : undefined}
      >
        <UnoCardView card={card} width={58} height={86} dimmed={!playable} />
      </Pressable>
    </Animated.View>
  );
};

export const UnoClassicGame: React.FC = () => {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const { recordGameResult, selectedPlayMode, selectedDifficulty, settings } = useBlinzo();
  const isFriendMode = selectedPlayMode === 'friend';

  useEffect(() => {
    if (Platform.OS === 'web') return;
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {});
    return () => {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
      Speech.stop().catch(() => {});
    };
  }, []);

  const speakCue = useCallback(
    (phrase: string) => {
      if (!settings.soundEnabled) return;
      try {
        void Speech.stop();
        Speech.speak(phrase, {
          language: 'en-US',
          pitch: 1.06,
          rate: 1.08,
        });
      } catch {
        // Non-fatal if TTS is unavailable
      }
    },
    [settings.soundEnabled]
  );

  const [playerCount, setPlayerCount] = useState<PlayerCount>(isFriendMode ? 2 : 1);
  const [game, setGame] = useState<GameSnapshot>(() =>
    buildInitialGame(isFriendMode ? 2 : 1, isFriendMode)
  );
  const gameRef = useRef<GameSnapshot>(game);
  gameRef.current = game;

  const [elapsedSec, setElapsedSec] = useState(0);
  const [turnSecondsLeft, setTurnSecondsLeft] = useState(15);
  const [pendingWildCard, setPendingWildCard] = useState<UnoCard | null>(null);
  const [pendingPlus4, setPendingPlus4] = useState<{
    attackerIdx: number;
    victimIdx: number;
    wasBluff: boolean;
    nextColor: UnoColor;
  } | null>(null);
  const [passCurtain, setPassCurtain] = useState(false);
  const [dealingBanner, setDealingBanner] = useState(false);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    title?: string;
    subtitle?: string;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  // Rotating directional ring around center card
  const ringRot = useSharedValue(0);
  useEffect(() => {
    ringRot.value = withRepeat(
      withTiming(360, { duration: 9000, easing: Easing.linear }),
      -1,
      false
    );
  }, [ringRot]);

  const ringAnimStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${game.direction === 1 ? ringRot.value : -ringRot.value}deg` }],
  }));

  // Flying card animation shared values
  const flyX = useSharedValue(0);
  const flyY = useSharedValue(0);
  const flyOpacity = useSharedValue(0);
  const flyScale = useSharedValue(0.8);
  const [flyCard, setFlyCard] = useState<{ faceDown: boolean; card?: UnoCard }>({
    faceDown: true,
  });

  const discardPop = useSharedValue(1);
  const discardAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: discardPop.value }],
  }));

  const toastScale = useSharedValue(0.5);
  const toastAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: toastScale.value }],
  }));

  const flyAnimStyle = useAnimatedStyle(() => ({
    opacity: flyOpacity.value,
    transform: [
      { translateX: flyX.value },
      { translateY: flyY.value },
      { scale: flyScale.value },
    ],
  }));

  useAppStatePause(() => {
    try {
      void Speech.stop();
    } catch {
      // Non-fatal
    }
    setOverlay((prev) => (prev.visible ? prev : { visible: true, mode: 'paused' }));
  }, !overlay.visible && game.winnerIdx === null);

  // Match timer
  useEffect(() => {
    if (overlay.visible || game.winnerIdx !== null) return;
    const iv = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(iv);
  }, [overlay.visible, game.winnerIdx]);

  // Reset 15-second turn timer whenever turn changes or a new game starts
  useEffect(() => {
    setTurnSecondsLeft(15);
  }, [game.turnIdx, game.winnerIdx, overlay.mode]);

  const showToast = useCallback(
    (msg: string) => {
      setActionToast(msg);
      toastScale.value = 0.5;
      toastScale.value = withSpring(1, { damping: 10, stiffness: 300 });
      setTimeout(() => setActionToast(null), 950);
    },
    [toastScale]
  );

  const triggerCardFlight = useCallback(
    (
      kind: 'deal' | 'draw' | 'play',
      seatIdx: number,
      totalSeats: number,
      card?: UnoCard
    ) => {
      let targetX = 0;
      let targetY = 120;
      if (seatIdx === 0) {
        targetX = 0;
        targetY = 120;
      } else if (totalSeats === 2) {
        targetX = 0;
        targetY = -115;
      } else if (totalSeats === 3) {
        targetX = seatIdx === 1 ? -215 : 215;
        targetY = -15;
      } else {
        if (seatIdx === 1) {
          targetX = -215;
          targetY = 0;
        } else if (seatIdx === 2) {
          targetX = 0;
          targetY = -115;
        } else {
          targetX = 215;
          targetY = 0;
        }
      }

      if (kind === 'draw' || kind === 'deal') {
        setFlyCard({ faceDown: true });
        flyX.value = kind === 'draw' ? -135 : 0;
        flyY.value = kind === 'draw' ? -65 : 0;
        flyScale.value = 0.85;
        flyOpacity.value = 1;
        flyX.value = withTiming(targetX, { duration: 250 });
        flyY.value = withTiming(targetY, { duration: 250 });
        flyScale.value = withTiming(0.7, { duration: 250 });
        flyOpacity.value = withSequence(
          withTiming(1, { duration: 190 }),
          withTiming(0, { duration: 70 })
        );
      } else {
        setFlyCard({ faceDown: false, card });
        flyX.value = targetX;
        flyY.value = targetY;
        flyScale.value = 0.78;
        flyOpacity.value = 1;
        flyX.value = withTiming(0, { duration: 220 });
        flyY.value = withTiming(0, { duration: 220 });
        flyScale.value = withTiming(1, { duration: 220 });
        flyOpacity.value = withSequence(
          withTiming(1, { duration: 180 }),
          withTiming(0, { duration: 60 })
        );
      }
    },
    [flyOpacity, flyScale, flyX, flyY]
  );

  const triggerDealSequence = useCallback(
    (totalSeats: number) => {
      setDealingBanner(true);
      let step = 0;
      const interval = setInterval(() => {
        AudioService.playEffect('whoosh');
        triggerCardFlight('deal', step % totalSeats, totalSeats);
        step += 1;
        if (step >= totalSeats * 2) {
          clearInterval(interval);
          setTimeout(() => setDealingBanner(false), 260);
        }
      }, 125);
    },
    [triggerCardFlight]
  );

  const botTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (botTimerRef.current) clearTimeout(botTimerRef.current);
    };
  }, []);

  const startNewGame = useCallback(
    (count: PlayerCount = playerCount, showIntro = false) => {
      if (botTimerRef.current) clearTimeout(botTimerRef.current);
      setPlayerCount(count);
      setElapsedSec(0);
      const fresh = buildInitialGame(count, isFriendMode);
      gameRef.current = fresh;
      setGame(fresh);
      setPendingWildCard(null);
      setPendingPlus4(null);
      setPassCurtain(false);
      setShowConfetti(false);
      setOverlay({ visible: showIntro, mode: 'intro' });
      if (!showIntro) {
        triggerDealSequence(fresh.seats.length);
      }
    },
    [isFriendMode, playerCount, triggerDealSequence]
  );

  const commitPlayCard = useCallback(
    (card: UnoCard, chosenWildColor?: UnoColor) => {
      const prev = gameRef.current;
      if (prev.winnerIdx !== null) return;

      const nSeats = prev.seats.length;
      const seat = prev.seats[prev.turnIdx];
      const nextSeats = prev.seats.map((s) => ({ ...s, hand: [...s.hand] }));
      let nextDraw = [...prev.drawPile];
      let nextDiscard = [...prev.discardPile, card];
      let nextDir = prev.direction;

      nextSeats[prev.turnIdx].hand = nextSeats[prev.turnIdx].hand.filter(
        (c) => c.id !== card.id
      );

      triggerCardFlight('play', prev.turnIdx, nSeats, card);

      let statusExtra = '';
      if (nextSeats[prev.turnIdx].hand.length === 1 && !seat.calledUno) {
        if (seat.isBot) {
          nextSeats[prev.turnIdx].calledUno = true;
          showToast(`${seat.name}: UNO!`);
        } else {
          const pen = drawN(nextDraw, nextDiscard, 2);
          nextSeats[prev.turnIdx].hand.push(...pen.drawn);
          nextDraw = pen.nextDraw;
          nextDiscard = pen.nextDiscard;
          statusExtra = ' • Forgot UNO! +2';
          showToast('FORGOT UNO! +2');
        }
      }

      if (nextSeats[prev.turnIdx].hand.length === 0) {
        const wonByHuman = !seat.isBot;
        const winSnapshot: GameSnapshot = {
          ...prev,
          seats: nextSeats,
          drawPile: nextDraw,
          discardPile: nextDiscard,
          winnerIdx: prev.turnIdx,
          statusMsg: `${seat.name} Wins!`,
        };
        gameRef.current = winSnapshot;
        setGame(winSnapshot);

        if (wonByHuman || isFriendMode) {
          setShowConfetti(true);
          AudioService.playEffect('victory');
        } else {
          AudioService.playEffect('gameover');
        }
        recordGameResult({
          gameId: 'unoClassic',
          score: wonByHuman ? 180 : 40,
          coinsEarned: wonByHuman ? 35 : 8,
          won: wonByHuman || isFriendMode,
        });
        setOverlay({
          visible: true,
          mode: wonByHuman || isFriendMode ? 'victory' : 'gameover',
          title: `${seat.name} Wins!`,
          subtitle: `${seat.name} cleared all cards first!`,
          coinsEarned: wonByHuman ? 35 : 8,
        });
        return;
      }

      const nextColor: UnoColor =
        card.color === 'wild' ? chosenWildColor ?? 'red' : card.color;

      let step = 1;
      if (card.value === 'reverse') {
        if (nSeats === 2) step = 2;
        else nextDir = prev.direction === 1 ? -1 : 1;
        showToast('REVERSE!');
        AudioService.playEffect('success');
        speakCue('Reverse!');
      } else if (card.value === 'skip') {
        step = 2;
        showToast('SKIPPED!');
        AudioService.playEffect('success');
        speakCue('Skip!');
      } else if (card.value === 'draw2') {
        const victimIdx = (prev.turnIdx + nextDir + nSeats) % nSeats;
        const res = drawN(nextDraw, nextDiscard, 2);
        nextSeats[victimIdx].hand.push(...res.drawn);
        nextSeats[victimIdx].calledUno = false;
        nextDraw = res.nextDraw;
        nextDiscard = res.nextDiscard;
        step = 2;
        statusExtra = ` • ${nextSeats[victimIdx].name} +2`;
        triggerCardFlight('draw', victimIdx, nSeats);
        showToast(`${nextSeats[victimIdx].name} +2!`);
        AudioService.playEffect('coin');
        speakCue('Draw two!');
      } else if (card.value === 'wild4') {
        speakCue('Draw four!');
        const victimIdx = (prev.turnIdx + nextDir + nSeats) % nSeats;
        const hadMatchingColor = prev.seats[prev.turnIdx].hand.some(
          (c) => c.color === prev.activeColor
        );

        if (!nextSeats[victimIdx].isBot) {
          // Pause turn and let human victim Accept (+4) or Challenge Bluff!
          const pauseSnap: GameSnapshot = {
            seats: nextSeats,
            drawPile: nextDraw,
            discardPile: nextDiscard,
            activeColor: nextColor,
            turnIdx: victimIdx,
            direction: nextDir,
            drewThisTurn: false,
            statusMsg: `${seat.name} played Wild +4!`,
            winnerIdx: null,
          };
          gameRef.current = pauseSnap;
          setGame(pauseSnap);
          setPendingPlus4({
            attackerIdx: prev.turnIdx,
            victimIdx,
            wasBluff: hadMatchingColor,
            nextColor,
          });
          AudioService.playEffect('coin');
          return;
        }

        // Bot victim decides whether to challenge
        const botChallenges =
          selectedDifficulty !== 'easy' && Math.random() < 0.3;
        if (botChallenges) {
          if (hadMatchingColor) {
            const res = drawN(nextDraw, nextDiscard, 4);
            nextSeats[prev.turnIdx].hand.push(...res.drawn);
            nextSeats[prev.turnIdx].calledUno = false;
            nextDraw = res.nextDraw;
            nextDiscard = res.nextDiscard;
            step = 1; // Bot keeps its turn!
            statusExtra = ` • ${nextSeats[victimIdx].name} caught ${seat.name}’s +4 bluff!`;
            triggerCardFlight('draw', prev.turnIdx, nSeats);
            showToast('BLUFF CAUGHT! +4');
          } else {
            const res = drawN(nextDraw, nextDiscard, 6);
            nextSeats[victimIdx].hand.push(...res.drawn);
            nextSeats[victimIdx].calledUno = false;
            nextDraw = res.nextDraw;
            nextDiscard = res.nextDiscard;
            step = 2;
            statusExtra = ` • ${nextSeats[victimIdx].name} challenged & drew +6!`;
            triggerCardFlight('draw', victimIdx, nSeats);
            showToast('CHALLENGE FAILED! +6');
          }
        } else {
          const res = drawN(nextDraw, nextDiscard, 4);
          nextSeats[victimIdx].hand.push(...res.drawn);
          nextSeats[victimIdx].calledUno = false;
          nextDraw = res.nextDraw;
          nextDiscard = res.nextDiscard;
          step = 2;
          statusExtra = ` • ${nextSeats[victimIdx].name} +4`;
          triggerCardFlight('draw', victimIdx, nSeats);
          showToast(`${nextSeats[victimIdx].name} +4 WILD!`);
        }
        AudioService.playEffect('coin');
      } else if (card.value === 'wild') {
        AudioService.playEffect('pop');
        speakCue(`Wild ${nextColor}`);
      } else {
        AudioService.playEffect('pop');
      }

      const nextTurnIdx = (prev.turnIdx + nextDir * step + nSeats * 4) % nSeats;
      const nextSnapshot: GameSnapshot = {
        seats: nextSeats,
        drawPile: nextDraw,
        discardPile: nextDiscard,
        activeColor: nextColor,
        turnIdx: nextTurnIdx,
        direction: nextDir,
        drewThisTurn: false,
        statusMsg: `${nextSeats[nextTurnIdx].name}’s turn${statusExtra}`,
        winnerIdx: null,
      };
      gameRef.current = nextSnapshot;
      setGame(nextSnapshot);

      if (
        isFriendMode &&
        playerCount > 1 &&
        !nextSeats[nextTurnIdx].isBot &&
        nextTurnIdx !== prev.turnIdx
      ) {
        setPassCurtain(true);
      }

      discardPop.value = withSequence(
        withSpring(1.18, { damping: 9, stiffness: 320 }),
        withSpring(1, { damping: 12, stiffness: 220 })
      );
    },
    [discardPop, isFriendMode, playerCount, recordGameResult, selectedDifficulty, showToast, speakCue, triggerCardFlight]
  );

  const handleDrawCard = useCallback(() => {
    const prev = gameRef.current;
    if (prev.winnerIdx !== null || prev.drewThisTurn) return;
    const nSeats = prev.seats.length;
    const nextSeats = prev.seats.map((s) => ({ ...s, hand: [...s.hand] }));
    const res = drawN(prev.drawPile, prev.discardPile, 1);
    if (res.drawn.length === 0) return;

    AudioService.playEffect('whoosh');
    triggerCardFlight('draw', prev.turnIdx, nSeats);

    const drawnCard = res.drawn[0];
    nextSeats[prev.turnIdx].hand.push(drawnCard);
    nextSeats[prev.turnIdx].calledUno = false;
    const top = res.nextDiscard[res.nextDiscard.length - 1];
    const canPlayDrawn = isCardPlayable(drawnCard, top, prev.activeColor);

    if (canPlayDrawn) {
      const nextSnap: GameSnapshot = {
        ...prev,
        seats: nextSeats,
        drawPile: res.nextDraw,
        discardPile: res.nextDiscard,
        drewThisTurn: true,
        statusMsg: `${nextSeats[prev.turnIdx].name} picked a playable card!`,
      };
      gameRef.current = nextSnap;
      setGame(nextSnap);
    } else {
      const nextTurnIdx = (prev.turnIdx + prev.direction + nSeats) % nSeats;
      const nextSnap: GameSnapshot = {
        ...prev,
        seats: nextSeats,
        drawPile: res.nextDraw,
        discardPile: res.nextDiscard,
        turnIdx: nextTurnIdx,
        drewThisTurn: false,
        statusMsg: `${nextSeats[prev.turnIdx].name} picked 1 • ${nextSeats[nextTurnIdx].name}’s turn`,
      };
      gameRef.current = nextSnap;
      setGame(nextSnap);
      if (isFriendMode && playerCount > 1 && !nextSeats[nextTurnIdx].isBot) {
        setPassCurtain(true);
      }
    }
  }, [isFriendMode, playerCount, triggerCardFlight]);

  const handlePassTurn = () => {
    const prev = gameRef.current;
    if (!prev.drewThisTurn || prev.winnerIdx !== null) return;
    const nSeats = prev.seats.length;
    const nextTurnIdx = (prev.turnIdx + prev.direction + nSeats) % nSeats;
    const nextSnap: GameSnapshot = {
      ...prev,
      turnIdx: nextTurnIdx,
      drewThisTurn: false,
      statusMsg: `${prev.seats[nextTurnIdx].name}’s turn`,
    };
    gameRef.current = nextSnap;
    setGame(nextSnap);
    if (isFriendMode && playerCount > 1 && !prev.seats[nextTurnIdx].isBot) {
      setPassCurtain(true);
    }
    AudioService.playEffect('tap');
  };

  const handleTurnTimeout = useCallback(() => {
    const prev = gameRef.current;
    if (prev.winnerIdx !== null) return;
    const nSeats = prev.seats.length;

    if (prev.drewThisTurn) {
      const nextTurnIdx = (prev.turnIdx + prev.direction + nSeats) % nSeats;
      const nextSnap: GameSnapshot = {
        ...prev,
        turnIdx: nextTurnIdx,
        drewThisTurn: false,
        statusMsg: `${prev.seats[prev.turnIdx].name} timed out • ${prev.seats[nextTurnIdx].name}’s turn`,
      };
      gameRef.current = nextSnap;
      setGame(nextSnap);
      AudioService.playEffect('whoosh');
      showToast('TIME UP! PASS');
      if (isFriendMode && playerCount > 1 && !prev.seats[nextTurnIdx].isBot) {
        setPassCurtain(true);
      }
      return;
    }

    const nextSeats = prev.seats.map((s) => ({ ...s, hand: [...s.hand] }));
    const res = drawN(prev.drawPile, prev.discardPile, 1);
    if (res.drawn.length > 0) {
      nextSeats[prev.turnIdx].hand.push(res.drawn[0]);
      nextSeats[prev.turnIdx].calledUno = false;
      triggerCardFlight('draw', prev.turnIdx, nSeats);
    }
    const nextTurnIdx = (prev.turnIdx + prev.direction + nSeats) % nSeats;
    const nextSnap: GameSnapshot = {
      ...prev,
      seats: nextSeats,
      drawPile: res.nextDraw,
      discardPile: res.nextDiscard,
      turnIdx: nextTurnIdx,
      drewThisTurn: false,
      statusMsg: `${nextSeats[prev.turnIdx].name} timed out (+1) • ${nextSeats[nextTurnIdx].name}’s turn`,
    };
    gameRef.current = nextSnap;
    setGame(nextSnap);
    AudioService.playEffect('whoosh');
    showToast('TIME UP! +1 CARD');
    if (isFriendMode && playerCount > 1 && !nextSeats[nextTurnIdx].isBot) {
      setPassCurtain(true);
    }
  }, [isFriendMode, playerCount, showToast, triggerCardFlight]);

  // 15-second per-player turn countdown
  useEffect(() => {
    if (
      overlay.visible ||
      passCurtain ||
      pendingWildCard !== null ||
      pendingPlus4 !== null ||
      dealingBanner ||
      game.winnerIdx !== null
    ) {
      return;
    }

    const iv = setInterval(() => {
      setTurnSecondsLeft((prev) => {
        if (prev <= 1) {
          handleTurnTimeout();
          return 15;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(iv);
  }, [
    dealingBanner,
    game.winnerIdx,
    handleTurnTimeout,
    overlay.visible,
    passCurtain,
    pendingPlus4,
    pendingWildCard,
  ]);

  useEffect(() => {
    if (
      overlay.visible ||
      passCurtain ||
      pendingWildCard ||
      pendingPlus4 ||
      dealingBanner ||
      game.winnerIdx !== null
    ) {
      return;
    }
    const currentSeat = game.seats[game.turnIdx];
    if (!currentSeat?.isBot) return;

    // Natural, varied bot thinking delay:
    // ~25% near-immediate (350–650ms), ~45% medium (1000–2000ms), ~30% longer (2000–3000ms)
    const roll = Math.random();
    const botDelayMs =
      game.drewThisTurn || roll < 0.25
        ? 350 + Math.floor(Math.random() * 300)
        : roll < 0.7
          ? 1000 + Math.floor(Math.random() * 1000)
          : 2000 + Math.floor(Math.random() * 1000);

    botTimerRef.current = setTimeout(() => {
      const top = game.discardPile[game.discardPile.length - 1];
      const nSeats = game.seats.length;
      const nextSeatIdx = (game.turnIdx + game.direction + nSeats) % nSeats;
      const chosen = pickBotCard(
        currentSeat.hand,
        top,
        game.activeColor,
        selectedDifficulty,
        game.seats[nextSeatIdx]?.hand.length ?? 7
      );
      if (chosen) {
        const wildCol = chosen.color === 'wild' ? pickBotColor(currentSeat.hand) : undefined;
        commitPlayCard(chosen, wildCol);
      } else if (!game.drewThisTurn) {
        handleDrawCard();
      } else {
        handlePassTurn();
      }
    }, botDelayMs);

    return () => {
      if (botTimerRef.current) clearTimeout(botTimerRef.current);
    };
  }, [
    commitPlayCard,
    dealingBanner,
    game.activeColor,
    game.discardPile,
    game.drewThisTurn,
    game.seats,
    game.turnIdx,
    game.winnerIdx,
    handleDrawCard,
    overlay.visible,
    passCurtain,
    pendingWildCard,
    pendingPlus4,
    selectedDifficulty,
  ]);

  const currentSeat = game.seats[game.turnIdx];
  const topDiscard = game.discardPile[game.discardPile.length - 1];
  const prevDiscard =
    game.discardPile.length > 1 ? game.discardPile[game.discardPile.length - 2] : null;
  const viewingSeat = isFriendMode ? currentSeat : game.seats[0];
  const isViewingTurn = viewingSeat.id === currentSeat.id && !currentSeat.isBot;
  const hasPlayableCard =
    isViewingTurn &&
    viewingSeat.hand.some((c) => isCardPlayable(c, topDiscard, game.activeColor));
  const mustDrawCard = isViewingTurn && !game.drewThisTurn && !hasPlayableCard;

  // Voiceover + audio cue when the player has no match and needs to draw from the deck
  const prevMustDrawRef = useRef(false);
  useEffect(() => {
    const shouldPrompt =
      mustDrawCard && !overlay.visible && !passCurtain && !dealingBanner && game.winnerIdx === null;
    if (shouldPrompt && !prevMustDrawRef.current) {
      AudioService.playEffect('whoosh');
      speakCue('Pick a card');
    }
    prevMustDrawRef.current = shouldPrompt;
  }, [dealingBanner, game.winnerIdx, mustDrawCard, overlay.visible, passCurtain, speakCue]);

  const deckPulse = useSharedValue(1);
  useEffect(() => {
    if (mustDrawCard) {
      deckPulse.value = withRepeat(
        withSequence(
          withTiming(1.08, { duration: 480, easing: Easing.inOut(Easing.sin) }),
          withTiming(1, { duration: 480, easing: Easing.inOut(Easing.sin) })
        ),
        -1,
        true
      );
    } else {
      deckPulse.value = withTiming(1, { duration: 150 });
    }
  }, [deckPulse, mustDrawCard]);

  const deckPulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: deckPulse.value }],
  }));

  const opponentSeats = game.seats.filter((s) => s.id !== viewingSeat.id);
  const westOpp =
    opponentSeats.length === 2
      ? opponentSeats[0]
      : opponentSeats.length >= 3
        ? opponentSeats[0]
        : null;
  const northOpp =
    opponentSeats.length === 1
      ? opponentSeats[0]
      : opponentSeats.length >= 3
        ? opponentSeats[1]
        : null;
  const eastOpp =
    opponentSeats.length === 2
      ? opponentSeats[1]
      : opponentSeats.length >= 3
        ? opponentSeats[2]
        : null;

  const mins = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const secs = String(elapsedSec % 60).padStart(2, '0');

  const renderOppAvatar = (seat: Seat | null, side: 'north' | 'west' | 'east') => {
    if (!seat) return null;
    const active = seat.id === currentSeat.id && game.winnerIdx === null;
    const fanCount = Math.min(6, seat.hand.length);
    return (
      <View style={[styles.oppContainer, side === 'north' && styles.oppNorthRow]}>
        <View style={[styles.avatarTile, active && styles.avatarActive]}>
          <Text style={styles.avatarEmoji}>{seat.avatar}</Text>
          <Text style={styles.avatarName}>
            {seat.name} ({seat.hand.length})
          </Text>
          {seat.hand.length === 1 ? <Text style={styles.unoMiniBadge}>UNO!</Text> : null}
        </View>

        <View
          style={[
            styles.oppFan,
            side === 'west' && { transform: [{ rotate: '90deg' }], marginLeft: 8 },
            side === 'east' && { transform: [{ rotate: '-90deg' }], marginRight: 8 },
          ]}
        >
          {Array.from({ length: fanCount }).map((_, idx) => (
            <View
              key={idx}
              style={{
                marginLeft: idx === 0 ? 0 : -15,
                transform: [{ rotate: `${(idx - (fanCount - 1) / 2) * 7}deg` }],
              }}
            >
              <UnoCardView faceDown width={24} height={35} />
            </View>
          ))}
        </View>
      </View>
    );
  };

  const tableW = Math.min(width - 28, 760);
  const tableH = Math.max(210, height - 36);

  return (
    <LinearGradient colors={['#3E2723', '#271815', '#1B110E']} style={styles.roomBg}>
      <SafeAreaView style={styles.safeArea}>
        {/* Large Cozy Round Green Felt Table */}
        <LinearGradient
          colors={['#689F38', '#558B2F', '#33691E']}
          style={[styles.roundTable, { width: tableW, height: tableH }, Shadows.floating]}
        >
          {/* Inner Felt Ring */}
          <View style={styles.innerFeltRing} />

          {/* Top Bar: Timer + 1P/2P/3P/4P + Settings */}
          <View style={styles.topHudRow}>
            <View style={styles.topLeftHud}>
              <View style={styles.timerPill}>
                <Ionicons name="time" size={14} color="#FACC15" />
                <Text style={styles.timerText}>
                  {mins}:{secs}
                </Text>
              </View>
              <View
                style={[
                  styles.turnTimerPill,
                  turnSecondsLeft <= 5 && styles.turnTimerUrgent,
                ]}
              >
                <Ionicons
                  name="hourglass"
                  size={12}
                  color={turnSecondsLeft <= 5 ? '#FFFFFF' : '#FACC15'}
                />
                <Text
                  style={[
                    styles.turnTimerText,
                    turnSecondsLeft <= 5 && styles.turnTimerTextUrgent,
                  ]}
                >
                  {currentSeat.name}: {turnSecondsLeft}s
                </Text>
              </View>
            </View>

            <View style={styles.countBar}>
              {([1, 2, 3, 4] as PlayerCount[]).map((cnt) => {
                const active = playerCount === cnt;
                return (
                  <Pressable
                    key={cnt}
                    onPress={() => {
                      AudioService.playEffect('tap');
                      startNewGame(cnt, false);
                    }}
                    style={[styles.countPill, active && styles.countPillActive]}
                  >
                    <Text style={[styles.countText, active && styles.countTextActive]}>
                      {cnt}P
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.topRightBtns}>
              <Pressable onPress={() => startNewGame(playerCount, false)} style={styles.gearBtn}>
                <Ionicons name="refresh" size={16} color="#FFFFFF" />
              </Pressable>
              <Pressable
                onPress={() => setOverlay({ visible: true, mode: 'paused' })}
                style={styles.gearBtn}
              >
                <Ionicons name="settings" size={16} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>

          {/* North Opponent (Opposite) */}
          <View style={styles.northSlot}>{renderOppAvatar(northOpp, 'north')}</View>

          {/* West Opponent (Left) */}
          <View style={styles.westSlot}>{renderOppAvatar(westOpp, 'west')}</View>

          {/* East Opponent (Right) */}
          <View style={styles.eastSlot}>{renderOppAvatar(eastOpp, 'east')}</View>

          {/* Top-Left 3D Draw Deck */}
          <Pressable
            onPress={() => isViewingTurn && !game.drewThisTurn && handleDrawCard()}
            style={styles.drawDeckAnchor}
          >
            {mustDrawCard ? (
              <View style={styles.pickSuggestPill}>
                <Text style={styles.pickSuggestText}>NO MATCH • PICK</Text>
              </View>
            ) : null}
            {isViewingTurn && !game.drewThisTurn ? (
              <View style={styles.pickIndicator}>
                <Ionicons name="caret-down" size={18} color="#FACC15" />
              </View>
            ) : null}
            <Animated.View
              style={[
                styles.deckStackWrap,
                mustDrawCard && styles.deckSuggestGlow,
                deckPulseStyle,
              ]}
            >
              <View style={[styles.deckShadowCard, { top: 4, left: 4 }]}>
                <UnoCardView faceDown width={56} height={82} />
              </View>
              <View style={[styles.deckShadowCard, { top: 2, left: 2 }]}>
                <UnoCardView faceDown width={56} height={82} />
              </View>
              <UnoCardView faceDown width={56} height={82} />
            </Animated.View>
            <Text style={styles.deckCountText}>DECK ({game.drawPile.length})</Text>
          </Pressable>

          {/* Dead-Center Discard Pile + Glowing Curved Directional Arrows */}
          <View pointerEvents="none" style={styles.centerDiscardArea}>
            <Animated.View style={[styles.orbitArrows, ringAnimStyle]}>
              <Svg width={170} height={170} viewBox="0 0 170 170">
                <Path
                  d="M 38 45 A 62 62 0 0 1 132 45"
                  fill="none"
                  stroke={UNO_HEX[game.activeColor]}
                  strokeWidth={6}
                  strokeLinecap="round"
                  opacity={0.78}
                />
                <Polygon
                  points="132,37 142,48 126,51"
                  fill={UNO_HEX[game.activeColor]}
                />
                <Path
                  d="M 132 125 A 62 62 0 0 1 38 125"
                  fill="none"
                  stroke={UNO_HEX[game.activeColor]}
                  strokeWidth={6}
                  strokeLinecap="round"
                  opacity={0.78}
                />
                <Polygon
                  points="38,133 28,122 44,119"
                  fill={UNO_HEX[game.activeColor]}
                />
              </Svg>
            </Animated.View>

            {prevDiscard ? (
              <View style={styles.prevDiscardCard}>
                <UnoCardView card={prevDiscard} width={64} height={94} />
              </View>
            ) : null}

            <Animated.View style={discardAnimStyle}>
              <UnoCardView card={topDiscard} width={68} height={100} />
            </Animated.View>

            <View
              style={[
                styles.activeColorPill,
                { backgroundColor: UNO_HEX[game.activeColor] },
              ]}
            >
              <Text style={styles.activeColorText}>
                {game.activeColor.toUpperCase()}
              </Text>
            </View>

            {actionToast ? (
              <Animated.View style={[styles.actionToast, toastAnimStyle]}>
                <Text style={styles.actionToastText}>{actionToast}</Text>
              </Animated.View>
            ) : null}
          </View>

          {/* Flying Card Animation Layer */}
          <Animated.View pointerEvents="none" style={[styles.flyLayer, flyAnimStyle]}>
            <UnoCardView
              faceDown={flyCard.faceDown}
              card={flyCard.card}
              width={56}
              height={82}
            />
          </Animated.View>

          {dealingBanner ? (
            <View pointerEvents="none" style={styles.dealPill}>
              <Text style={styles.dealText}>DISTRIBUTING CARDS...</Text>
            </View>
          ) : null}

          {/* Bottom-Left Player Avatar + Sort Hand */}
          <View style={styles.southAvatarSlot}>
            <View style={[styles.avatarTile, isViewingTurn && styles.avatarActive]}>
              <Text style={styles.avatarEmoji}>{viewingSeat.avatar}</Text>
              <Text style={styles.avatarName}>{viewingSeat.name}</Text>
            </View>
            <Pressable
              onPress={() => {
                AudioService.playEffect('tap');
                const nextSeats = game.seats.map((s) =>
                  s.id === viewingSeat.id ? { ...s, hand: sortUnoHand(s.hand) } : s
                );
                const nextSnap = { ...game, seats: nextSeats };
                gameRef.current = nextSnap;
                setGame(nextSnap);
              }}
              style={styles.sortHandBtn}
            >
              <Ionicons name="swap-vertical" size={12} color="#FACC15" />
              <Text style={styles.sortHandText}>Sort</Text>
            </Pressable>
          </View>

          {/* Bottom-Center Fanned Swipeable Hand */}
          <View style={styles.southHandSlot}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.handScroll}
            >
              {viewingSeat.hand.map((card, idx) => {
                const playable =
                  isViewingTurn && isCardPlayable(card, topDiscard, game.activeColor);
                const mid = (viewingSeat.hand.length - 1) / 2;
                const tiltDeg = (idx - mid) * 2.5;
                return (
                  <SwipeableHandCard
                    key={card.id}
                    card={card}
                    playable={playable}
                    tiltDeg={tiltDeg}
                    overlap={idx > 0}
                    onPlay={(c) => {
                      if (c.color === 'wild') {
                        AudioService.playEffect('tap');
                        setPendingWildCard(c);
                      } else {
                        commitPlayCard(c);
                      }
                    }}
                  />
                );
              })}
            </ScrollView>
          </View>

          {/* Bottom-Right 3D Red Dome CALL UNO Button (Never Overlapped!) */}
          <View style={styles.unoDomeSlot}>
            {isViewingTurn && game.drewThisTurn ? (
              <Pressable onPress={handlePassTurn} style={[styles.passMiniBtn, Shadows.button]}>
                <Text style={styles.passMiniText}>PASS</Text>
              </Pressable>
            ) : null}

            <Pressable
              onPress={() => {
                if (!isViewingTurn || viewingSeat.hand.length > 2 || viewingSeat.calledUno) {
                  return;
                }
                AudioService.playEffect('success');
                speakCue('Uno!');
                showToast('UNO!!');
                const nextSeats = game.seats.map((s, i) =>
                  i === game.turnIdx ? { ...s, calledUno: true } : s
                );
                const nextSnap = {
                  ...game,
                  seats: nextSeats,
                  statusMsg: `${viewingSeat.name} shouted UNO!`,
                };
                gameRef.current = nextSnap;
                setGame(nextSnap);
              }}
              style={[
                styles.unoDomeBase,
                isViewingTurn && viewingSeat.hand.length <= 2 && !viewingSeat.calledUno
                  ? styles.unoDomeReady
                  : styles.unoDomeDim,
                Shadows.floating,
              ]}
            >
              <LinearGradient
                colors={['#EF4444', '#DC2626', '#991B1B']}
                style={styles.unoDomeTop}
              >
                <Text style={styles.unoDomeSmall}>CALL</Text>
                <Text style={styles.unoDomeBig}>UNO</Text>
              </LinearGradient>
            </Pressable>
          </View>

          <ConfettiBurst active={showConfetti} />
        </LinearGradient>

        {/* Wild Color Picker Modal */}
        <Modal visible={pendingWildCard !== null} transparent animationType="fade">
          <View style={styles.modalBackdrop}>
            <View style={[styles.wildCardModal, Shadows.floating]}>
              <Text style={styles.wildTitle}>Choose Active Color</Text>
              <View style={styles.wildGrid}>
                {UNO_COLORS.map((col) => (
                  <Pressable
                    key={col}
                    onPress={() => {
                      const c = pendingWildCard;
                      setPendingWildCard(null);
                      if (c) commitPlayCard(c, col);
                    }}
                    style={[styles.wildColorBtn, { backgroundColor: UNO_HEX[col] }]}
                  >
                    <Text style={styles.wildColorLabel}>{col.toUpperCase()}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
        </Modal>

        {/* Wild +4 Challenge Modal */}
        <Modal visible={pendingPlus4 !== null} transparent animationType="fade">
          <View style={styles.modalBackdrop}>
            <View style={[styles.wildCardModal, Shadows.floating]}>
              <Text style={styles.wildTitle}>Wild +4 Played!</Text>
              <Text style={styles.plus4Sub}>
                {pendingPlus4
                  ? `${game.seats[pendingPlus4.attackerIdx].name} played Wild +4 (${pendingPlus4.nextColor.toUpperCase()}). Accept +4 cards or challenge if they had a matching color!`
                  : ''}
              </Text>
              <View style={styles.plus4Btns}>
                <Pressable
                  onPress={() => {
                    if (!pendingPlus4) return;
                    const p4 = pendingPlus4;
                    setPendingPlus4(null);
                    const prev = gameRef.current;
                    const nSeats = prev.seats.length;
                    const nextSeats = prev.seats.map((s) => ({ ...s, hand: [...s.hand] }));
                    const res = drawN(prev.drawPile, prev.discardPile, 4);
                    nextSeats[p4.victimIdx].hand.push(...res.drawn);
                    nextSeats[p4.victimIdx].calledUno = false;
                    const nextTurn = (p4.victimIdx + prev.direction + nSeats) % nSeats;
                    const nextSnap: GameSnapshot = {
                      ...prev,
                      seats: nextSeats,
                      drawPile: res.nextDraw,
                      discardPile: res.nextDiscard,
                      turnIdx: nextTurn,
                      statusMsg: `${nextSeats[p4.victimIdx].name} accepted +4 • ${nextSeats[nextTurn].name}’s turn`,
                    };
                    gameRef.current = nextSnap;
                    setGame(nextSnap);
                    triggerCardFlight('draw', p4.victimIdx, nSeats);
                    showToast('+4 ACCEPTED!');
                    AudioService.playEffect('whoosh');
                  }}
                  style={[styles.plus4Btn, { backgroundColor: Colors.electricBlue }]}
                >
                  <Text style={styles.wildColorLabel}>ACCEPT (+4)</Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    if (!pendingPlus4) return;
                    const p4 = pendingPlus4;
                    setPendingPlus4(null);
                    const prev = gameRef.current;
                    const nSeats = prev.seats.length;
                    const nextSeats = prev.seats.map((s) => ({ ...s, hand: [...s.hand] }));

                    if (p4.wasBluff) {
                      const res = drawN(prev.drawPile, prev.discardPile, 4);
                      nextSeats[p4.attackerIdx].hand.push(...res.drawn);
                      nextSeats[p4.attackerIdx].calledUno = false;
                      const nextSnap: GameSnapshot = {
                        ...prev,
                        seats: nextSeats,
                        drawPile: res.nextDraw,
                        discardPile: res.nextDiscard,
                        turnIdx: p4.victimIdx,
                        statusMsg: `Bluff caught! ${nextSeats[p4.attackerIdx].name} drew +4!`,
                      };
                      gameRef.current = nextSnap;
                      setGame(nextSnap);
                      triggerCardFlight('draw', p4.attackerIdx, nSeats);
                      showToast('BLUFF CAUGHT! +4');
                      AudioService.playEffect('victory');
                    } else {
                      const res = drawN(prev.drawPile, prev.discardPile, 6);
                      nextSeats[p4.victimIdx].hand.push(...res.drawn);
                      nextSeats[p4.victimIdx].calledUno = false;
                      const nextTurn = (p4.victimIdx + prev.direction + nSeats) % nSeats;
                      const nextSnap: GameSnapshot = {
                        ...prev,
                        seats: nextSeats,
                        drawPile: res.nextDraw,
                        discardPile: res.nextDiscard,
                        turnIdx: nextTurn,
                        statusMsg: `Legal +4! ${nextSeats[p4.victimIdx].name} drew +6!`,
                      };
                      gameRef.current = nextSnap;
                      setGame(nextSnap);
                      triggerCardFlight('draw', p4.victimIdx, nSeats);
                      showToast('NO BLUFF! +6');
                      AudioService.playEffect('gameover');
                    }
                  }}
                  style={[styles.plus4Btn, { backgroundColor: '#DC2626' }]}
                >
                  <Text style={styles.wildColorLabel}>CHALLENGE!</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>

        {/* Pass & Play Privacy Curtain */}
        <Modal visible={passCurtain} transparent animationType="fade">
          <Pressable style={styles.curtainBackdrop} onPress={() => setPassCurtain(false)}>
            <View style={[styles.curtainCard, Shadows.floating]}>
              <Ionicons name="eye-off" size={36} color={Colors.electricBlue} />
              <Text style={styles.curtainTitle}>Pass to {currentSeat.name}</Text>
              <Text style={styles.curtainSub}>Tap anywhere to reveal hand</Text>
            </View>
          </Pressable>
        </Modal>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          showDifficulty
          title={overlay.title ?? (overlay.mode === 'intro' ? 'UNO Classic' : 'Game Paused')}
          subtitle={
            overlay.subtitle ??
            (overlay.mode === 'intro'
              ? 'Cozy UNO Table! Choose 1P, 2P, 3P, or 4P. Swipe cards up onto the center pile, tap the top-left Deck to pick, and hit CALL UNO when down to 1–2 cards!'
              : 'Ready to jump back into the UNO table?')
          }
          coinsEarned={overlay.coinsEarned}
          stars={overlay.mode === 'victory' ? 3 : undefined}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Deal Cards'
              : overlay.mode === 'paused'
                ? 'Resume'
                : 'Play Again'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro') {
              setOverlay((o) => ({ ...o, visible: false }));
              triggerDealSequence(gameRef.current.seats.length);
            } else if (overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
            } else {
              startNewGame(playerCount, false);
            }
          }}
          secondaryLabel={overlay.mode === 'paused' ? 'New Deal' : undefined}
          onSecondary={overlay.mode === 'paused' ? () => startNewGame(playerCount, false) : undefined}
          tertiaryLabel={overlay.mode !== 'intro' ? 'Back to Hub' : undefined}
          onTertiary={overlay.mode !== 'intro' ? () => router.back() : undefined}
        />
      </SafeAreaView>
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  roomBg: { flex: 1 },
  safeArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundTable: {
    borderRadius: 999,
    borderWidth: 9,
    borderColor: '#4E342E',
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  innerFeltRing: {
    position: 'absolute',
    top: 16,
    left: 24,
    right: 24,
    bottom: 16,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  topHudRow: {
    position: 'absolute',
    top: 6,
    left: 22,
    right: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 40,
  },
  topLeftHud: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  timerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  turnTimerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
    borderWidth: 1,
    borderColor: 'rgba(250, 204, 21, 0.45)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  turnTimerUrgent: {
    backgroundColor: '#DC2626',
    borderColor: '#FFFFFF',
  },
  turnTimerText: {
    ...Typography.badge,
    color: '#FACC15',
    fontSize: 11,
  },
  turnTimerTextUrgent: {
    color: '#FFFFFF',
  },
  timerText: {
    ...Typography.badge,
    color: '#FACC15',
    fontSize: 12,
  },
  countBar: {
    flexDirection: 'row',
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    borderRadius: Radii.pill,
    padding: 3,
    gap: 4,
  },
  countPill: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  countPillActive: {
    backgroundColor: '#DC2626',
  },
  countText: {
    ...Typography.badge,
    fontSize: 11,
    color: '#CBD5E1',
  },
  countTextActive: {
    color: '#FFFFFF',
  },
  topRightBtns: {
    flexDirection: 'row',
    gap: 6,
  },
  gearBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  northSlot: {
    position: 'absolute',
    top: 32,
    alignSelf: 'center',
    zIndex: 25,
  },
  westSlot: {
    position: 'absolute',
    left: 16,
    top: '34%',
    zIndex: 25,
  },
  eastSlot: {
    position: 'absolute',
    right: 16,
    top: '34%',
    zIndex: 25,
  },
  oppContainer: {
    alignItems: 'center',
    gap: 4,
  },
  oppNorthRow: {
    flexDirection: 'row',
    gap: 10,
  },
  avatarTile: {
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderRadius: Radii.md,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderWidth: 2.5,
    borderColor: 'rgba(255,255,255,0.4)',
    alignItems: 'center',
    minWidth: 58,
  },
  avatarActive: {
    borderColor: '#FACC15',
    backgroundColor: '#1E293B',
  },
  avatarEmoji: {
    fontSize: 18,
  },
  avatarName: {
    ...Typography.badge,
    fontSize: 9,
    color: '#FFFFFF',
  },
  unoMiniBadge: {
    ...Typography.badge,
    fontSize: 8,
    color: '#FACC15',
  },
  oppFan: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 36,
  },
  drawDeckAnchor: {
    position: 'absolute',
    left: '22%',
    top: '26%',
    alignItems: 'center',
    zIndex: 35,
  },
  pickIndicator: {
    marginBottom: -4,
  },
  pickSuggestPill: {
    backgroundColor: '#FACC15',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radii.pill,
    marginBottom: 2,
    borderWidth: 1,
    borderColor: '#0F172A',
  },
  pickSuggestText: {
    ...Typography.badge,
    color: '#0F172A',
    fontSize: 8.5,
    letterSpacing: 0.4,
  },
  deckSuggestGlow: {
    borderRadius: 10,
    shadowColor: '#FACC15',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.95,
    shadowRadius: 10,
    elevation: 10,
  },
  deckStackWrap: {
    width: 60,
    height: 86,
    position: 'relative',
  },
  deckShadowCard: {
    position: 'absolute',
  },
  deckCountText: {
    ...Typography.badge,
    color: '#FEF08A',
    fontSize: 9,
    marginTop: 4,
  },
  centerDiscardArea: {
    position: 'absolute',
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
  },
  orbitArrows: {
    position: 'absolute',
  },
  prevDiscardCard: {
    position: 'absolute',
    transform: [{ rotate: '-12deg' }, { translateX: -5 }],
    opacity: 0.82,
  },
  flyLayer: {
    position: 'absolute',
    alignSelf: 'center',
    zIndex: 45,
  },
  actionToast: {
    position: 'absolute',
    top: -32,
    backgroundColor: '#0F172A',
    borderWidth: 2,
    borderColor: '#FACC15',
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  actionToastText: {
    ...Typography.badge,
    color: '#FACC15',
    fontSize: 12,
  },
  activeColorPill: {
    position: 'absolute',
    bottom: -24,
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: Radii.pill,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  activeColorText: {
    ...Typography.badge,
    color: '#FFFFFF',
    fontSize: 9.5,
    letterSpacing: 0.7,
  },
  sortHandBtn: {
    marginTop: 5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
    borderWidth: 1,
    borderColor: 'rgba(250, 204, 21, 0.5)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  sortHandText: {
    ...Typography.badge,
    color: '#FACC15',
    fontSize: 10,
  },
  dealPill: {
    position: 'absolute',
    top: 44,
    backgroundColor: '#FACC15',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: Radii.pill,
    zIndex: 55,
  },
  dealText: {
    ...Typography.badge,
    color: '#0F172A',
    fontSize: 10,
  },
  southAvatarSlot: {
    position: 'absolute',
    left: 26,
    bottom: 14,
    zIndex: 40,
  },
  southHandSlot: {
    position: 'absolute',
    bottom: 4,
    left: 100,
    right: 112,
    height: 104,
    alignItems: 'center',
    justifyContent: 'flex-end',
    zIndex: 35,
  },
  handScroll: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    alignItems: 'flex-end',
  },
  handCardWrap: {
    marginTop: 4,
  },
  handCardOverlap: {
    marginLeft: -14,
  },
  unoDomeSlot: {
    position: 'absolute',
    right: 20,
    bottom: 12,
    alignItems: 'center',
    gap: 6,
    zIndex: 60,
    elevation: 20,
  },
  unoDomeBase: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#E2E8F0',
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unoDomeReady: {
    borderWidth: 2.5,
    borderColor: '#FACC15',
  },
  unoDomeDim: {
    opacity: 0.72,
  },
  unoDomeTop: {
    width: '100%',
    height: '100%',
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unoDomeSmall: {
    ...Typography.badge,
    color: '#FFFFFF',
    fontSize: 9,
    lineHeight: 10,
  },
  unoDomeBig: {
    ...Typography.badge,
    color: '#FACC15',
    fontSize: 15,
    lineHeight: 17,
  },
  passMiniBtn: {
    backgroundColor: Colors.surface,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  passMiniText: {
    ...Typography.badge,
    color: Colors.textPrimary,
    fontSize: 11,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  wildCardModal: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    padding: Spacing.lg,
    alignItems: 'center',
    gap: Spacing.md,
  },
  wildTitle: {
    ...Typography.cardTitle,
    color: Colors.textPrimary,
    fontSize: 18,
  },
  wildGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'center',
  },
  wildColorBtn: {
    width: 124,
    paddingVertical: 14,
    borderRadius: Radii.lg,
    alignItems: 'center',
  },
  wildColorLabel: {
    ...Typography.badge,
    color: '#FFFFFF',
    fontSize: 13,
  },
  plus4Sub: {
    ...Typography.caption,
    color: Colors.textSecondary,
    textAlign: 'center',
    fontSize: 13,
  },
  plus4Btns: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  plus4Btn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: Radii.lg,
    alignItems: 'center',
  },
  curtainBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  curtainCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.sm,
  },
  curtainTitle: {
    ...Typography.cardTitle,
    color: Colors.textPrimary,
    fontSize: 20,
    textAlign: 'center',
  },
  curtainSub: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
});
