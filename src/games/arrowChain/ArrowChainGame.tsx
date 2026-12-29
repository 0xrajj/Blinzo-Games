import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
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
import { Ionicons } from '@expo/vector-icons';
import { UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { useTimeoutRegistry } from '@/hooks/useTimeoutRegistry';
import { AudioService } from '@/services/audio/audioService';
import { Colors, DarkColors, Radii, Spacing, Typography } from '@/theme';
import {
  ArrowChainLevel,
  ChainCell,
  ChainDir,
  DIR_DELTA,
  findBestChainStart,
  getArrowChainLevel,
  TOTAL_ARROW_CHAIN_LEVELS,
} from './levels';

const DIR_ICON: Record<ChainDir, 'arrow-up' | 'arrow-forward' | 'arrow-down' | 'arrow-back'> = {
  up: 'arrow-up',
  right: 'arrow-forward',
  down: 'arrow-down',
  left: 'arrow-back',
};

const TILE_LIP_MAP: Record<string, string> = {
  '#0EA5E9': '#0369A1',
  '#10B981': '#047857',
  '#F59E0B': '#B45309',
  '#F43F5E': '#BE123C',
  '#06B6D4': '#0E7490',
  '#F97316': '#C2410C',
  '#3B82F6': '#1D4ED8',
  '#14B8A6': '#0F766E',
  '#FACC15': '#B45309',
  '#64748B': '#334155',
};

const SCALE_NOTES = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0];
let sharedWebCtx: AudioContext | null = null;
let lastToneAt = 0;

function playChainTone(chainIdx: number, isGold: boolean) {
  const nowMs = Date.now();
  if (nowMs - lastToneAt < 50) return;
  lastToneAt = nowMs;

  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try {
      if (!sharedWebCtx) {
        const Ctor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (Ctor) sharedWebCtx = new Ctor();
      }
      const ctx = sharedWebCtx;
      if (ctx) {
        if (ctx.state === 'suspended') void ctx.resume();
        const now = ctx.currentTime;
        const base = SCALE_NOTES[chainIdx % SCALE_NOTES.length];
        const freq = isGold ? base * 1.5 : base;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = isGold ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, now);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.15, now + 0.06);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.1, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.13);
        return;
      }
    } catch {
      // Fallback below
    }
  }
  AudioService.playEffect(isGold ? 'coin' : 'pop');
}

interface FlyingArrow {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  dir: ChainDir;
  color: string;
  isGold: boolean;
  hitIds: Set<string>;
}

interface BlastShard {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  length: number;
  color: string;
  life: number;
}

interface BlastFlash {
  id: number;
  x: number;
  y: number;
  size: number;
  color: string;
  life: number;
}

interface ArrowTileProps {
  cell: ChainCell;
  cellPx: number;
  isHint: boolean;
  disabled: boolean;
  dirNudge: Animated.Value;
  onPress: (cell: ChainCell) => void;
}

/**
 * Glossy 3D machined keycap tile with zero-lag directional nudge:
 * binds to 1 of 4 shared native-driver Animated.Values (up/right/down/left)
 * so all 144 arrows gently nudge in their own direction using ONLY 4 animations!
 */
