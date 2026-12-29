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
import { LinearGradient } from 'expo-linear-gradient';
import { UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { useTimeoutRegistry } from '@/hooks/useTimeoutRegistry';
import { AudioService } from '@/services/audio/audioService';
import { Colors, DarkColors, Radii, Shadows, Spacing, Typography } from '@/theme';
import {
  ArrowChainLevel,
  ChainCell,
  ChainDir,
  DIR_DELTA,
  findBestChainInfo,
  getArrowChainLevel,
  TOTAL_ARROW_CHAIN_LEVELS,
} from './levels';
import { getDifficultyMeta, getTileTheme } from './theme';

const DIR_ICON: Record<ChainDir, 'arrow-up' | 'arrow-forward' | 'arrow-down' | 'arrow-back'> = {
  up: 'arrow-up',
  right: 'arrow-forward',
  down: 'arrow-down',
  left: 'arrow-back',
};

const LEVEL_RANGES = [
  { label: '1–100', start: 1, end: 100 },
  { label: '101–200', start: 101, end: 200 },
  { label: '201–300', start: 201, end: 300 },
  { label: '301–400', start: 301, end: 400 },
  { label: '401–500', start: 401, end: 500 },
] as const;

const SCALE_NOTES = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0];
let sharedWebCtx: AudioContext | null = null;
let lastToneAt = 0;

function playChainTone(chainIdx: number, isGold: boolean) {
  const nowMs = Date.now();
  if (nowMs - lastToneAt < 48) return;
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
        osc.frequency.exponentialRampToValueAtTime(freq * 1.18, now + 0.07);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.11, now + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.15);
        return;
      }
    } catch {
      // Fallback to native AudioService
    }
  }
  AudioService.playEffect(isGold ? 'coin' : 'pop');
}

interface FlyingArrow {
  id: number;
  /** Exact grid lane row/col so dart can NEVER drift off-axis */
  laneR: number;
  laneC: number;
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

interface ShockRing {
  id: number;
  x: number;
  y: number;
  radius: number;
  color: string;
  life: number;
}

interface FloatingPop {
  id: number;
  x: number;
  y: number;
  label: string;
  color: string;
  life: number;
}

interface SocketGridProps {
  size: number;
  cellPx: number;
  isDark: boolean;
}

/**
 * Recessed precision socket grid rendered once per level change (zero runtime cost).
 */
const SocketGrid: React.FC<SocketGridProps> = React.memo(({ size, cellPx, isDark }) => {
  const pad = cellPx < 36 ? 2 : 3;
  const sockW = cellPx - pad * 2;
  const radius = Math.max(6, Math.floor(sockW * 0.22));
  const bg = isDark ? 'rgba(9,17,22,0.72)' : 'rgba(148,163,184,0.25)';
  const dot = isDark ? 'rgba(56,189,248,0.16)' : 'rgba(100,116,139,0.22)';

  const items = useMemo(() => {
    const arr: { r: number; c: number }[] = [];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) arr.push({ r, c });
    }
    return arr;
  }, [size]);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {items.map(({ r, c }) => (
        <View
          key={`s-${r}-${c}`}
          style={{
            position: 'absolute',
            left: c * cellPx + pad,
            top: r * cellPx + pad,
            width: sockW,
            height: sockW,
            borderRadius: radius,
            backgroundColor: bg,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <View
            style={{
              width: Math.max(3, Math.floor(sockW * 0.14)),
              height: Math.max(3, Math.floor(sockW * 0.14)),
              borderRadius: 99,
              backgroundColor: dot,
            }}
          />
        </View>
      ))}
    </View>
  );
});

interface DirAnimSet {
  up: Animated.Value;
  right: Animated.Value;
  down: Animated.Value;
  left: Animated.Value;
}

interface ArrowTileProps {
  cell: ChainCell;
  cellPx: number;
  isHint: boolean;
  disabled: boolean;
  dirValue: Animated.Value;
  hintPulse: Animated.Value;
  onPress: (cell: ChainCell) => void;
}

/**
 * Glossy 3D machined keycap tile with accurate directional lunge animation.
 * Bound to 1 of 4 dedicated shared native-driver Animated.Values (up/right/down/left) —
 * ZERO per-tile animation timers and ZERO Animated.multiply allocations!
 */
