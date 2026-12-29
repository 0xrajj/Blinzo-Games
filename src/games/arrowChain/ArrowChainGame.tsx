import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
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
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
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
  findBestChainStart,
  getArrowChainLevel,
  TOTAL_ARROW_CHAIN_LEVELS,
} from './levels';

const SCALE_NOTES = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0];

function playChainTone(chainIdx: number, isGold: boolean) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctor) {
        const ctx = new Ctor();
        const now = ctx.currentTime;
        const base = SCALE_NOTES[Math.min(SCALE_NOTES.length - 1, chainIdx % SCALE_NOTES.length)];
        const freq = isGold ? base * 1.5 : base;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = isGold ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, now);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.18, now + 0.08);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.14, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.18);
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

interface ShockRing {
  id: number;
  x: number;
  y: number;
  r: number;
  color: string;
  opacity: number;
}

interface Spark {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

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
  const [renderTick, setRenderTick] = useState(0);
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

  const rafRef = useRef<number | null>(null);
  const flyingRef = useRef<FlyingArrow[]>([]);
  const ringsRef = useRef<ShockRing[]>([]);
  const sparksRef = useRef<Spark[]>([]);
  const remainingRef = useRef<ChainCell[]>(remaining);
  remainingRef.current = remaining;
  const tapsRef = useRef(tapsLeft);
  tapsRef.current = tapsLeft;
  const scoreRef = useRef(score);
  scoreRef.current = score;
  const chainRef = useRef(0);
  const uidRef = useRef(1);
  const lastFrameRef = useRef(0);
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
      setHintId(null);
      setHintsLeft(3);
      setIsSimulating(false);
      setShowConfetti(false);
      flyingRef.current = [];
      ringsRef.current = [];
      sparksRef.current = [];
      setRenderTick((t) => t + 1);
      setOverlay({ visible: showIntro, mode: 'intro' });
    },
    [clearAllTimeouts, stopLoop]
  );

  const spawnBurst = useCallback((x: number, y: number, color: string, count: number) => {
    ringsRef.current.push({
      id: uidRef.current++,
      x,
      y,
      r: 8,
      color,
      opacity: 0.9,
    });
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = 65 + Math.random() * 140;
      sparksRef.current.push({
        id: uidRef.current++,
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.36 + Math.random() * 0.24,
        color: i % 3 === 0 ? '#FFFFFF' : color,
      });
    }
  }, []);

  const triggerArrow = useCallback(
    (cell: ChainCell) => {
      if (cell.kind === 'blocker') return;
      const cx = (cell.c + 0.5) * cellPx;
      const cy = (cell.r + 0.5) * cellPx;
      const { dr, dc } = DIR_DELTA[cell.dir];
      const launchSpeed = cellPx * 10.5;

      // Remove arrow from remaining board
      const nextRemaining = remainingRef.current.filter((it) => it.id !== cell.id);
      remainingRef.current = nextRemaining;
      setRemaining(nextRemaining);

      // Update chain counter & score
      chainRef.current += 1;
      const chainNow = chainRef.current;
      const isGold = cell.kind === 'gold';
      const pts = Math.round((isGold ? 45 : 20) * (1 + Math.min(chainNow - 1, 14) * 0.2));
      scoreRef.current += pts;
      setScore(scoreRef.current);
      setChainCount(chainNow);
      setBestChain((b) => Math.max(b, chainNow));

      spawnBurst(cx, cy, cell.color, isGold ? 12 : 7);
      playChainTone(chainNow - 1, isGold);
      if (chainNow === 1 || chainNow % 3 === 0) {
        void AudioService.playHaptic(isGold || chainNow >= 6 ? 'medium' : 'light');
      }

      flyingRef.current.push({
        id: uidRef.current++,
        x: cx,
        y: cy,
        vx: dc * launchSpeed,
        vy: dr * launchSpeed,
        dir: cell.dir,
        color: cell.color,
        isGold,
        hitIds: new Set([cell.id]),
      });
    },
    [cellPx, spawnBurst]
  );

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
      }, 420);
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
      }, 360);
    }
  }, [levelNum, recordGameResult, scheduleTimeout, unlockedLevel]);

  const startPhysicsLoop = useCallback(() => {
    if (rafRef.current !== null) return;
    lastFrameRef.current = performance.now();

    const step = (now: number) => {
      if (!mountedRef.current) return;
      const dt = Math.min(0.04, Math.max(0.004, (now - lastFrameRef.current) / 1000));
      lastFrameRef.current = now;

      // Advance flying arrow projectiles & trigger exact domino raycast collisions
      const arrows = flyingRef.current;
      const hitRadius = cellPx * 0.44;
      for (let i = arrows.length - 1; i >= 0; i--) {
        const a = arrows[i];
        // Slight acceleration so launches feel snappy & kinetic
        a.x += a.vx * dt;
        a.y += a.vy * dt;
        a.vx *= 1 + dt * 0.8;
        a.vy *= 1 + dt * 0.8;

        // Check collisions with remaining arrows or stone blockers
        const snapshot = remainingRef.current;
        let hitBlocker = false;
        for (const target of snapshot) {
          if (a.hitIds.has(target.id)) continue;
          const tx = (target.c + 0.5) * cellPx;
          const ty = (target.r + 0.5) * cellPx;
          const dist = Math.hypot(a.x - tx, a.y - ty);
          if (dist <= hitRadius) {
            a.hitIds.add(target.id);
            if (target.kind === 'blocker') {
              spawnBurst(tx, ty, '#94A3B8', 8);
              hitBlocker = true;
              break;
            }
            // Armored multi-hit arrows crack first, then launch when HP hits 0!
            if (target.hp > 1) {
              const cracked = remainingRef.current.map((it) =>
                it.id === target.id ? { ...it, hp: it.hp - 1 } : it
              );
              remainingRef.current = cracked;
              setRemaining(cracked);
              spawnBurst(tx, ty, '#FFFFFF', 5);
              scoreRef.current += 10;
              setScore(scoreRef.current);
              playChainTone(chainRef.current, false);
            } else {
              triggerArrow(target);
            }
          }
        }

        const outOfBounds =
          a.x < -cellPx ||
          a.x > exactBoardPx + cellPx ||
          a.y < -cellPx ||
          a.y > exactBoardPx + cellPx;
        if (hitBlocker || outOfBounds) {
          arrows.splice(i, 1);
        }
      }

      // Advance expanding shockwave rings
      for (let i = ringsRef.current.length - 1; i >= 0; i--) {
        const ring = ringsRef.current[i];
        ring.r += dt * cellPx * 2.2;
        ring.opacity -= dt * 2.4;
        if (ring.opacity <= 0) ringsRef.current.splice(i, 1);
      }

      // Advance burst sparks with light gravity drag
      for (let i = sparksRef.current.length - 1; i >= 0; i--) {
        const sp = sparksRef.current[i];
        sp.life -= dt;
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.vx *= 0.94;
        sp.vy *= 0.94;
        sp.vy += 120 * dt;
        if (sp.life <= 0) sparksRef.current.splice(i, 1);
      }

      setRenderTick((t) => t + 1);

      if (
        flyingRef.current.length > 0 ||
        ringsRef.current.length > 0 ||
        sparksRef.current.length > 0
      ) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = null;
        setIsSimulating(false);
        checkEndConditions();
      }
    };

    rafRef.current = requestAnimationFrame(step);
  }, [cellPx, checkEndConditions, exactBoardPx, spawnBurst, triggerArrow]);

  const handleTapArrow = useCallback(
    (cell: ChainCell) => {
      if (isSimulating || overlay.visible || endedRef.current || cell.kind === 'blocker') return;
      if (tapsRef.current <= 0) return;
      setHintId(null);
      setIsSimulating(true);
      chainRef.current = 0;
      const nextTaps = tapsRef.current - 1;
      tapsRef.current = nextTaps;
      setTapsLeft(nextTaps);
      triggerArrow(cell);
      startPhysicsLoop();
    },
    [isSimulating, overlay.visible, startPhysicsLoop, triggerArrow]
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

  const arrowsLeft = remaining.filter((c) => c.kind !== 'blocker').length;
  const clearedCount = levelData.totalArrows - arrowsLeft;
  const clearedPct = Math.round((clearedCount / Math.max(1, levelData.totalArrows)) * 100);

  // Subtle shadow tint adapting cleanly to Light vs Obsidian Teal Dark Mode
  const boardBg = isDark ? '#101A1F' : '#F1F5F9';
  const slotBg = isDark ? '#18262D' : '#E2E8F0';
  const arrowShadow = isDark ? 'rgba(0,0,0,0.52)' : 'rgba(15,23,42,0.22)';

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

        {/* Progress Bar + Taps Left + Chain Counter */}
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

        {/* Detailed 3D-Shadowed Domino Arrow Board */}
        <View style={styles.boardOuter}>
          <ConfettiBurst active={showConfetti} />
          <View
            style={[
              styles.boardFrame,
              Shadows.floating,
              {
                width: exactBoardPx + 12,
                height: exactBoardPx + 12,
                backgroundColor: boardBg,
                borderColor: palette.borderBright,
              },
            ]}
          >
            {/* Recessed grid slots for crisp depth */}
            <View style={{ width: exactBoardPx, height: exactBoardPx }}>
              {Array.from({ length: size }, (_, r) => (
                <View key={r} style={styles.row}>
                  {Array.from({ length: size }, (_, c) => (
                    <View
                      key={c}
                      style={{
                        width: cellPx,
                        height: cellPx,
                        padding: 3,
                      }}
                    >
                      <View
                        style={{
                          flex: 1,
                          borderRadius: Math.max(8, Math.floor(cellPx * 0.2)),
                          backgroundColor: slotBg,
                        }}
                      />
                    </View>
                  ))}
                </View>
              ))}

              {/* Remaining clickable shadowed Arrow & Blocker tiles */}
              {remaining.map((cell) => {
                const pad = 3;
                const tileW = cellPx - pad * 2;
                const deg = DIR_DELTA[cell.dir].deg;
                const isHint = hintId === cell.id;
                const isBlocker = cell.kind === 'blocker';
                const isGold = cell.kind === 'gold';

                return (
                  <Pressable
                    key={cell.id}
                    disabled={isBlocker || isSimulating}
                    onPress={() => handleTapArrow(cell)}
                    style={({ pressed }) => [
                      styles.tileWrap,
                      {
                        left: cell.c * cellPx + pad,
                        top: cell.r * cellPx + pad,
                        width: tileW,
                        height: tileW,
                        transform: [{ scale: pressed ? 0.9 : isHint ? 1.06 : 1 }],
                      },
                    ]}
                  >
                    {/* Crisp cast drop shadow beneath each tile */}
                    <View
                      style={{
                        position: 'absolute',
                        top: 3,
                        left: 1,
                        right: -1,
                        bottom: -3,
                        borderRadius: Math.max(8, Math.floor(tileW * 0.22)),
                        backgroundColor: arrowShadow,
                      }}
                    />
                    <View
                      style={[
                        styles.tileFace,
                        {
                          borderRadius: Math.max(8, Math.floor(tileW * 0.22)),
                          backgroundColor: isBlocker
                            ? '#475569'
                            : isGold
                              ? '#F59E0B'
                              : cell.color,
                          borderColor: isHint
                            ? '#FFFFFF'
                            : isGold
                              ? '#FEF08A'
                              : 'rgba(255,255,255,0.34)',
                          borderWidth: isHint ? 3 : 1.5,
                        },
                      ]}
                    >
                      {/* Glossy top specular bevel */}
                      <View
                        style={{
                          position: 'absolute',
                          top: 2,
                          left: 4,
                          right: 4,
                          height: '32%',
                          borderRadius: 6,
                          backgroundColor: 'rgba(255,255,255,0.22)',
                        }}
                      />
                      {isBlocker ? (
                        <Ionicons name="shield" size={Math.floor(tileW * 0.48)} color="#CBD5E1" />
                      ) : (
                        <View style={{ transform: [{ rotate: `${deg}deg` }] }}>
                          <Svg
                            width={Math.floor(tileW * 0.66)}
                            height={Math.floor(tileW * 0.66)}
                            viewBox="0 0 24 24"
                          >
                            {/* Subtle arrow shadow offset */}
                            <Path
                              d="M4 13 L18 13 M13 8 L18.5 13 L13 18"
                              stroke="rgba(0,0,0,0.25)"
                              strokeWidth={3.4}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              fill="none"
                            />
                            {/* Crisp white directional arrow */}
                            <Path
                              d="M4 12 L18 12 M13 7 L18.5 12 L13 17"
                              stroke="#FFFFFF"
                              strokeWidth={3.2}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              fill="none"
                            />
                          </Svg>
                        </View>
                      )}
                      {isGold && (
                        <View style={styles.goldStarBadge}>
                          <Ionicons name="star" size={9} color="#78350F" />
                        </View>
                      )}
                      {!isBlocker && cell.hp > 1 && (
                        <View
                          style={[
                            styles.hpBadge,
                            cell.hp >= 3 ? { backgroundColor: '#DC2626' } : null,
                          ]}
                        >
                          <Text style={styles.hpText}>{cell.hp}</Text>
                        </View>
                      )}
                    </View>
                  </Pressable>
                );
              })}

              {/* Real-time SVG VFX Layer: Flying Arrows with Shadows, Trails, Shockwaves & Sparks */}
              {renderTick >= 0 &&
                (flyingRef.current.length > 0 ||
                  ringsRef.current.length > 0 ||
                  sparksRef.current.length > 0) && (
                  <Svg
                    pointerEvents="none"
                    width={exactBoardPx}
                    height={exactBoardPx}
                    style={styles.fxLayer}
                  >
                    {ringsRef.current.map((ring) => (
                      <Circle
                        key={ring.id}
                        cx={ring.x}
                        cy={ring.y}
                        r={ring.r}
                        stroke={ring.color}
                        strokeWidth={3}
                        fill="none"
                        opacity={Math.max(0, ring.opacity)}
                      />
                    ))}
                    {sparksRef.current.map((sp) => (
                      <Circle
                        key={sp.id}
                        cx={sp.x}
                        cy={sp.y}
                        r={Math.max(1.5, sp.life * 7)}
                        fill={sp.color}
                        opacity={Math.max(0, sp.life * 2)}
                      />
                    ))}
                    {flyingRef.current.map((a) => {
                      const { dr, dc } = DIR_DELTA[a.dir];
                      const tailX = a.x - dc * cellPx * 0.8;
                      const tailY = a.y - dr * cellPx * 0.8;
                      return (
                        <React.Fragment key={a.id}>
                          {/* Cast shadow of flying arrow */}
                          <Line
                            x1={tailX + 3}
                            y1={tailY + 6}
                            x2={a.x + 3}
                            y2={a.y + 6}
                            stroke="rgba(0,0,0,0.32)"
                            strokeWidth={8}
                            strokeLinecap="round"
                          />
                          {/* Glowing kinetic trail */}
                          <Line
                            x1={tailX}
                            y1={tailY}
                            x2={a.x}
                            y2={a.y}
                            stroke={a.color}
                            strokeWidth={7}
                            strokeLinecap="round"
                            opacity={0.78}
                          />
                          {/* Bright projectile head */}
                          <Circle cx={a.x} cy={a.y} r={8.5} fill={a.isGold ? '#FEF08A' : '#FFFFFF'} />
                          <Circle cx={a.x} cy={a.y} r={5} fill={a.color} />
                        </React.Fragment>
                      );
                    })}
                  </Svg>
                )}
            </View>
          </View>
        </View>

        {/* Bottom Controls */}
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
                  <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
                </View>
                <Text style={[styles.guideText, { color: palette.textSecondary }]}>
                  <Text style={{ fontWeight: '800', color: palette.textPrimary }}>Tap an arrow</Text> to launch it. Every arrow it hits fires automatically in a domino chain reaction!
                </Text>
              </View>
              <View style={styles.guideRow}>
                <View style={[styles.guideIcon, { backgroundColor: '#0F172A', borderWidth: 1.5, borderColor: '#FFFFFF' }]}>
                  <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 13 }}>2</Text>
                </View>
                <Text style={[styles.guideText, { color: palette.textSecondary }]}>
                  <Text style={{ fontWeight: '800', color: palette.textPrimary }}>Armored blocks (2 / 3)</Text> need multiple chain hits to crack and launch — plan bigger combos!
                </Text>
              </View>
              <View style={styles.guideRow}>
                <View style={[styles.guideIcon, { backgroundColor: '#F59E0B' }]}>
                  <Ionicons name="star" size={16} color="#FEF08A" />
                </View>
                <Text style={[styles.guideText, { color: palette.textSecondary }]}>
                  <Text style={{ fontWeight: '800', color: palette.textPrimary }}>Gold arrows</Text> give <Text style={{ fontWeight: '800', color: '#F59E0B' }}>2× bonus points</Text>.
                </Text>
              </View>
              <View style={styles.guideRow}>
                <View style={[styles.guideIcon, { backgroundColor: '#475569' }]}>
                  <Ionicons name="shield" size={16} color="#CBD5E1" />
                </View>
                <Text style={[styles.guideText, { color: palette.textSecondary }]}>
                  <Text style={{ fontWeight: '800', color: palette.textPrimary }}>Stone shields</Text> stop flying arrows — clear around them to reach every corner.
                </Text>
              </View>
              <View style={styles.guideRow}>
                <View style={[styles.guideIcon, { backgroundColor: '#10B981' }]}>
                  <Ionicons name="bulb" size={16} color="#FFFFFF" />
                </View>
                <Text style={[styles.guideText, { color: palette.textSecondary }]}>
                  Use <Text style={{ fontWeight: '800', color: palette.textPrimary }}>Hint</Text> to highlight the best arrow to tap. Clear all arrows before running out of taps to unlock the next level (1–500)!
                </Text>
              </View>
            </View>
            <Pressable
              onPress={() => setShowHowTo(false)}
              style={styles.gotItBtn}
            >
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
            ? 'Tap ONE arrow to launch a glowing domino chain reaction! Gold arrows give 2× bonus.'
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
  row: {
    flexDirection: 'row',
  },
  tileWrap: {
    position: 'absolute',
  },
  tileFace: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  goldStarBadge: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#FEF08A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hpBadge: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    minWidth: 15,
    height: 15,
    borderRadius: 8,
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  hpText: {
    color: '#FFFFFF',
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
  fxLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  toolsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: Spacing.md,
  },
  toolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 18,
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
    fontSize: 12,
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