const ArrowTile: React.FC<ArrowTileProps> = React.memo(
  ({ cell, cellPx, isHint, disabled, dirNudge, onPress }) => {
    const pad = cellPx < 36 ? 1.5 : 2;
    const tileW = cellPx - pad * 2;
    const isBlocker = cell.kind === 'blocker';
    const isGold = cell.kind === 'gold';
    const radius = Math.max(6, Math.floor(tileW * 0.22));
    const faceColor = isBlocker ? '#475569' : isGold ? '#F59E0B' : cell.color;
    const lipColor = isBlocker
      ? '#1E293B'
      : isGold
        ? '#92400E'
        : TILE_LIP_MAP[cell.color] ?? 'rgba(0,0,0,0.3)';
    const fontSize = Math.max(14, Math.floor(tileW * 0.56));

    const arrowScale = dirNudge.interpolate({
      inputRange: [-2.4, 3.6],
      outputRange: [0.94, 1.14],
    });
    const arrowOpacity = dirNudge.interpolate({
      inputRange: [-2.4, 3.6],
      outputRange: [0.82, 1.0],
    });
    const arrowTransform = isBlocker
      ? undefined
      : cell.dir === 'right'
        ? [{ translateX: dirNudge }, { scale: arrowScale }]
        : cell.dir === 'left'
          ? [{ translateX: Animated.multiply(dirNudge, -1) }, { scale: arrowScale }]
          : cell.dir === 'down'
            ? [{ translateY: dirNudge }, { scale: arrowScale }]
            : [{ translateY: Animated.multiply(dirNudge, -1) }, { scale: arrowScale }];

    return (
      <Pressable
        disabled={isBlocker || disabled}
        onPress={() => onPress(cell)}
        style={{
          position: 'absolute',
          left: cell.c * cellPx + pad,
          top: cell.r * cellPx + pad,
          width: tileW,
          height: tileW,
          borderRadius: radius,
          backgroundColor: faceColor,
          borderTopWidth: isHint ? 2.5 : 2.2,
          borderLeftWidth: isHint ? 2.5 : 1.4,
          borderRightWidth: isHint ? 2.5 : 1.4,
          borderBottomWidth: tileW < 34 ? 3.5 : 4.8,
          borderTopColor: isHint ? '#FEF08A' : isGold ? '#FFFBEB' : 'rgba(255,255,255,0.68)',
          borderLeftColor: isHint ? '#FEF08A' : isGold ? '#FDE047' : 'rgba(255,255,255,0.28)',
          borderRightColor: isHint ? '#FEF08A' : isGold ? '#FDE047' : 'rgba(255,255,255,0.28)',
          borderBottomColor: isHint ? '#D97706' : lipColor,
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          zIndex: isHint ? 10 : 1,
        }}
      >
        {/* Crisp glossy top glass reflection band */}
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 2,
            left: 3,
            right: 3,
            height: '40%',
            borderRadius: Math.max(4, radius - 2),
            backgroundColor: isGold ? 'rgba(255,255,255,0.38)' : 'rgba(255,255,255,0.26)',
          }}
        />
        {/* Subtle crisp bottom inner rim highlight for jewel-like finish */}
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            bottom: 1.5,
            left: 5,
            right: 5,
            height: 2,
            borderRadius: 1,
            backgroundColor: 'rgba(255,255,255,0.18)',
          }}
        />
        <Animated.View
          style={
            arrowTransform
              ? { transform: arrowTransform, opacity: arrowOpacity }
              : undefined
          }
        >
          <Ionicons
            name={isBlocker ? 'shield' : DIR_ICON[cell.dir]}
            size={fontSize}
            color={isBlocker ? '#CBD5E1' : isGold ? '#FFFBEB' : '#FFFFFF'}
            style={{
              textShadowColor: isBlocker ? 'rgba(0,0,0,0.4)' : 'rgba(0,0,0,0.28)',
              textShadowOffset: { width: 0, height: 1.5 },
              textShadowRadius: 2,
            }}
          />
        </Animated.View>
        {!isBlocker && cell.hp > 1 && (
          <Text
            style={[
              styles.hpCorner,
              cell.hp >= 3 ? { backgroundColor: '#DC2626' } : null,
            ]}
          >
            {cell.hp}
          </Text>
        )}
        {isGold && <Text style={styles.starCorner}>★</Text>}
      </Pressable>
    );
  }
);

interface ArrowBoardProps {
  remaining: ChainCell[];
  cellPx: number;
  hintId: string | null;
  disabled: boolean;
  nudgeH: Animated.Value;
  nudgeV: Animated.Value;
  onPress: (cell: ChainCell) => void;
}

/**
 * Isolated memoized board — NEVER re-renders when the FX overlay animates!
 */
const ArrowBoard: React.FC<ArrowBoardProps> = React.memo(
  ({ remaining, cellPx, hintId, disabled, nudgeH, nudgeV, onPress }) => (
    <>
      {remaining.map((cell) => (
        <ArrowTile
          key={cell.id}
          cell={cell}
          cellPx={cellPx}
          isHint={hintId === cell.id}
          disabled={disabled}
          dirNudge={cell.dir === 'left' || cell.dir === 'right' ? nudgeH : nudgeV}
          onPress={onPress}
        />
      ))}
    </>
  )
);

interface FxOverlayProps {
  cellPx: number;
  exactBoardPx: number;
  flyingRef: React.MutableRefObject<FlyingArrow[]>;
  shardsRef: React.MutableRefObject<BlastShard[]>;
  flashesRef: React.MutableRefObject<BlastFlash[]>;
  fxTick: number;
}

/**
 * Isolated VFX layer — only this lightweight overlay updates during chain reactions.
 * Uses GPU-composited translateX/translateY instead of left/top Yoga relayouts!
 */