const ArrowTile: React.FC<ArrowTileProps> = React.memo(
  ({ cell, cellPx, isHint, disabled, dirValue, hintPulse, onPress }) => {
    const pad = cellPx < 36 ? 1.5 : 2;
    const tileW = cellPx - pad * 2;
    const isBlocker = cell.kind === 'blocker';
    const isGold = cell.kind === 'gold';
    const isArmored = !isBlocker && cell.hp > 1;
    const radius = Math.max(6, Math.floor(tileW * 0.24));
    const theme = getTileTheme(cell.color, isGold, isBlocker);
    const fontSize = Math.max(13, Math.floor(tileW * 0.56));

    // Simple, elegant forward glide strictly inside the tile along cell.dir
    const arrowStyle = useMemo(() => {
      if (isBlocker) return undefined;
      const opacity = dirValue.interpolate({
        inputRange: [0, 2.0],
        outputRange: [0.9, 1.0],
      });
      if (cell.dir === 'right') {
        return { transform: [{ translateX: dirValue }], opacity };
      }
      if (cell.dir === 'left') {
        const tx = dirValue.interpolate({
          inputRange: [0, 2.0],
          outputRange: [0, -2.0],
        });
        return { transform: [{ translateX: tx }], opacity };
      }
      if (cell.dir === 'down') {
        return { transform: [{ translateY: dirValue }], opacity };
      }
      const ty = dirValue.interpolate({
        inputRange: [0, 2.0],
        outputRange: [0, -2.0],
      });
      return { transform: [{ translateY: ty }], opacity };
    }, [cell.dir, dirValue, isBlocker]);

    const hintRingStyle = useMemo(() => {
      if (!isHint) return undefined;
      const scale = hintPulse.interpolate({
        inputRange: [0, 1],
        outputRange: [0.95, 1.2],
      });
      const opacity = hintPulse.interpolate({
        inputRange: [0, 1],
        outputRange: [0.95, 0.15],
      });
      return { transform: [{ scale }], opacity };
    }, [hintPulse, isHint]);

    const hintTileScale = useMemo(() => {
      if (!isHint) return undefined;
      return hintPulse.interpolate({
        inputRange: [0, 0.5, 1],
        outputRange: [1, 1.06, 1],
      });
    }, [hintPulse, isHint]);

    return (
      <Animated.View
        style={{
          position: 'absolute',
          left: cell.c * cellPx + pad,
          top: cell.r * cellPx + pad,
          width: tileW,
          height: tileW,
          zIndex: isHint ? 16 : 2,
          transform: hintTileScale ? [{ scale: hintTileScale }] : undefined,
        }}
      >
        {isHint && hintRingStyle && (
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: 'absolute',
                top: -3,
                left: -3,
                right: -3,
                bottom: -3,
                borderRadius: radius + 3,
                borderWidth: 3,
                borderColor: '#FDE047',
              },
              hintRingStyle,
            ]}
          />
        )}

        <Pressable
          disabled={isBlocker || disabled}
          onPress={() => onPress(cell)}
          style={({ pressed }) => ({
            width: '100%',
            height: '100%',
            borderRadius: radius,
            backgroundColor: theme.face,
            borderTopWidth: isHint ? 2.6 : 2.2,
            borderLeftWidth: isHint ? 2.6 : 1.5,
            borderRightWidth: isHint ? 2.6 : 1.5,
            borderBottomWidth: pressed && !isBlocker ? 1.8 : tileW < 34 ? 3.8 : 5,
            borderTopColor: isHint ? '#FEF08A' : theme.rim,
            borderLeftColor: isHint ? '#FDE047' : isGold ? '#FDE047' : 'rgba(255,255,255,0.32)',
            borderRightColor: isHint ? '#FDE047' : isGold ? '#FDE047' : 'rgba(255,255,255,0.32)',
            borderBottomColor: isHint ? '#D97706' : theme.lip,
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
            transform: pressed && !isBlocker ? [{ translateY: 2 }, { scale: 0.94 }] : undefined,
          })}
        >
          {/* Crisp top specular glass band */}
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 2,
              left: 3,
              right: 3,
              height: '42%',
              borderRadius: Math.max(4, radius - 2),
              backgroundColor: theme.sheen,
            }}
          />

          {/* Metallic armor inner ring for 2x / 3x multi-hit blocks */}
          {isArmored && (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: 2,
                left: 2,
                right: 2,
                bottom: 2,
                borderRadius: Math.max(4, radius - 2),
                borderWidth: cell.hp >= 3 ? 2 : 1.4,
                borderColor: cell.hp >= 3 ? '#FCA5A5' : 'rgba(255,255,255,0.65)',
              }}
            />
          )}

          {/* Crisp lower inner rim highlight */}
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              bottom: 1.5,
              left: 5,
              right: 5,
              height: 2,
              borderRadius: 1,
              backgroundColor: isBlocker ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.24)',
            }}
          />

          {/* Gold shimmer diagonal glint */}
          {isGold && (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: -6,
                left: 4,
                width: 8,
                height: tileW + 12,
                backgroundColor: 'rgba(255,255,255,0.28)',
                transform: [{ rotate: '22deg' }],
              }}
            />
          )}

          <Animated.View style={arrowStyle}>
            <Ionicons
              name={isBlocker ? 'shield' : DIR_ICON[cell.dir]}
              size={fontSize}
              color={isBlocker ? '#CBD5E1' : isGold ? '#FFFBEB' : '#FFFFFF'}
              style={{
                textShadowColor: isBlocker ? 'rgba(0,0,0,0.45)' : 'rgba(0,0,0,0.28)',
                textShadowOffset: { width: 0, height: 1.5 },
                textShadowRadius: 2.2,
              }}
            />
          </Animated.View>

          {isArmored && (
            <View
              style={[
                styles.hpCorner,
                cell.hp >= 3 ? styles.hpCornerHeavy : styles.hpCornerMedium,
              ]}
            >
              <Text style={styles.hpCornerText}>{cell.hp}</Text>
            </View>
          )}

          {isGold && (
            <View style={styles.starBadge}>
              <Text style={styles.starCorner}>★</Text>
            </View>
          )}
        </Pressable>
      </Animated.View>
    );
  }
);

interface ArrowBoardProps {
  remaining: ChainCell[];
  cellPx: number;
  hintId: string | null;
  disabled: boolean;
  dirAnims: DirAnimSet;
  hintPulse: Animated.Value;
  onPress: (cell: ChainCell) => void;
}

/**
 * Isolated memoized board — NEVER re-renders when FxOverlay ticks!
 */