const FxOverlay: React.FC<FxOverlayProps> = React.memo(
  ({ cellPx, exactBoardPx, flyingRef, shardsRef, flashesRef, fxTick }) => {
    if (fxTick < 0) return null;
    const len = Math.max(28, Math.floor(cellPx * 0.96));
    return (
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: exactBoardPx,
          height: exactBoardPx,
          zIndex: 25,
        }}
      >
        {flashesRef.current.map((fl) => (
          <View
            key={fl.id}
            style={{
              position: 'absolute',
              width: fl.size,
              height: fl.size,
              opacity: Math.max(0, fl.life * 0.9),
              alignItems: 'center',
              justifyContent: 'center',
              transform: [
                { translateX: fl.x - fl.size / 2 },
                { translateY: fl.y - fl.size / 2 },
              ],
            }}
          >
            <View
              style={{
                position: 'absolute',
                width: fl.size * 1.15,
                height: 3,
                borderRadius: 2,
                backgroundColor: fl.color,
              }}
            />
            <View
              style={{
                position: 'absolute',
                width: 3,
                height: fl.size * 1.15,
                borderRadius: 2,
                backgroundColor: fl.color,
              }}
            />
          </View>
        ))}

        {shardsRef.current.map((sh) => (
          <View
            key={sh.id}
            style={{
              position: 'absolute',
              width: sh.length,
              height: 4,
              borderRadius: 2,
              backgroundColor: sh.color,
              opacity: Math.max(0, sh.life),
              transform: [
                { translateX: sh.x - sh.length / 2 },
                { translateY: sh.y - 2 },
                { rotate: `${sh.angle}deg` },
              ],
            }}
          />
        ))}

        {flyingRef.current.map((a) => {
          const deg = DIR_DELTA[a.dir].deg;
          return (
            <View
              key={a.id}
              style={{
                position: 'absolute',
                width: len,
                height: 14,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'flex-end',
                transform: [
                  { translateX: a.x - len / 2 },
                  { translateY: a.y - 7 },
                  { rotate: `${deg}deg` },
                ],
              }}
            >
              {/* Smooth 3-layer glossy plasma wake tail */}
              <View
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 8,
                  height: 10,
                  borderRadius: 5,
                  backgroundColor: a.isGold ? '#FEF08A' : a.color,
                  opacity: 0.28,
                }}
              />
              <View
                style={{
                  flex: 1,
                  height: 5.5,
                  borderRadius: 3,
                  backgroundColor: a.isGold ? '#FFFFFF' : a.color,
                  opacity: 0.72,
                  marginRight: -5,
                }}
              />
              {/* Glossy bright arrow dart spearhead */}
              <View
                style={{
                  width: Math.max(17, Math.floor(len * 0.48)),
                  height: 13,
                  borderRadius: 7,
                  backgroundColor: a.isGold ? '#FDE047' : a.color,
                  borderWidth: 1.5,
                  borderColor: '#FFFFFF',
                  alignItems: 'flex-end',
                  justifyContent: 'center',
                  paddingRight: 2,
                }}
              >
                <Text style={{ color: '#FFFFFF', fontSize: 8.5, fontWeight: '900' }}>▶</Text>
              </View>
            </View>
          );
        })}
      </View>
    );
  }
);

/**
 * Self-contained physics host that ticks ONLY FxOverlay without re-rendering the whole screen!
 */
interface FxControllerProps {
  cellPx: number;
  exactBoardPx: number;
  flyingRef: React.MutableRefObject<FlyingArrow[]>;
  shardsRef: React.MutableRefObject<BlastShard[]>;
  flashesRef: React.MutableRefObject<BlastFlash[]>;
  version: number;
}

const FxController: React.FC<FxControllerProps> = React.memo(
  ({ cellPx, exactBoardPx, flyingRef, shardsRef, flashesRef, version }) => (
    <FxOverlay
      cellPx={cellPx}
      exactBoardPx={exactBoardPx}
      flyingRef={flyingRef}
      shardsRef={shardsRef}
      flashesRef={flashesRef}
      fxTick={version}
    />
  )
);

export function ArrowChainGame() {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const { recordGameResult, gameProgress, isDark } = useBlinzo();
  const palette = isDark ? DarkColors : Colors;
  const savedLevel = Math.max(1, gameProgress.arrowChain?.unlockedLevel ?? 1);
  const { scheduleTimeout, clearAllTimeouts } = useTimeoutRegistry();

  const [levelNum, setLevelNum] = useState(savedLevel);
  const [unlockedLevel, setUnlockedLevel] = useState(savedLevel);
  const [levelData, setLevelData] = useState<ArrowChainLevel>(() => getArrowChainLevel(savedLevel));
  const [remaining, setRemaining] = useState<ChainCell[]>(() => getArrowChainLevel(savedLevel).cells);
  const [tapsLeft, setTapsLeft] = useState(() => getArrowChainLevel(savedLevel).maxTaps);
  const [score, setScore] = useState(0);
  const [chainCount, setChainCount] = useState(0);
  const [bestChain, setBestChain] = useState(0);
  const [hintId, setHintId] = useState<string | null>(null);
  const [hintsLeft, setHintsLeft] = useState(3);
  const [isSimulating, setIsSimulating] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [showHowTo, setShowHowTo] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const [fxVersion, setFxVersion] = useState(0);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
    stars?: number;
  }>({ visible: true, mode: 'intro' });

  const boardPx = Math.min(width - 14, height - 270, 440);
  const size = levelData.size;
  const cellPx = Math.floor(boardPx / size);
  const exactBoardPx = cellPx * size;

  // ONLY 2 shared native-driver Animated.Values (horizontal & vertical) drive ALL 144 arrows!
  // Every arrow gently nudges forward in its exact direction with zero per-tile timer/JS lag.
  const nudgeH = useRef(new Animated.Value(0)).current;
  const nudgeV = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loopH = Animated.loop(
      Animated.sequence([
        Animated.timing(nudgeH, {
          toValue: 3.6,
          duration: 560,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(nudgeH, {
          toValue: -2.4,
          duration: 880,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    const loopV = Animated.loop(
      Animated.sequence([
        Animated.timing(nudgeV, {
          toValue: -2.4,
          duration: 880,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(nudgeV, {
          toValue: 3.6,
          duration: 560,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ])
    );
    loopH.start();
    loopV.start();
    return () => {
      loopH.stop();
      loopV.stop();
    };
  }, [nudgeH, nudgeV]);

  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef(0);
  const lastPaintRef = useRef(0);
  const flyingRef = useRef<FlyingArrow[]>([]);
  const shardsRef = useRef<BlastShard[]>([]);
  const flashesRef = useRef<BlastFlash[]>([]);
  const remainingRef = useRef<ChainCell[]>(remaining);
  remainingRef.current = remaining;
  const tapsRef = useRef(tapsLeft);
  tapsRef.current = tapsLeft;
  const scoreRef = useRef(score);
  scoreRef.current = score;
  const chainRef = useRef(0);
  const bestChainRef = useRef(0);
  const uidRef = useRef(1);
  const endedRef = useRef(false);
  const mountedRef = useRef(true);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopLoop();
    };
  }, [stopLoop]);

  useAppStatePause(() => {
    stopLoop();
    clearAllTimeouts();
    setOverlay((prev) => (prev.visible ? prev : { visible: true, mode: 'paused' }));
  }, !overlay.visible);

  const loadLevel = useCallback(
    (lvl: number, showIntro = false) => {
      stopLoop();
      clearAllTimeouts();
      endedRef.current = false;
      const clamped = Math.max(1, Math.min(TOTAL_ARROW_CHAIN_LEVELS, lvl));
      const data = getArrowChainLevel(clamped);
      setLevelNum(clamped);
      setLevelData(data);
      setRemaining(data.cells);
      remainingRef.current = data.cells;
      setTapsLeft(data.maxTaps);
      tapsRef.current = data.maxTaps;
      setScore(0);
      scoreRef.current = 0;
      setChainCount(0);
      chainRef.current = 0;
      setBestChain(0);
      bestChainRef.current = 0;
      setHintId(null);
      setHintsLeft(3);
      setIsSimulating(false);
      setShowConfetti(false);
      flyingRef.current = [];
      shardsRef.current = [];
      flashesRef.current = [];
      setFxVersion((v) => v + 1);
      setOverlay({ visible: showIntro, mode: 'intro' });
    },
    [clearAllTimeouts, stopLoop]
  );

  const spawnBlast = useCallback((x: number, y: number, color: string, isGold = false) => {
    if (flashesRef.current.length < 6) {
      flashesRef.current.push({
        id: uidRef.current++,
        x,
        y,
        size: isGold ? 26 : 18,
        color: isGold ? '#FEF08A' : '#FFFFFF',
        life: 1,
      });
    }
    const room = 20 - shardsRef.current.length;
    const count = Math.min(isGold ? 6 : 4, Math.max(0, room));
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / Math.max(1, count) + (Math.random() - 0.5) * 0.35;
      const spd = 130 + Math.random() * 145;
      shardsRef.current.push({
        id: uidRef.current++,
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        angle: (ang * 180) / Math.PI,
        length: 8 + Math.random() * 9,
        color: i % 3 === 0 ? '#FFFFFF' : isGold ? '#FDE047' : color,
        life: 1,
      });
    }
  }, []);

  const checkEndConditions = useCallback(() => {
    if (endedRef.current) return;
    const arrowsLeft = remainingRef.current.filter((c) => c.kind !== 'blocker').length;
    if (arrowsLeft === 0) {
      endedRef.current = true;
      const bonus = tapsRef.current * 80;
      const finalScore = scoreRef.current + bonus;
      const stars = tapsRef.current >= 2 ? 3 : tapsRef.current === 1 ? 2 : 1;
      const coinsEarned = 18 + stars * 8 + Math.floor(levelNum / 5) * 4;
      const nextUnlock = Math.max(unlockedLevel, Math.min(TOTAL_ARROW_CHAIN_LEVELS, levelNum + 1));
      setScore(finalScore);
      setUnlockedLevel(nextUnlock);
      setShowConfetti(true);
      AudioService.playEffect('victory');
      void AudioService.playHaptic('success');
      void recordGameResult({
        gameId: 'arrowChain',
        score: finalScore,
        coinsEarned,
        levelCompleted: levelNum,
        won: true,
      });
      scheduleTimeout(() => {
        setOverlay({ visible: true, mode: 'victory', coinsEarned, stars });
      }, 340);
    } else if (tapsRef.current <= 0) {
      endedRef.current = true;
      AudioService.playEffect('gameover');
      void AudioService.playHaptic('medium');
      void recordGameResult({
        gameId: 'arrowChain',
        score: scoreRef.current,
        coinsEarned: 4,
        won: false,
      });
      scheduleTimeout(() => {
        setOverlay({ visible: true, mode: 'gameover', coinsEarned: 4 });
      }, 300);
    }
  }, [levelNum, recordGameResult, scheduleTimeout, unlockedLevel]);

  const startSimulation = useCallback(() => {
    if (rafRef.current !== null) return;
    lastFrameRef.current = 0;
    lastPaintRef.current = 0;
    const hitRadius = cellPx * 0.48;

    const tick = (now: number) => {
      if (!mountedRef.current) {
        rafRef.current = null;
        return;
      }
      const dt =
        lastFrameRef.current === 0
          ? 0.016
          : Math.min(0.045, Math.max(0.008, (now - lastFrameRef.current) / 1000));
      lastFrameRef.current = now;

      let boardDirty = false;
      let scoreDirty = false;
      let chainNow = chainRef.current;
      let nextRemaining = remainingRef.current;

      const queueLaunch = (cell: ChainCell) => {
        const cx = (cell.c + 0.5) * cellPx;
        const cy = (cell.r + 0.5) * cellPx;
        const { dr, dc } = DIR_DELTA[cell.dir];
        const speed = cellPx * 12;

        nextRemaining = nextRemaining.filter((it) => it.id !== cell.id);
        boardDirty = true;
        chainNow += 1;
        const isGold = cell.kind === 'gold';
        scoreRef.current += Math.round((isGold ? 45 : 20) * (1 + Math.min(chainNow - 1, 14) * 0.18));
        scoreDirty = true;

        spawnBlast(cx, cy, cell.color, isGold);
        playChainTone(chainNow - 1, isGold);

        if (flyingRef.current.length < 14) {
          flyingRef.current.push({
            id: uidRef.current++,
            x: cx,
            y: cy,
            vx: dc * speed,
            vy: dr * speed,
            dir: cell.dir,
            color: cell.color,
            isGold,
            hitIds: new Set([cell.id]),
          });
        }
      };

      const arrows = flyingRef.current;
      for (let i = arrows.length - 1; i >= 0; i--) {
        const a = arrows[i];
        a.x += a.vx * dt;
        a.y += a.vy * dt;

        let hitBlocker = false;
        for (let j = 0; j < nextRemaining.length; j++) {
          const target = nextRemaining[j];
          if (a.hitIds.has(target.id)) continue;
          const tx = (target.c + 0.5) * cellPx;
          const ty = (target.r + 0.5) * cellPx;
          if (Math.abs(a.x - tx) <= hitRadius && Math.abs(a.y - ty) <= hitRadius) {
            a.hitIds.add(target.id);
            if (target.kind === 'blocker') {
              spawnBlast(tx, ty, '#94A3B8', false);
              hitBlocker = true;
              break;
            }
            if (target.hp > 1) {
              nextRemaining = nextRemaining.map((it) =>
                it.id === target.id ? { ...it, hp: it.hp - 1 } : it
              );
              boardDirty = true;
              spawnBlast(tx, ty, '#FFFFFF', false);
              scoreRef.current += 10;
              scoreDirty = true;
            } else {
              queueLaunch(target);
              j--;
            }
          }
        }

        if (
          hitBlocker ||
          a.x < -cellPx ||
          a.x > exactBoardPx + cellPx ||
          a.y < -cellPx ||
          a.y > exactBoardPx + cellPx
        ) {
          arrows.splice(i, 1);
        }
      }

      for (let i = shardsRef.current.length - 1; i >= 0; i--) {
        const sh = shardsRef.current[i];
        sh.x += sh.vx * dt;
        sh.y += sh.vy * dt;
        sh.vx *= 0.86;
        sh.vy *= 0.86;
        sh.life -= dt * 2.8;
        if (sh.life <= 0) shardsRef.current.splice(i, 1);
      }

      for (let i = flashesRef.current.length - 1; i >= 0; i--) {
        const fl = flashesRef.current[i];
        fl.size += dt * 76;
        fl.life -= dt * 3.8;
        if (fl.life <= 0) flashesRef.current.splice(i, 1);
      }

      chainRef.current = chainNow;
      if (chainNow > bestChainRef.current) {
        bestChainRef.current = chainNow;
        setBestChain(chainNow);
      }

      if (boardDirty) {
        remainingRef.current = nextRemaining;
        setRemaining(nextRemaining);
        setChainCount(chainNow);
      }
      if (scoreDirty) {
        setScore(scoreRef.current);
      }
      if (boardDirty || scoreDirty || now - lastPaintRef.current >= 16) {
        lastPaintRef.current = now;
        setFxVersion((v) => v + 1);
      }

      if (
        flyingRef.current.length === 0 &&
        shardsRef.current.length === 0 &&
        flashesRef.current.length === 0
      ) {
        rafRef.current = null;
        setIsSimulating(false);
        checkEndConditions();
      } else {
        rafRef.current = requestAnimationFrame(tick);
      }
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [cellPx, checkEndConditions, exactBoardPx, spawnBlast]);

  const handleTapArrow = useCallback(
    (cell: ChainCell) => {
      if (isSimulating || overlay.visible || endedRef.current || cell.kind === 'blocker') return;
      if (tapsRef.current <= 0) return;

      setHintId(null);
      setIsSimulating(true);
      chainRef.current = 1;

      const nextTaps = tapsRef.current - 1;
      tapsRef.current = nextTaps;
      setTapsLeft(nextTaps);

      const cx = (cell.c + 0.5) * cellPx;
      const cy = (cell.r + 0.5) * cellPx;
      const { dr, dc } = DIR_DELTA[cell.dir];
      const speed = cellPx * 12;

      const nextRemaining = remainingRef.current.filter((it) => it.id !== cell.id);
      remainingRef.current = nextRemaining;
      setRemaining(nextRemaining);
      setChainCount(1);
      scoreRef.current += cell.kind === 'gold' ? 45 : 20;
      setScore(scoreRef.current);

      spawnBlast(cx, cy, cell.color, cell.kind === 'gold');
      playChainTone(0, cell.kind === 'gold');
      void AudioService.playHaptic('light');

      flyingRef.current.push({
        id: uidRef.current++,
        x: cx,
        y: cy,
        vx: dc * speed,
        vy: dr * speed,
        dir: cell.dir,
        color: cell.color,
        isGold: cell.kind === 'gold',
        hitIds: new Set([cell.id]),
      });

      startSimulation();
    },
    [cellPx, isSimulating, overlay.visible, spawnBlast, startSimulation]
  );

  const handleHint = useCallback(() => {
    if (isSimulating || overlay.visible || hintsLeft <= 0) return;
    const best = findBestChainStart(remainingRef.current, size);
    if (!best) return;
    setHintsLeft((h) => h - 1);
    setHintId(best);
    AudioService.playEffect('select');
    void AudioService.playHaptic('light');
  }, [hintsLeft, isSimulating, overlay.visible, size]);

  const arrowsLeft = useMemo(
    () => remaining.filter((c) => c.kind !== 'blocker').length,
    [remaining]
  );
  const clearedCount = levelData.totalArrows - arrowsLeft;
  const clearedPct = Math.round((clearedCount / Math.max(1, levelData.totalArrows)) * 100);

  const boardBg = isDark ? '#0B1216' : '#E2E8F0';
  const slotBg = isDark ? '#152229' : '#CBD5E1';

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Arrow Chain"
          levelLabel={`LV ${levelNum} / ${TOTAL_ARROW_CHAIN_LEVELS}`}
          score={score}
          accentColor="#10B981"
          onPause={() => {
            stopLoop();
            setOverlay({ visible: true, mode: 'paused' });
          }}
          onRestart={() => loadLevel(levelNum, false)}
        />

        <View style={styles.statsWrap}>
          <View style={styles.statsRow}>
            <Text style={[styles.statText, { color: palette.textPrimary }]}>
              CLEARED: {clearedCount}/{levelData.totalArrows} ({clearedPct}%)
            </Text>
            <View style={styles.rightPills}>
              {chainCount >= 2 && (
                <View style={styles.chainBadge}>
                  <Text style={styles.chainText}>×{chainCount} CHAIN!</Text>
                </View>
              )}
              <View
                style={[
                  styles.tapBadge,
                  {
                    backgroundColor: tapsLeft <= 1 ? 'rgba(239,68,68,0.16)' : palette.surface,
                    borderColor: tapsLeft <= 1 ? '#EF4444' : palette.borderSubtle,
                  },
                ]}
              >
                <Ionicons name="hand-left" size={12} color={tapsLeft <= 1 ? '#EF4444' : '#0EA5E9'} />
                <Text
                  style={[
                    styles.tapText,
                    { color: tapsLeft <= 1 ? '#EF4444' : palette.textPrimary },
                  ]}
                >
                  {tapsLeft} {tapsLeft === 1 ? 'TAP' : 'TAPS'}
                </Text>
              </View>
            </View>
          </View>
          <View
            style={[
              styles.progressTrack,
              isDark ? { backgroundColor: 'rgba(255,255,255,0.14)' } : null,
            ]}
          >
            <View style={[styles.progressFill, { width: `${clearedPct}%` }]} />
          </View>
        </View>

        <View style={styles.boardOuter}>
          <ConfettiBurst active={showConfetti} />
          <View
            style={[
              styles.boardFrame,
              {
                width: exactBoardPx + 12,
                height: exactBoardPx + 12,
                backgroundColor: boardBg,
                borderColor: palette.borderBright,
              },
            ]}
          >
            <View
              style={{
                width: exactBoardPx,
                height: exactBoardPx,
                backgroundColor: slotBg,
                borderRadius: 12,
              }}
            >
              <ArrowBoard
                remaining={remaining}
                cellPx={cellPx}
                hintId={hintId}
                disabled={isSimulating}
                nudgeH={nudgeH}
                nudgeV={nudgeV}
                onPress={handleTapArrow}
              />
              <FxController
                cellPx={cellPx}
                exactBoardPx={exactBoardPx}
                flyingRef={flyingRef}
                shardsRef={shardsRef}
                flashesRef={flashesRef}
                version={fxVersion}
              />
            </View>
          </View>
        </View>

        <View style={styles.toolsRow}>
          <Pressable
            onPress={() => setShowHowTo(true)}
            style={[
              styles.toolBtn,
              { backgroundColor: palette.surface, borderColor: palette.borderSubtle },
            ]}
          >
            <Ionicons name="help-circle" size={17} color="#0EA5E9" />
            <Text style={[styles.toolLabel, { color: palette.textPrimary }]}>How to Play</Text>
          </Pressable>
          <Pressable
            onPress={() => setShowPicker(true)}
            style={[
              styles.toolBtn,
              { backgroundColor: palette.surface, borderColor: palette.borderSubtle },
            ]}
          >
            <Ionicons name="grid" size={17} color={palette.textPrimary} />
            <Text style={[styles.toolLabel, { color: palette.textPrimary }]}>Levels (500)</Text>
          </Pressable>
          <Pressable
            onPress={handleHint}
            style={[styles.toolBtn, styles.hintBtn, hintsLeft === 0 && styles.disabled]}
          >
            <Ionicons name="bulb" size={17} color="#92400E" />
            <Text style={[styles.toolLabel, { color: '#92400E' }]}>Hint ({hintsLeft})</Text>
          </Pressable>
        </View>
      </SafeAreaView>

      {/* How to Play Modal */}
      <Modal
        visible={showHowTo}
        transparent
        animationType="fade"
        onRequestClose={() => setShowHowTo(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.pickerCard, { backgroundColor: palette.surface }]}>
            <View style={styles.pickerHeader}>
              <Text style={[styles.pickerTitle, { color: palette.textPrimary }]}>How to Play</Text>
              <Pressable onPress={() => setShowHowTo(false)}>
                <Ionicons name="close-circle" size={26} color={palette.textMuted} />
              </Pressable>
            </View>
            <View style={{ gap: 12, paddingVertical: 6 }}>
              <View style={styles.guideRow}>
                <View style={[styles.guideIcon, { backgroundColor: '#0EA5E9' }]}>
                  <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 15 }}>▶</Text>
                </View>
                <Text style={[styles.guideText, { color: palette.textSecondary }]}>
                  <Text style={{ fontWeight: '800', color: palette.textPrimary }}>Tap an arrow</Text> to launch it. Every arrow it hits fires automatically in a domino chain!
                </Text>
              </View>
              <View style={styles.guideRow}>
                <View style={[styles.guideIcon, { backgroundColor: '#0F172A', borderWidth: 1.5, borderColor: '#FFFFFF' }]}>
                  <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 13 }}>2</Text>
                </View>
                <Text style={[styles.guideText, { color: palette.textSecondary }]}>
                  <Text style={{ fontWeight: '800', color: palette.textPrimary }}>Armored blocks (2 / 3)</Text> need multiple chain hits to crack and launch!
                </Text>
              </View>
              <View style={styles.guideRow}>
                <View style={[styles.guideIcon, { backgroundColor: '#F59E0B' }]}>
                  <Text style={{ color: '#FEF08A', fontWeight: '900', fontSize: 15 }}>★</Text>
                </View>
                <Text style={[styles.guideText, { color: palette.textSecondary }]}>
                  <Text style={{ fontWeight: '800', color: palette.textPrimary }}>Gold arrows</Text> give <Text style={{ fontWeight: '800', color: '#F59E0B' }}>2× bonus points</Text>.
                </Text>
              </View>
              <View style={styles.guideRow}>
                <View style={[styles.guideIcon, { backgroundColor: '#475569' }]}>
                  <Text style={{ color: '#CBD5E1', fontWeight: '900', fontSize: 14 }}>■</Text>
                </View>
                <Text style={[styles.guideText, { color: palette.textSecondary }]}>
                  <Text style={{ fontWeight: '800', color: palette.textPrimary }}>Stone shields</Text> block flying arrows — clear around them!
                </Text>
              </View>
            </View>
            <Pressable onPress={() => setShowHowTo(false)} style={styles.gotItBtn}>
              <Text style={styles.gotItText}>Got It!</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Locked 1–500 Level Selector Table */}
      <Modal
        visible={showPicker}
        transparent
        animationType="fade"
        onRequestClose={() => setShowPicker(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.pickerCard, { backgroundColor: palette.surface }]}>
            <View style={styles.pickerHeader}>
              <View>
                <Text style={[styles.pickerTitle, { color: palette.textPrimary }]}>
                  Select Level (1–500)
                </Text>
                <Text style={{ fontSize: 11, color: palette.textSecondary, fontWeight: '600' }}>
                  Unlocked: {Math.min(TOTAL_ARROW_CHAIN_LEVELS, unlockedLevel)} / {TOTAL_ARROW_CHAIN_LEVELS}
                </Text>
              </View>
              <Pressable onPress={() => setShowPicker(false)}>
                <Ionicons name="close-circle" size={26} color={palette.textMuted} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.pickerGrid}>
              {Array.from({ length: TOTAL_ARROW_CHAIN_LEVELS }, (_, i) => {
                const lvl = i + 1;
                const locked = lvl > unlockedLevel;
                const active = lvl === levelNum;
                return (
                  <Pressable
                    key={lvl}
                    disabled={locked}
                    onPress={() => {
                      setShowPicker(false);
                      loadLevel(lvl, false);
                    }}
                    style={[
                      styles.lvlTile,
                      { backgroundColor: palette.surfaceLight },
                      active && styles.lvlTileActive,
                      locked && { opacity: 0.45 },
                    ]}
                  >
                    {locked ? (
                      <View style={{ alignItems: 'center' }}>
                        <Ionicons name="lock-closed" size={11} color="#94A3B8" />
                        <Text style={{ fontSize: 9, color: '#94A3B8', fontWeight: '700' }}>
                          {lvl}
                        </Text>
                      </View>
                    ) : (
                      <Text
                        style={[
                          styles.lvlText,
                          { color: active ? '#FFFFFF' : palette.textPrimary },
                        ]}
                      >
                        {lvl}
                      </Text>
                    )}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <GameOverlayModal
        visible={overlay.visible}
        mode={overlay.mode}
        title={
          overlay.mode === 'victory'
            ? `Level ${levelNum} Clear!`
            : overlay.mode === 'gameover'
              ? 'Out of Taps!'
              : 'Arrow Chain'
        }
        subtitle={
          overlay.mode === 'intro'
            ? 'Tap arrows to launch glowing domino chains through armored 2×/3× blocks & stone shields!'
            : overlay.mode === 'victory'
              ? `Best chain: ×${bestChain} • Cleared with ${tapsLeft} ${tapsLeft === 1 ? 'tap' : 'taps'} left!`
              : `Left ${arrowsLeft} arrows — try hitting a longer chain reaction!`
        }
        score={score}
        coinsEarned={overlay.coinsEarned}
        stars={overlay.stars}
        primaryLabel={
          overlay.mode === 'paused'
            ? 'Resume'
            : overlay.mode === 'victory'
              ? levelNum < TOTAL_ARROW_CHAIN_LEVELS
                ? `Level ${levelNum + 1}`
                : 'Play Again'
              : 'Play Now'
        }
        onPrimary={() => {
          if (overlay.mode === 'paused') {
            setOverlay({ visible: false, mode: 'paused' });
          } else if (overlay.mode === 'victory') {
            loadLevel(levelNum < TOTAL_ARROW_CHAIN_LEVELS ? levelNum + 1 : 1, false);
          } else {
            loadLevel(levelNum, false);
          }
        }}
        secondaryLabel={overlay.mode === 'intro' ? 'Back' : 'Restart'}
        onSecondary={() => {
          if (overlay.mode === 'intro') router.back();
          else loadLevel(levelNum, false);
        }}
      />
    </UniverseBackground>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    justifyContent: 'space-between',
    paddingBottom: Spacing.md,
  },
  statsWrap: {
    paddingHorizontal: Spacing.md,
    marginTop: 2,
    gap: 5,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statText: {
    ...Typography.badge,
    fontSize: 11,
  },
  rightPills: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chainBadge: {
    backgroundColor: '#F97316',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  chainText: {
    ...Typography.badge,
    fontSize: 10,
    color: '#FFFFFF',
  },
  tapBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: Radii.pill,
    borderWidth: 1.2,
  },
  tapText: {
    ...Typography.badge,
    fontSize: 10,
  },
  progressTrack: {
    width: '100%',
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(15,23,42,0.12)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: '#10B981',
  },
  boardOuter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boardFrame: {
    padding: 6,
    borderRadius: 20,
    borderWidth: 2,
    overflow: 'hidden',
  },
  hpCorner: {
    position: 'absolute',
    bottom: 1,
    right: 1,
    minWidth: 13,
    height: 13,
    borderRadius: 7,
    backgroundColor: '#0F172A',
    color: '#FFFFFF',
    fontSize: 8.5,
    fontWeight: '900',
    textAlign: 'center',
    lineHeight: 13,
    overflow: 'hidden',
  },
  starCorner: {
    position: 'absolute',
    top: 1,
    right: 2,
    color: '#FEF08A',
    fontSize: 9,
    fontWeight: '900',
  },
  guideRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  guideIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guideText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
  },
  gotItBtn: {
    marginTop: 14,
    height: 44,
    borderRadius: Radii.pill,
    backgroundColor: '#10B981',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gotItText: {
    ...Typography.badge,
    color: '#FFFFFF',
    fontSize: 13,
  },
  toolsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: Spacing.md,
  },
  toolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: Radii.pill,
    borderWidth: 1.5,
  },
  hintBtn: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
  },
  disabled: {
    opacity: 0.42,
  },
  toolLabel: {
    ...Typography.badge,
    fontSize: 11.5,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.58)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  pickerCard: {
    width: '100%',
    maxHeight: '76%',
    borderRadius: Radii.xl,
    padding: Spacing.md,
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  pickerTitle: {
    ...Typography.h3,
  },
  pickerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
    paddingBottom: 12,
  },
  lvlTile: {
    width: 48,
    height: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lvlTileActive: {
    backgroundColor: '#10B981',
  },
  lvlText: {
    ...Typography.badge,
    fontSize: 13,
  },
});