const ArrowBoard: React.FC<ArrowBoardProps> = React.memo(
  ({ remaining, cellPx, hintId, disabled, dirAnims, hintPulse, onPress }) => (
    <>
      {remaining.map((cell) => (
        <ArrowTile
          key={cell.id}
          cell={cell}
          cellPx={cellPx}
          isHint={hintId === cell.id}
          disabled={disabled}
          dirValue={dirAnims[cell.dir]}
          hintPulse={hintPulse}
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
  ringsRef: React.MutableRefObject<ShockRing[]>;
  popsRef: React.MutableRefObject<FloatingPop[]>;
  fxTick: number;
}

/**
 * Isolated GPU-composited VFX overlay (translateX/translateY/rotate only).
 */
const FxOverlay: React.FC<FxOverlayProps> = React.memo(
  ({ cellPx, exactBoardPx, flyingRef, shardsRef, flashesRef, ringsRef, popsRef, fxTick }) => {
    if (fxTick < 0) return null;
    const len = Math.max(32, Math.floor(cellPx * 1.1));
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
        {/* Expanding neon shockwave rings */}
        {ringsRef.current.map((rg) => {
          const d = rg.radius * 2;
          return (
            <View
              key={rg.id}
              style={{
                position: 'absolute',
                width: d,
                height: d,
                borderRadius: rg.radius,
                borderWidth: 2.5,
                borderColor: rg.color,
                opacity: Math.max(0, rg.life * 0.85),
                transform: [
                  { translateX: rg.x - rg.radius },
                  { translateY: rg.y - rg.radius },
                ],
              }}
            />
          );
        })}

        {/* Starburst cross-flare flashes */}
        {flashesRef.current.map((fl) => (
          <View
            key={fl.id}
            style={{
              position: 'absolute',
              width: fl.size,
              height: fl.size,
              opacity: Math.max(0, fl.life * 0.92),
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
                width: fl.size * 1.24,
                height: 3.5,
                borderRadius: 2,
                backgroundColor: fl.color,
              }}
            />
            <View
              style={{
                position: 'absolute',
                width: 3.5,
                height: fl.size * 1.24,
                borderRadius: 2,
                backgroundColor: fl.color,
              }}
            />
            <View
              style={{
                position: 'absolute',
                width: fl.size * 0.8,
                height: 2.5,
                borderRadius: 2,
                backgroundColor: fl.color,
                transform: [{ rotate: '45deg' }],
              }}
            />
            <View
              style={{
                position: 'absolute',
                width: fl.size * 0.8,
                height: 2.5,
                borderRadius: 2,
                backgroundColor: fl.color,
                transform: [{ rotate: '-45deg' }],
              }}
            />
          </View>
        ))}

        {/* Tapered flying blast shards */}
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

        {/* Multi-layer glowing plasma comet darts aligned precisely to lane center */}
        {flyingRef.current.map((a) => {
          const deg = DIR_DELTA[a.dir].deg;
          return (
            <View
              key={a.id}
              style={{
                position: 'absolute',
                width: len,
                height: 16,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'flex-end',
                transform: [
                  { translateX: a.x - len / 2 },
                  { translateY: a.y - 8 },
                  { rotate: `${deg}deg` },
                ],
              }}
            >
              {/* Wide outer aura wake */}
              <View
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 10,
                  height: 13,
                  borderRadius: 7,
                  backgroundColor: a.isGold ? '#FEF08A' : a.color,
                  opacity: 0.28,
                }}
              />
              {/* Bright mid plasma beam */}
              <View
                style={{
                  flex: 1,
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: a.isGold ? '#FDE047' : a.color,
                  opacity: 0.85,
                  marginRight: -6,
                }}
              />
              {/* Crisp white inner energy core */}
              <View
                style={{
                  position: 'absolute',
                  left: 8,
                  right: 14,
                  height: 2.5,
                  borderRadius: 2,
                  backgroundColor: '#FFFFFF',
                  opacity: 0.9,
                }}
              />
              {/* White-rimmed arrow dart spearhead */}
              <View
                style={{
                  width: Math.max(18, Math.floor(len * 0.44)),
                  height: 14,
                  borderRadius: 7,
                  backgroundColor: a.isGold ? '#FDE047' : a.color,
                  borderWidth: 1.6,
                  borderColor: '#FFFFFF',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: '#FFFFFF', fontSize: 8.5, fontWeight: '900', marginLeft: 2 }}>
                  ▶
                </Text>
              </View>
            </View>
          );
        })}

        {/* Floating combo & gold callout popups */}
        {popsRef.current.map((p) => (
          <View
            key={p.id}
            style={{
              position: 'absolute',
              opacity: Math.max(0, Math.min(1, p.life * 1.4)),
              transform: [{ translateX: p.x - 28 }, { translateY: p.y - 10 }],
            }}
          >
            <Text
              style={{
                fontSize: 12,
                fontWeight: '900',
                color: p.color,
                textShadowColor: 'rgba(0,0,0,0.72)',
                textShadowOffset: { width: 0, height: 1.5 },
                textShadowRadius: 3,
                minWidth: 56,
                textAlign: 'center',
              }}
            >
              {p.label}
            </Text>
          </View>
        ))}
      </View>
    );
  }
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
  const [hintHits, setHintHits] = useState(0);
  const [hintsLeft, setHintsLeft] = useState(3);
  const [isSimulating, setIsSimulating] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [pickerRangeIdx, setPickerRangeIdx] = useState(() =>
    Math.min(4, Math.floor((savedLevel - 1) / 100))
  );
  const [showHowTo, setShowHowTo] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const [fxVersion, setFxVersion] = useState(0);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
    stars?: number;
  }>({ visible: true, mode: 'intro' });

  // Keep unlockedLevel synced with async storage updates
  useEffect(() => {
    setUnlockedLevel((prev) => Math.max(prev, savedLevel));
  }, [savedLevel]);

  const boardPx = Math.min(width - 20, height - 300, 440);
  const size = levelData.size;
  const cellPx = Math.floor(boardPx / size);
  const exactBoardPx = cellPx * size;

  // 4 dedicated staggered native-driver directional lunges (ZERO Animated.multiply allocations!)
  const nudgeUp = useRef(new Animated.Value(0)).current;
  const nudgeRight = useRef(new Animated.Value(0)).current;
  const nudgeDown = useRef(new Animated.Value(0)).current;
  const nudgeLeft = useRef(new Animated.Value(0)).current;
  const hintPulse = useRef(new Animated.Value(0)).current;
  const boardPop = useRef(new Animated.Value(1)).current;
  const tapAlertPulse = useRef(new Animated.Value(1)).current;

  const dirAnims = useMemo<DirAnimSet>(
    () => ({ up: nudgeUp, right: nudgeRight, down: nudgeDown, left: nudgeLeft }),
    [nudgeDown, nudgeLeft, nudgeRight, nudgeUp]
  );

  useEffect(() => {
    const makeLoop = (val: Animated.Value, delayMs: number) =>
      Animated.sequence([
        Animated.delay(delayMs),
        Animated.loop(
          Animated.sequence([
            Animated.timing(val, {
              toValue: 2.0,
              duration: 1100,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
            Animated.timing(val, {
              toValue: 0,
              duration: 1100,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
          ])
        ),
      ]);

    const loops = [
      makeLoop(nudgeRight, 0),
      makeLoop(nudgeDown, 250),
      makeLoop(nudgeLeft, 500),
      makeLoop(nudgeUp, 750),
    ];
    loops.forEach((l) => l.start());
    return () => {
      loops.forEach((l) => l.stop());
    };
  }, [nudgeDown, nudgeLeft, nudgeRight, nudgeUp]);

  // Continuous pulsing halo for Hint beacon
  useEffect(() => {
    if (!hintId) {
      hintPulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(hintPulse, {
        toValue: 1,
        duration: 900,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [hintId, hintPulse]);

  // Clutch alert pulse when only 1 tap remains
  useEffect(() => {
    if (tapsLeft !== 1 || overlay.visible) {
      tapAlertPulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(tapAlertPulse, {
          toValue: 1.09,
          duration: 360,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(tapAlertPulse, {
          toValue: 1,
          duration: 360,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [overlay.visible, tapAlertPulse, tapsLeft]);

  const pulseBoard = useCallback(
    (strength = 1.024) => {
      boardPop.stopAnimation();
      Animated.sequence([
        Animated.timing(boardPop, {
          toValue: strength,
          duration: 75,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.spring(boardPop, {
          toValue: 1,
          friction: 5,
          tension: 180,
          useNativeDriver: true,
        }),
      ]).start();
    },
    [boardPop]
  );

  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef(0);
  const lastPaintRef = useRef(0);
  const flyingRef = useRef<FlyingArrow[]>([]);
  const shardsRef = useRef<BlastShard[]>([]);
  const flashesRef = useRef<BlastFlash[]>([]);
  const ringsRef = useRef<ShockRing[]>([]);
  const popsRef = useRef<FloatingPop[]>([]);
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
      setHintHits(0);
      setHintsLeft(3);
      setIsSimulating(false);
      setShowConfetti(false);
      flyingRef.current = [];
      shardsRef.current = [];
      flashesRef.current = [];
      ringsRef.current = [];
      popsRef.current = [];
      setFxVersion((v) => v + 1);
      setOverlay({ visible: showIntro, mode: 'intro' });

      // Crisp entrance pop animation
      boardPop.setValue(0.92);
      Animated.spring(boardPop, {
        toValue: 1,
        friction: 6,
        tension: 140,
        useNativeDriver: true,
      }).start();
    },
    [boardPop, clearAllTimeouts, stopLoop]
  );

  const spawnBlast = useCallback((x: number, y: number, color: string, isGold = false) => {
    if (ringsRef.current.length < 8) {
      ringsRef.current.push({
        id: uidRef.current++,
        x,
        y,
        radius: isGold ? 10 : 7,
        color: isGold ? '#FDE047' : color,
        life: 1,
      });
    }
    if (flashesRef.current.length < 6) {
      flashesRef.current.push({
        id: uidRef.current++,
        x,
        y,
        size: isGold ? 30 : 22,
        color: isGold ? '#FEF08A' : '#FFFFFF',
        life: 1,
      });
    }
    const room = 24 - shardsRef.current.length;
    const count = Math.min(isGold ? 7 : 5, Math.max(0, room));
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / Math.max(1, count) + (Math.random() - 0.5) * 0.35;
      const spd = 135 + Math.random() * 155;
      shardsRef.current.push({
        id: uidRef.current++,
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        angle: (ang * 180) / Math.PI,
        length: 8 + Math.random() * 10,
        color: i % 3 === 0 ? '#FFFFFF' : isGold ? '#FDE047' : color,
        life: 1,
      });
    }
  }, []);

  const spawnPop = useCallback((x: number, y: number, label: string, color: string) => {
    if (popsRef.current.length >= 6) return;
    popsRef.current.push({
      id: uidRef.current++,
      x,
      y,
      label,
      color,
      life: 1,
    });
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
      }, 360);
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
    const hitTolerance = Math.max(4, cellPx * 0.18);

    const tick = (now: number) => {
      if (!mountedRef.current) {
        rafRef.current = null;
        return;
      }
      const dt =
        lastFrameRef.current === 0
          ? 0.016
          : Math.min(0.04, Math.max(0.008, (now - lastFrameRef.current) / 1000));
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
        const gained = Math.round((isGold ? 45 : 20) * (1 + Math.min(chainNow - 1, 14) * 0.18));
        scoreRef.current += gained;
        scoreDirty = true;

        spawnBlast(cx, cy, cell.color, isGold);
        if (isGold) spawnPop(cx, cy - 10, 'GOLD!', '#FEF08A');
        else if (chainNow === 15) spawnPop(cx, cy - 10, 'ULTRA!', '#38BDF8');
        else if (chainNow === 10) spawnPop(cx, cy - 10, 'MEGA!', '#FDE047');
        else if (chainNow % 5 === 0) spawnPop(cx, cy - 10, `×${chainNow}!`, '#FFFFFF');
        if (chainNow === 5 || chainNow === 10 || chainNow === 15) {
          pulseBoard(1.03);
        }
        playChainTone(chainNow - 1, isGold);

        if (flyingRef.current.length < 16) {
          flyingRef.current.push({
            id: uidRef.current++,
            laneR: cell.r,
            laneC: cell.c,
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
        const isHoriz = a.dir === 'left' || a.dir === 'right';
        const prevPos = isHoriz ? a.x : a.y;

        // Move strictly along the arrow's exact grid lane centerline (zero drift!)
        if (isHoriz) {
          a.x += a.vx * dt;
          a.y = (a.laneR + 0.5) * cellPx;
        } else {
          a.y += a.vy * dt;
          a.x = (a.laneC + 0.5) * cellPx;
        }
        const nextPos = isHoriz ? a.x : a.y;
        const sign = a.dir === 'right' || a.dir === 'down' ? 1 : -1;

        // Exact swept closest-first collision matching simulateChainCount() 100%!
        const candidates: { cell: ChainCell; dist: number; tx: number; ty: number }[] = [];
        for (let j = 0; j < nextRemaining.length; j++) {
          const target = nextRemaining[j];
          if (a.hitIds.has(target.id)) continue;
          if (isHoriz ? target.r !== a.laneR : target.c !== a.laneC) continue;
          const tx = (target.c + 0.5) * cellPx;
          const ty = (target.r + 0.5) * cellPx;
          const tPos = isHoriz ? tx : ty;
          const dFromPrev = (tPos - prevPos) * sign;
          const dToNext = (nextPos - tPos) * sign;
          if (dFromPrev >= -hitTolerance && dToNext >= -hitTolerance) {
            candidates.push({ cell: target, dist: dFromPrev, tx, ty });
          }
        }
        candidates.sort((p, q) => p.dist - q.dist);

        let hitBlocker = false;
        for (let k = 0; k < candidates.length; k++) {
          const { cell: target, tx, ty } = candidates[k];
          if (a.hitIds.has(target.id)) continue;
          a.hitIds.add(target.id);

          if (target.kind === 'blocker') {
            spawnBlast(tx, ty, '#94A3B8', false);
            spawnPop(tx, ty - 10, 'BLOCK', '#CBD5E1');
            hitBlocker = true;
            break;
          }
          if (target.hp > 1) {
            nextRemaining = nextRemaining.map((it) =>
              it.id === target.id ? { ...it, hp: it.hp - 1 } : it
            );
            boardDirty = true;
            spawnBlast(tx, ty, '#FFFFFF', false);
            spawnPop(tx, ty - 10, 'CRACK', '#FFFFFF');
            scoreRef.current += 10;
            scoreDirty = true;
          } else {
            queueLaunch(target);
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
        sh.life -= dt * 2.7;
        if (sh.life <= 0) shardsRef.current.splice(i, 1);
      }

      for (let i = flashesRef.current.length - 1; i >= 0; i--) {
        const fl = flashesRef.current[i];
        fl.size += dt * 78;
        fl.life -= dt * 3.8;
        if (fl.life <= 0) flashesRef.current.splice(i, 1);
      }

      for (let i = ringsRef.current.length - 1; i >= 0; i--) {
        const rg = ringsRef.current[i];
        rg.radius += dt * cellPx * 2.4;
        rg.life -= dt * 3.1;
        if (rg.life <= 0) ringsRef.current.splice(i, 1);
      }

      for (let i = popsRef.current.length - 1; i >= 0; i--) {
        const p = popsRef.current[i];
        p.y -= dt * 40;
        p.life -= dt * 1.8;
        if (p.life <= 0) popsRef.current.splice(i, 1);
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
        flashesRef.current.length === 0 &&
        ringsRef.current.length === 0 &&
        popsRef.current.length === 0
      ) {
        rafRef.current = null;
        setIsSimulating(false);
        checkEndConditions();
      } else {
        rafRef.current = requestAnimationFrame(tick);
      }
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [cellPx, checkEndConditions, exactBoardPx, pulseBoard, spawnBlast, spawnPop]);

  const handleResume = useCallback(() => {
    setOverlay({ visible: false, mode: 'paused' });
    const hasPendingFx =
      flyingRef.current.length > 0 ||
      shardsRef.current.length > 0 ||
      flashesRef.current.length > 0 ||
      ringsRef.current.length > 0 ||
      popsRef.current.length > 0;
    if (hasPendingFx) {
      startSimulation();
    } else if (isSimulating) {
      setIsSimulating(false);
      checkEndConditions();
    }
  }, [checkEndConditions, isSimulating, startSimulation]);

  const handleTapArrow = useCallback(
    (cell: ChainCell) => {
      if (isSimulating || overlay.visible || endedRef.current || cell.kind === 'blocker') return;
      if (tapsRef.current <= 0) return;

      setHintId(null);
      setHintHits(0);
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
      if (cell.kind === 'gold') spawnPop(cx, cy - 10, 'GOLD!', '#FEF08A');
      pulseBoard(1.016);
      playChainTone(0, cell.kind === 'gold');
      void AudioService.playHaptic('light');

      flyingRef.current.push({
        id: uidRef.current++,
        laneR: cell.r,
        laneC: cell.c,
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
    [cellPx, isSimulating, overlay.visible, pulseBoard, spawnBlast, spawnPop, startSimulation]
  );

  const handleHint = useCallback(() => {
    if (isSimulating || overlay.visible || hintsLeft <= 0) return;
    const { bestId, hitCount } = findBestChainInfo(remainingRef.current, size);
    if (!bestId) return;
    setHintsLeft((h) => h - 1);
    setHintId(bestId);
    setHintHits(hitCount);
    AudioService.playEffect('select');
    void AudioService.playHaptic('light');
  }, [hintsLeft, isSimulating, overlay.visible, size]);

  const arrowsLeft = useMemo(
    () => remaining.filter((c) => c.kind !== 'blocker').length,
    [remaining]
  );
  const clearedCount = levelData.totalArrows - arrowsLeft;
  const clearedPct = Math.round((clearedCount / Math.max(1, levelData.totalArrows)) * 100);
  const diffMeta = useMemo(() => getDifficultyMeta(levelNum), [levelNum]);

  const activeRange = LEVEL_RANGES[pickerRangeIdx];
  const tapDanger = tapsLeft <= 1;
  const tapWarn = tapsLeft > 1 && tapsLeft <= 3;

  const trayGradient = isDark
    ? (['#1A3640', '#0C171C'] as const)
    : (['#FFFFFF', '#DCE7F5'] as const);
  const socketBedBg = isDark ? '#091116' : '#CBD5E1';

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Arrow Chain"
          levelLabel={`LV ${levelNum}`}
          score={score}
          accentColor="#10B981"
          onPause={() => {
            stopLoop();
            setOverlay({ visible: true, mode: 'paused' });
          }}
          onRestart={() => loadLevel(levelNum, false)}
        />

        {/* Redesigned 3-Card Telemetry Deck */}
        <View style={styles.telemetryWrap}>
          <View
            style={[
              styles.progressCard,
              {
                backgroundColor: palette.surface,
                borderColor: palette.borderSubtle,
              },
              Shadows.button,
            ]}
          >
            <View style={styles.progressTop}>
              <View style={[styles.diffPill, { backgroundColor: diffMeta.bg }]}>
                <Text style={[styles.diffText, { color: diffMeta.color }]}>
                  {diffMeta.label} • {size}×{size}
                </Text>
              </View>
              <Text style={[styles.pctText, { color: palette.textPrimary }]}>{clearedPct}%</Text>
            </View>
            <View
              style={[
                styles.progressTrack,
                { backgroundColor: isDark ? 'rgba(255,255,255,0.12)' : '#E2E8F0' },
              ]}
            >
              <LinearGradient
                colors={['#10B981', '#06B6D4']}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={[styles.progressFill, { width: `${Math.max(clearedPct, 2)}%` }]}
              />
            </View>
            <Text style={[styles.progressSub, { color: palette.textMuted }]}>
              {clearedCount} / {levelData.totalArrows} cleared
            </Text>
          </View>

          <Animated.View
            style={[
              styles.statPillCard,
              {
                backgroundColor: tapDanger
                  ? 'rgba(239,68,68,0.15)'
                  : tapWarn
                    ? 'rgba(245,158,11,0.15)'
                    : palette.surface,
                borderColor: tapDanger
                  ? '#EF4444'
                  : tapWarn
                    ? '#F59E0B'
                    : palette.borderSubtle,
                transform: [{ scale: tapAlertPulse }],
              },
              Shadows.button,
            ]}
          >
            <Ionicons
              name="hand-left"
              size={14}
              color={tapDanger ? '#EF4444' : tapWarn ? '#D97706' : '#0EA5E9'}
            />
            <Text
              style={[
                styles.statBigValue,
                {
                  color: tapDanger ? '#EF4444' : tapWarn ? '#D97706' : palette.textPrimary,
                },
              ]}
            >
              {tapsLeft}
            </Text>
            <Text style={[styles.statMiniLabel, { color: palette.textMuted }]}>
              {tapsLeft === 1 ? 'TAP' : 'TAPS'}
            </Text>
          </Animated.View>

          <View
            style={[
              styles.statPillCard,
              {
                backgroundColor: chainCount >= 2 ? '#F97316' : palette.surface,
                borderColor: chainCount >= 2 ? '#EA580C' : palette.borderSubtle,
              },
              Shadows.button,
            ]}
          >
            <Ionicons
              name="flash"
              size={14}
              color={chainCount >= 2 ? '#FEF08A' : '#F59E0B'}
            />
            <Text
              style={[
                styles.statBigValue,
                { color: chainCount >= 2 ? '#FFFFFF' : palette.textPrimary },
              ]}
            >
              ×{chainCount >= 2 ? chainCount : Math.max(1, bestChain)}
            </Text>
            <Text
              style={[
                styles.statMiniLabel,
                { color: chainCount >= 2 ? 'rgba(255,255,255,0.88)' : palette.textMuted },
              ]}
            >
              {chainCount >= 2 ? 'CHAIN' : 'BEST'}
            </Text>
          </View>
        </View>

        {/* Contextual Hint Pill */}
        {hintId && (
          <View style={styles.hintBanner}>
            <Ionicons name="bulb" size={14} color="#92400E" />
            <Text style={styles.hintBannerText}>
              Glowing tile highlighted — launches ~{hintHits} hit chain!
            </Text>
          </View>
        )}

        {/* Sculpted Multi-Bevel Arcade Board with Pop/Recoil Physics */}
        <View style={styles.boardOuter}>
          <ConfettiBurst active={showConfetti} />
          <Animated.View style={{ transform: [{ scale: boardPop }] }}>
            <LinearGradient
              colors={trayGradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 0, y: 1 }}
              style={[
                styles.boardFrame,
                {
                  width: exactBoardPx + 18,
                  height: exactBoardPx + 18,
                  borderColor:
                    chainCount >= 5
                      ? '#F59E0B'
                      : isDark
                        ? '#2B4A54'
                        : '#CBD5E1',
                },
                Shadows.card,
              ]}
            >
              <View
                style={{
                  width: exactBoardPx,
                  height: exactBoardPx,
                  backgroundColor: socketBedBg,
                  borderRadius: 14,
                  overflow: 'hidden',
                }}
              >
                <SocketGrid size={size} cellPx={cellPx} isDark={isDark} />
                <ArrowBoard
                  remaining={remaining}
                  cellPx={cellPx}
                  hintId={hintId}
                  disabled={isSimulating}
                  dirAnims={dirAnims}
                  hintPulse={hintPulse}
                  onPress={handleTapArrow}
                />
                <FxOverlay
                  cellPx={cellPx}
                  exactBoardPx={exactBoardPx}
                  flyingRef={flyingRef}
                  shardsRef={shardsRef}
                  flashesRef={flashesRef}
                  ringsRef={ringsRef}
                  popsRef={popsRef}
                  fxTick={fxVersion}
                />
              </View>
            </LinearGradient>
          </Animated.View>
        </View>

        {/* Floating Action Dock */}
        <View
          style={[
            styles.actionDock,
            {
              backgroundColor: palette.glassSurfaceStrong,
              borderColor: palette.borderSubtle,
            },
            Shadows.button,
          ]}
        >
          <Pressable
            onPress={() => setShowHowTo(true)}
            style={[styles.dockBtn, { backgroundColor: palette.surfaceLight }]}
          >
            <Ionicons name="help-circle" size={18} color="#0EA5E9" />
            <Text style={[styles.dockLabel, { color: palette.textPrimary }]}>Guide</Text>
          </Pressable>

          <Pressable
            onPress={() => {
              setPickerRangeIdx(Math.min(4, Math.floor((levelNum - 1) / 100)));
              setShowPicker(true);
            }}
            style={[styles.dockBtn, { backgroundColor: palette.surfaceLight }]}
          >
            <Ionicons name="grid" size={17} color={palette.textPrimary} />
            <Text style={[styles.dockLabel, { color: palette.textPrimary }]}>
              {Math.min(unlockedLevel, TOTAL_ARROW_CHAIN_LEVELS)}/500
            </Text>
          </Pressable>

          <Pressable
            onPress={handleHint}
            disabled={hintsLeft === 0}
            style={[
              styles.dockBtn,
              styles.hintDockBtn,
              hintsLeft === 0 && styles.disabled,
            ]}
          >
            <Ionicons name="bulb" size={17} color="#78350F" />
            <Text style={[styles.dockLabel, { color: '#78350F' }]}>Hint ({hintsLeft})</Text>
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
          <View
            style={[
              styles.modalCard,
              { backgroundColor: palette.surface, borderColor: palette.borderSubtle },
            ]}
          >
            <View style={styles.modalHeader}>
              <View>
                <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>How to Play</Text>
                <Text style={[styles.modalSubtitle, { color: palette.textMuted }]}>
                  Master chain reactions across 500 levels
                </Text>
              </View>
              <Pressable onPress={() => setShowHowTo(false)} hitSlop={8}>
                <Ionicons name="close-circle" size={28} color={palette.textMuted} />
              </Pressable>
            </View>

            <View style={styles.guideList}>
              <View style={[styles.guideCard, { backgroundColor: palette.surfaceLight }]}>
                <View style={[styles.previewTile, { backgroundColor: '#0EA5E9', borderBottomColor: '#0369A1' }]}>
                  <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.guideHeading, { color: palette.textPrimary }]}>Tap to Launch</Text>
                  <Text style={[styles.guideDesc, { color: palette.textSecondary }]}>
                    Arrows shoot accurately along their lane and trigger every tile they hit in a domino chain.
                  </Text>
                </View>
              </View>

              <View style={[styles.guideCard, { backgroundColor: palette.surfaceLight }]}>
                <View style={[styles.previewTile, { backgroundColor: '#F43F5E', borderBottomColor: '#BE123C' }]}>
                  <Ionicons name="arrow-up" size={16} color="#FFFFFF" />
                  <View style={[styles.hpCorner, styles.hpCornerHeavy]}>
                    <Text style={styles.hpCornerText}>3</Text>
                  </View>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.guideHeading, { color: palette.textPrimary }]}>Armored Blocks (2 / 3)</Text>
                  <Text style={[styles.guideDesc, { color: palette.textSecondary }]}>
                    Require 2 or 3 chain hits to crack open before launching.
                  </Text>
                </View>
              </View>

              <View style={[styles.guideCard, { backgroundColor: palette.surfaceLight }]}>
                <View style={[styles.previewTile, { backgroundColor: '#F59E0B', borderBottomColor: '#92400E' }]}>
                  <Ionicons name="arrow-forward" size={16} color="#FFFBEB" />
                  <View style={styles.starBadge}>
                    <Text style={styles.starCorner}>★</Text>
                  </View>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.guideHeading, { color: palette.textPrimary }]}>Gold Bonus Tiles</Text>
                  <Text style={[styles.guideDesc, { color: palette.textSecondary }]}>
                    Burst for <Text style={{ fontWeight: '800', color: '#D97706' }}>2× bonus points</Text> and brighter chain blasts.
                  </Text>
                </View>
              </View>

              <View style={[styles.guideCard, { backgroundColor: palette.surfaceLight }]}>
                <View style={[styles.previewTile, { backgroundColor: '#475569', borderBottomColor: '#1E293B' }]}>
                  <Ionicons name="shield" size={17} color="#CBD5E1" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.guideHeading, { color: palette.textPrimary }]}>Stone Shields</Text>
                  <Text style={[styles.guideDesc, { color: palette.textSecondary }]}>
                    Block flying arrows dead in their tracks — route chains around them!
                  </Text>
                </View>
              </View>
            </View>

            <View style={[styles.tipBox, { backgroundColor: isDark ? 'rgba(16,185,129,0.14)' : 'rgba(16,185,129,0.10)' }]}>
              <Ionicons name="sparkles" size={15} color="#10B981" />
              <Text style={[styles.tipText, { color: palette.textSecondary }]}>
                Tap <Text style={{ fontWeight: '800', color: palette.textPrimary }}>Hint</Text> to highlight the single highest-impact arrow on the board.
              </Text>
            </View>

            <Pressable onPress={() => setShowHowTo(false)} style={styles.gotItBtn}>
              <Text style={styles.gotItText}>Got It — Let&apos;s Play!</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* 1–500 Level Selector with Quick Range Tabs */}
      <Modal
        visible={showPicker}
        transparent
        animationType="fade"
        onRequestClose={() => setShowPicker(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              styles.pickerCardHeight,
              { backgroundColor: palette.surface, borderColor: palette.borderSubtle },
            ]}
          >
            <View style={styles.modalHeader}>
              <View>
                <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>
                  Select Level
                </Text>
                <Text style={[styles.modalSubtitle, { color: palette.textMuted }]}>
                  Unlocked {Math.min(TOTAL_ARROW_CHAIN_LEVELS, unlockedLevel)} / {TOTAL_ARROW_CHAIN_LEVELS}
                </Text>
              </View>
              <Pressable onPress={() => setShowPicker(false)} hitSlop={8}>
                <Ionicons name="close-circle" size={28} color={palette.textMuted} />
              </Pressable>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.rangeTabsRow}
            >
              {LEVEL_RANGES.map((range, idx) => {
                const selected = idx === pickerRangeIdx;
                return (
                  <Pressable
                    key={range.label}
                    onPress={() => setPickerRangeIdx(idx)}
                    style={[
                      styles.rangeChip,
                      {
                        backgroundColor: selected ? '#10B981' : palette.surfaceLight,
                        borderColor: selected ? '#059669' : palette.borderSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.rangeChipText,
                        { color: selected ? '#FFFFFF' : palette.textSecondary },
                      ]}
                    >
                      {range.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <ScrollView contentContainerStyle={styles.pickerGrid}>
              {Array.from({ length: activeRange.end - activeRange.start + 1 }, (_, i) => {
                const lvl = activeRange.start + i;
                const locked = lvl > unlockedLevel;
                const active = lvl === levelNum;
                const cleared = lvl < unlockedLevel;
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
                      {
                        backgroundColor: active
                          ? '#10B981'
                          : cleared
                            ? isDark
                              ? 'rgba(16,185,129,0.18)'
                              : 'rgba(16,185,129,0.12)'
                            : palette.surfaceLight,
                        borderColor: active
                          ? '#059669'
                          : cleared
                            ? 'rgba(16,185,129,0.35)'
                            : palette.borderSubtle,
                      },
                      locked && styles.lvlLocked,
                    ]}
                  >
                    {locked ? (
                      <View style={{ alignItems: 'center' }}>
                        <Ionicons name="lock-closed" size={11} color="#94A3B8" />
                        <Text style={styles.lvlLockedText}>{lvl}</Text>
                      </View>
                    ) : (
                      <View style={{ alignItems: 'center' }}>
                        <Text
                          style={[
                            styles.lvlText,
                            { color: active ? '#FFFFFF' : palette.textPrimary },
                          ]}
                        >
                          {lvl}
                        </Text>
                        {cleared && !active && (
                          <Ionicons name="checkmark" size={10} color="#10B981" />
                        )}
                      </View>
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
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : 'Arrow Chain'
        }
        subtitle={
          overlay.mode === 'intro'
            ? `Level ${levelNum} (${diffMeta.label} • ${size}×${size}) — trigger explosive domino chains with ${levelData.maxTaps} taps!`
            : overlay.mode === 'victory'
              ? `Best chain ×${bestChain} • +${tapsLeft * 80} tap bonus (${tapsLeft} left)`
              : overlay.mode === 'paused'
                ? `${clearedCount}/${levelData.totalArrows} arrows cleared • ${tapsLeft} taps remaining`
                : `${arrowsLeft} arrows left • try starting on a denser cluster!`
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
            handleResume();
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
  telemetryWrap: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 8,
    paddingHorizontal: Spacing.md,
    marginTop: 2,
  },
  progressCard: {
    flex: 1,
    borderRadius: Radii.lg,
    borderWidth: 1.2,
    paddingHorizontal: 11,
    paddingVertical: 8,
    justifyContent: 'space-between',
    gap: 5,
  },
  progressTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  diffPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radii.pill,
  },
  diffText: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  pctText: {
    fontSize: 12,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    width: '100%',
    height: 7,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  progressSub: {
    fontSize: 10,
    fontWeight: '700',
  },
  statPillCard: {
    width: 66,
    borderRadius: Radii.lg,
    borderWidth: 1.4,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    gap: 1,
  },
  statBigValue: {
    fontSize: 16,
    fontWeight: '900',
    lineHeight: 19,
    fontVariant: ['tabular-nums'],
  },
  statMiniLabel: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  hintBanner: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: Radii.pill,
    marginTop: 6,
  },
  hintBannerText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#92400E',
  },
  boardOuter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boardFrame: {
    padding: 8,
    borderRadius: 22,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hpCorner: {
    position: 'absolute',
    bottom: 1.5,
    right: 1.5,
    minWidth: 14,
    height: 14,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.85)',
  },
  hpCornerMedium: {
    backgroundColor: '#0F172A',
  },
  hpCornerHeavy: {
    backgroundColor: '#DC2626',
  },
  hpCornerText: {
    color: '#FFFFFF',
    fontSize: 8.5,
    fontWeight: '900',
    lineHeight: 10,
  },
  starBadge: {
    position: 'absolute',
    top: 1,
    right: 2,
  },
  starCorner: {
    color: '#FFFBEB',
    fontSize: 9.5,
    fontWeight: '900',
    textShadowColor: 'rgba(146,64,14,0.8)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 1.5,
  },
  actionDock: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 6,
    borderRadius: Radii.pill,
    borderWidth: 1.4,
    marginHorizontal: Spacing.md,
  },
  dockBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: Radii.pill,
  },
  hintDockBtn: {
    backgroundColor: '#FDE68A',
    borderWidth: 1,
    borderColor: '#F59E0B',
  },
  dockLabel: {
    ...Typography.badge,
    fontSize: 12,
  },
  disabled: {
    opacity: 0.42,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(11,17,20,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  modalCard: {
    width: '100%',
    borderRadius: Radii.xl,
    borderWidth: 1.2,
    padding: Spacing.md,
  },
  pickerCardHeight: {
    maxHeight: '78%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  modalTitle: {
    ...Typography.h3,
  },
  modalSubtitle: {
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 1,
  },
  guideList: {
    gap: 8,
  },
  guideCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: Radii.lg,
  },
  previewTile: {
    width: 40,
    height: 40,
    borderRadius: 11,
    borderTopWidth: 2,
    borderTopColor: 'rgba(255,255,255,0.65)',
    borderBottomWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  guideHeading: {
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 2,
  },
  guideDesc: {
    fontSize: 12,
    lineHeight: 16,
  },
  tipBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: Radii.md,
    marginTop: 10,
  },
  tipText: {
    flex: 1,
    fontSize: 11.5,
    lineHeight: 16,
  },
  gotItBtn: {
    marginTop: 12,
    height: 46,
    borderRadius: Radii.pill,
    backgroundColor: '#10B981',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gotItText: {
    ...Typography.badge,
    color: '#FFFFFF',
    fontSize: 13.5,
  },
  rangeTabsRow: {
    gap: 6,
    paddingBottom: 10,
  },
  rangeChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    borderWidth: 1.2,
  },
  rangeChipText: {
    fontSize: 11,
    fontWeight: '800',
  },
  pickerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    justifyContent: 'center',
    paddingBottom: 14,
  },
  lvlTile: {
    width: 50,
    height: 46,
    borderRadius: 11,
    borderWidth: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lvlLocked: {
    opacity: 0.45,
  },
  lvlLockedText: {
    fontSize: 9,
    color: '#94A3B8',
    fontWeight: '700',
  },
  lvlText: {
    ...Typography.badge,
    fontSize: 13,
  },
});
