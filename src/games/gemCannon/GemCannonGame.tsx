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
import Svg, {
  Circle,
  Defs,
  G,
  Polygon,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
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
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';
import {
  GemCannonLevel,
  GemPeg,
  getGemCannonLevel,
  TOTAL_GEM_CANNON_LEVELS,
} from './levels';

const BALL_R = 9;
const PEG_R = 11.5;
const GRAVITY = 560;
const SHOT_SPEED = 520;
const RESTITUTION = 0.84;

const SCALE_NOTES = [293.66, 329.63, 392.0, 440.0, 493.88, 587.33, 659.25, 783.99, 880.0];
let sharedWebCtx: AudioContext | null = null;
let lastHitAt = 0;

function playPegSound(kind: 'target' | 'blue' | 'gold' | 'bumper' | 'bucket' | 'fire', combo = 0) {
  const nowMs = Date.now();
  if (kind !== 'fire' && kind !== 'bucket' && nowMs - lastHitAt < 40) return;
  lastHitAt = nowMs;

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
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        if (kind === 'fire') {
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(220, now);
          osc.frequency.exponentialRampToValueAtTime(110, now + 0.08);
          gain.gain.setValueAtTime(0.11, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        } else if (kind === 'bucket') {
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(523.25, now);
          osc.frequency.exponentialRampToValueAtTime(1046.5, now + 0.16);
          gain.gain.setValueAtTime(0.12, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        } else if (kind === 'bumper') {
          osc.type = 'square';
          osc.frequency.setValueAtTime(180, now);
          gain.gain.setValueAtTime(0.05, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
        } else {
          const base = SCALE_NOTES[combo % SCALE_NOTES.length];
          const freq = kind === 'gold' ? base * 1.5 : kind === 'target' ? base * 1.2 : base;
          osc.type = kind === 'gold' ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(freq, now);
          osc.frequency.exponentialRampToValueAtTime(freq * 1.06, now + 0.08);
          gain.gain.setValueAtTime(0.09, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        }
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.24);
        return;
      }
    } catch {
      // Fallback below
    }
  }
  if (kind === 'bucket' || kind === 'gold') AudioService.playEffect('coin');
  else if (kind === 'fire') AudioService.playEffect('tap');
  else AudioService.playEffect('pop');
}

interface BallState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  active: boolean;
  age: number;
  lowSpeedTime: number;
  trail: { x: number; y: number }[];
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  life: number;
}

interface Callout {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

export function GemCannonGame() {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const { recordGameResult, gameProgress } = useBlinzo();
  const savedLevel = Math.max(1, gameProgress.gemCannon?.unlockedLevel ?? 1);
  const { scheduleTimeout, clearAllTimeouts } = useTimeoutRegistry();

  const boardW = Math.min(width - 18, 430);
  const boardH = Math.min(Math.max(height - 260, 390), 540);
  const cannonX = boardW / 2;
  const cannonY = 30;
  const bucketW = 74;
  const bucketY = boardH - 22;

  const [levelNum, setLevelNum] = useState(savedLevel);
  const [unlockedLevel, setUnlockedLevel] = useState(savedLevel);
  const [levelData, setLevelData] = useState<GemCannonLevel>(() =>
    getGemCannonLevel(savedLevel)
  );
  const [score, setScore] = useState(0);
  const [ballsLeft, setBallsLeft] = useState(() => getGemCannonLevel(savedLevel).ballsAllowed);
  const [targetsLeft, setTargetsLeft] = useState(() => getGemCannonLevel(savedLevel).targetCount);
  const [showPicker, setShowPicker] = useState(false);
  const [showHowTo, setShowHowTo] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
    stars?: number;
  }>({ visible: true, mode: 'intro' });

  useEffect(() => {
    setUnlockedLevel((prev) => Math.max(prev, savedLevel));
  }, [savedLevel]);

  const [frame, setFrame] = useState(() => ({
    aimAngle: Math.PI / 2,
    bucketX: boardW / 2,
    ball: null as BallState | null,
    pegs: getGemCannonLevel(savedLevel).pegs,
    sparks: [] as Spark[],
    callouts: [] as Callout[],
  }));

  const simRef = useRef({
    aimAngle: Math.PI / 2,
    bucketX: boardW / 2,
    bucketDir: 1,
    ball: null as BallState | null,
    pegs: getGemCannonLevel(savedLevel).pegs.map((p) => ({ ...p })),
    sparks: [] as Spark[],
    callouts: [] as Callout[],
    ballsLeft: getGemCannonLevel(savedLevel).ballsAllowed,
    score: 0,
    combo: 0,
    uid: 1,
    ended: false,
    lastTime: 0,
  });

  const levelRef = useRef(levelData);
  levelRef.current = levelData;
  const overlayRef = useRef(overlay);
  overlayRef.current = overlay;
  const boardRef = useRef<React.ComponentRef<typeof View>>(null);

  useAppStatePause(() => {
    clearAllTimeouts();
    setOverlay((prev) => (prev.visible ? prev : { visible: true, mode: 'paused' }));
  }, !overlay.visible);

  const spawnSparks = useCallback((x: number, y: number, color: string, count = 8) => {
    const s = simRef.current;
    for (let i = 0; i < count && s.sparks.length < 30; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const spd = 70 + Math.random() * 140;
      s.sparks.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: 2.5 + Math.random() * 2.5,
        color: i % 2 === 0 ? '#FFFFFF' : color,
        life: 1,
      });
    }
  }, []);

  const spawnCallout = useCallback((x: number, y: number, text: string, color: string) => {
    const s = simRef.current;
    if (s.callouts.length >= 4) s.callouts.shift();
    s.callouts.push({ id: s.uid++, x, y, text, color, life: 1 });
  }, []);

  const loadLevel = useCallback(
    (lvl: number, showIntro = false) => {
      clearAllTimeouts();
      const clamped = Math.max(1, Math.min(TOTAL_GEM_CANNON_LEVELS, lvl));
      const data = getGemCannonLevel(clamped);
      setLevelNum(clamped);
      setLevelData(data);
      levelRef.current = data;
      setScore(0);
      setBallsLeft(data.ballsAllowed);
      setTargetsLeft(data.targetCount);
      setShowConfetti(false);

      simRef.current = {
        aimAngle: Math.PI / 2,
        bucketX: boardW / 2,
        bucketDir: 1,
        ball: null,
        pegs: data.pegs.map((p) => ({ ...p })),
        sparks: [],
        callouts: [],
        ballsLeft: data.ballsAllowed,
        score: 0,
        combo: 0,
        uid: simRef.current.uid + 1,
        ended: false,
        lastTime: 0,
      };
      setFrame({
        aimAngle: Math.PI / 2,
        bucketX: boardW / 2,
        ball: null,
        pegs: simRef.current.pegs.slice(),
        sparks: [],
        callouts: [],
      });
      setOverlay({ visible: showIntro, mode: 'intro' });
    },
    [boardW, clearAllTimeouts]
  );

  const finishTurn = useCallback(() => {
    const s = simRef.current;
    const lvl = levelRef.current;

    // Clear all lit pegs with sparkle pop!
    let clearedNow = 0;
    for (const p of s.pegs) {
      if (p.lit && !p.cleared) {
        p.cleared = true;
        clearedNow++;
        const px = p.nx * boardW;
        const py = p.ny * boardH;
        const col = p.kind === 'target' ? '#F97316' : p.kind === 'gold' ? '#FACC15' : '#0EA5E9';
        spawnSparks(px, py, col, 6);
      }
    }
    if (clearedNow > 0) {
      s.score += clearedNow * 10;
      setScore(s.score);
    }

    const remainingTargets = s.pegs.filter((p) => p.kind === 'target' && !p.cleared).length;
    setTargetsLeft(remainingTargets);

    if (remainingTargets === 0 && !s.ended) {
      s.ended = true;
      const bonus = s.ballsLeft * 100;
      const finalScore = s.score + bonus;
      const stars = s.ballsLeft >= 3 ? 3 : s.ballsLeft >= 1 ? 2 : 1;
      const nextUnlock = Math.max(unlockedLevel, Math.min(TOTAL_GEM_CANNON_LEVELS, lvl.level + 1));
      setScore(finalScore);
      setUnlockedLevel(nextUnlock);
      setShowConfetti(true);
      AudioService.playEffect('victory');
      void AudioService.playHaptic('success');
      void recordGameResult({
        gameId: 'gemCannon',
        score: finalScore,
        coinsEarned: lvl.rewardCoins,
        levelCompleted: lvl.level,
        won: true,
      });
      scheduleTimeout(() => {
        setOverlay({
          visible: true,
          mode: 'victory',
          coinsEarned: lvl.rewardCoins,
          stars,
        });
      }, 460);
    } else if (s.ballsLeft <= 0 && !s.ended) {
      s.ended = true;
      AudioService.playEffect('gameover');
      void recordGameResult({
        gameId: 'gemCannon',
        score: s.score,
        coinsEarned: 5,
        won: false,
      });
      scheduleTimeout(() => {
        setOverlay({ visible: true, mode: 'gameover', coinsEarned: 5 });
      }, 360);
    }
  }, [boardH, boardW, recordGameResult, scheduleTimeout, spawnSparks, unlockedLevel]);

  const aimAtLocal = useCallback(
    (lx: number, ly: number) => {
      if (overlayRef.current.visible || simRef.current.ball) return;
      const dx = lx - cannonX;
      const dy = Math.max(24, ly - cannonY);
      const ang = Math.atan2(dy, dx);
      // Clamp cleanly inside downward firing cone (18°..162°)
      simRef.current.aimAngle = Math.max(0.32, Math.min(Math.PI - 0.32, ang));
    },
    [cannonX, cannonY]
  );

  const fireBall = useCallback(() => {
    const s = simRef.current;
    if (overlayRef.current.visible || s.ended || s.ball || s.ballsLeft <= 0) return;

    s.ballsLeft -= 1;
    setBallsLeft(s.ballsLeft);
    s.combo = 0;

    const ang = s.aimAngle;
    s.ball = {
      x: cannonX + Math.cos(ang) * 26,
      y: cannonY + Math.sin(ang) * 26,
      vx: Math.cos(ang) * SHOT_SPEED,
      vy: Math.sin(ang) * SHOT_SPEED,
      active: true,
      age: 0,
      lowSpeedTime: 0,
      trail: [],
    };
    playPegSound('fire');
    void AudioService.playHaptic('light');
  }, [cannonX, cannonY]);

  // Main frame-budgeted physics loop
  useEffect(() => {
    let rafId = 0;
    let lastPaint = 0;

    const tick = (now: number) => {
      const s = simRef.current;
      const dt = s.lastTime === 0 ? 0.016 : Math.min(0.032, Math.max(0.008, (now - s.lastTime) / 1000));
      s.lastTime = now;

      if (!overlayRef.current.visible && !s.ended) {
        // Move bonus bucket smoothly back & forth
        s.bucketX += s.bucketDir * 115 * dt;
        if (s.bucketX < bucketW / 2 + 12) {
          s.bucketX = bucketW / 2 + 12;
          s.bucketDir = 1;
        } else if (s.bucketX > boardW - bucketW / 2 - 12) {
          s.bucketX = boardW - bucketW / 2 - 12;
          s.bucketDir = -1;
        }

        // Step active ball with 2 substeps for crisp zero-tunneling bounces
        if (s.ball) {
          const b = s.ball;
          const prevY = b.y;
          b.age += dt;
          b.trail.push({ x: b.x, y: b.y });
          if (b.trail.length > 5) b.trail.shift();

          const subDt = dt / 2;
          for (let sub = 0; sub < 2; sub++) {
            b.vy += GRAVITY * subDt;
            b.x += b.vx * subDt;
            b.y += b.vy * subDt;

            // Side wall bounces
            if (b.x < BALL_R + 5) {
              b.x = BALL_R + 5;
              b.vx = Math.abs(b.vx) * 0.88;
            } else if (b.x > boardW - BALL_R - 5) {
              b.x = boardW - BALL_R - 5;
              b.vx = -Math.abs(b.vx) * 0.88;
            }
            // Top wall bounce
            if (b.y < BALL_R + 5) {
              b.y = BALL_R + 5;
              b.vy = Math.abs(b.vy) * 0.85;
            }

            // Peg collisions
            const minDist = BALL_R + PEG_R;
            for (const p of s.pegs) {
              if (p.cleared) continue;
              const px = p.nx * boardW;
              const py = p.ny * boardH;
              const dx = b.x - px;
              const dy = b.y - py;
              const dist = Math.hypot(dx, dy);
              if (dist > 0 && dist < minDist) {
                const nx = dx / dist;
                const ny = dy / dist;
                b.x = px + nx * (minDist + 0.5);
                b.y = py + ny * (minDist + 0.5);
                const dot = b.vx * nx + b.vy * ny;
                if (dot < 0) {
                  b.vx = (b.vx - 2 * dot * nx) * RESTITUTION;
                  b.vy = (b.vy - 2 * dot * ny) * RESTITUTION;
                  if (Math.abs(b.vx) < 18) b.vx += (Math.random() < 0.5 ? -1 : 1) * 34;
                }

                if (p.kind === 'bumper') {
                  b.vx *= 1.1;
                  b.vy *= 1.1;
                  spawnSparks(px, py, '#CBD5E1', 6);
                  playPegSound('bumper');
                } else if (!p.lit) {
                  p.lit = true;
                  s.combo += 1;
                  const pts = p.kind === 'gold' ? 100 : p.kind === 'target' ? 50 : 20;
                  s.score += pts;
                  setScore(s.score);
                  const col = p.kind === 'target' ? '#F97316' : p.kind === 'gold' ? '#FACC15' : '#0EA5E9';
                  spawnSparks(px, py, col, p.kind === 'gold' ? 12 : 7);
                  if (p.kind === 'gold') spawnCallout(px, py - 14, '+100!', '#D97706');
                  else if (p.kind === 'target') spawnCallout(px, py - 14, '+50', '#EA580C');
                  playPegSound(p.kind, s.combo);
                  void AudioService.playHaptic('light');
                }
              }
            }
          }

          // Anti-stall & infinite-bounce safety
          const spd = Math.hypot(b.vx, b.vy);
          if (spd < 48) b.lowSpeedTime += dt;
          else b.lowSpeedTime = 0;
          if (b.lowSpeedTime > 1.1 || b.age > 9.5) {
            s.ball = null;
            finishTurn();
          } else if (
            // Swept Bonus Bucket catch so fast orbs never ghost through!
            prevY <= bucketY + 14 &&
            b.y >= bucketY - 12 &&
            Math.abs(b.x - s.bucketX) <= bucketW / 2 + 4
          ) {
            s.ball = null;
            s.ballsLeft += 1;
            setBallsLeft(s.ballsLeft);
            spawnSparks(s.bucketX, bucketY, '#10B981', 14);
            spawnCallout(s.bucketX, bucketY - 26, '+1 BALL!', '#059669');
            playPegSound('bucket');
            void AudioService.playHaptic('success');
            finishTurn();
          } else if (b.y > boardH + 26) {
            s.ball = null;
            finishTurn();
          }
        }
      }

      // Sparks & callouts
      for (let i = s.sparks.length - 1; i >= 0; i--) {
        const sp = s.sparks[i];
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.vy += 260 * dt;
        sp.life -= dt * 2.5;
        if (sp.life <= 0) s.sparks.splice(i, 1);
      }
      for (let i = s.callouts.length - 1; i >= 0; i--) {
        const c = s.callouts[i];
        c.y -= dt * 40;
        c.life -= dt * 1.6;
        if (c.life <= 0) s.callouts.splice(i, 1);
      }

      if (now - lastPaint >= 15) {
        lastPaint = now;
        setFrame({
          aimAngle: s.aimAngle,
          bucketX: s.bucketX,
          ball: s.ball ? { ...s.ball } : null,
          pegs: s.pegs.slice(),
          sparks: s.sparks.slice(),
          callouts: s.callouts.slice(),
        });
      }

      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [boardH, boardW, bucketW, bucketY, finishTurn, spawnCallout, spawnSparks]);

  // Dotted aim trajectory preview
  const aimDots = [];
  if (!frame.ball && !overlay.visible) {
    let ax = cannonX + Math.cos(frame.aimAngle) * 28;
    let ay = cannonY + Math.sin(frame.aimAngle) * 28;
    let avx = Math.cos(frame.aimAngle) * SHOT_SPEED;
    let avy = Math.sin(frame.aimAngle) * SHOT_SPEED;
    for (let i = 0; i < 10; i++) {
      const dtStep = 0.045;
      avy += GRAVITY * dtStep;
      ax += avx * dtStep;
      ay += avy * dtStep;
      if (ax < BALL_R + 4) {
        ax = BALL_R + 4;
        avx = Math.abs(avx) * 0.88;
      } else if (ax > boardW - BALL_R - 4) {
        ax = boardW - BALL_R - 4;
        avx = -Math.abs(avx) * 0.88;
      }
      aimDots.push({ x: ax, y: ay, op: 0.78 - i * 0.068 });
    }
  }

  const clearedTargets = levelData.targetCount - targetsLeft;
  const pct = Math.round((clearedTargets / Math.max(1, levelData.targetCount)) * 100);
  const barrelDeg = (frame.aimAngle * 180) / Math.PI - 90;

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Gem Cannon"
          levelLabel={levelData.isBoss ? `BOSS ${levelNum}` : `LV ${levelNum}`}
          score={score}
          accentColor="#F97316"
          onPause={() => setOverlay({ visible: true, mode: 'paused' })}
          onRestart={() => loadLevel(levelNum, false)}
        />

        {/* Top Telemetry Bar */}
        <View style={styles.topDeck}>
          <View style={[styles.progressCard, Shadows.button]}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardLabel}>
                GEMS: {clearedTargets} / {levelData.targetCount}
              </Text>
              <Text style={styles.pctText}>{pct}%</Text>
            </View>
            <View style={styles.track}>
              <LinearGradient
                colors={['#F97316', '#FACC15']}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={[styles.fill, { width: `${Math.max(4, pct)}%` }]}
              />
            </View>
          </View>

          <View style={[styles.ballCard, Shadows.button, ballsLeft <= 2 && styles.ballCardLow]}>
            <Ionicons name="ellipse" size={14} color={ballsLeft <= 2 ? '#EF4444' : '#0EA5E9'} />
            <Text style={[styles.ballBig, ballsLeft <= 2 && { color: '#EF4444' }]}>
              {ballsLeft}
            </Text>
            <Text style={styles.ballMini}>{ballsLeft === 1 ? 'BALL' : 'BALLS'}</Text>
          </View>
        </View>

        {/* Bright Toybox Peg Board */}
        <View style={styles.stageOuter}>
          <ConfettiBurst active={showConfetti} />
          <View
            ref={boardRef}
            onStartShouldSetResponder={() => true}
            onMoveShouldSetResponder={() => true}
            onResponderGrant={(e) => aimAtLocal(e.nativeEvent.locationX, e.nativeEvent.locationY)}
            onResponderMove={(e) => {
              if (Platform.OS === 'web') {
                boardRef.current?.measureInWindow((wx: number, wy: number) => {
                  aimAtLocal(e.nativeEvent.pageX - wx, e.nativeEvent.pageY - wy);
                });
              } else {
                aimAtLocal(e.nativeEvent.locationX, e.nativeEvent.locationY);
              }
            }}
            onResponderRelease={fireBall}
            style={[styles.board, { width: boardW, height: boardH }, Shadows.card]}
          >
            <Svg width={boardW} height={boardH} pointerEvents="none">
              <Defs>
                <RadialGradient id="boardBg" cx="50%" cy="18%" r="88%">
                  <Stop offset="0%" stopColor="#FFFBEB" />
                  <Stop offset="58%" stopColor="#EFF6FF" />
                  <Stop offset="100%" stopColor="#DBEAFE" />
                </RadialGradient>
                <RadialGradient id="pegTarget" cx="35%" cy="32%" r="70%">
                  <Stop offset="0%" stopColor="#FED7AA" />
                  <Stop offset="45%" stopColor="#F97316" />
                  <Stop offset="100%" stopColor="#9A3412" />
                </RadialGradient>
                <RadialGradient id="pegGold" cx="35%" cy="32%" r="70%">
                  <Stop offset="0%" stopColor="#FEF9C3" />
                  <Stop offset="48%" stopColor="#FACC15" />
                  <Stop offset="100%" stopColor="#A16207" />
                </RadialGradient>
                <RadialGradient id="pegBlue" cx="35%" cy="32%" r="70%">
                  <Stop offset="0%" stopColor="#BAE6FD" />
                  <Stop offset="48%" stopColor="#0EA5E9" />
                  <Stop offset="100%" stopColor="#0369A1" />
                </RadialGradient>
                <RadialGradient id="pegBumper" cx="35%" cy="32%" r="70%">
                  <Stop offset="0%" stopColor="#CBD5E1" />
                  <Stop offset="55%" stopColor="#475569" />
                  <Stop offset="100%" stopColor="#0F172A" />
                </RadialGradient>
                <RadialGradient id="pearlOrb" cx="32%" cy="30%" r="70%">
                  <Stop offset="0%" stopColor="#FFFFFF" />
                  <Stop offset="58%" stopColor="#E0F2FE" />
                  <Stop offset="100%" stopColor="#0284C7" />
                </RadialGradient>
              </Defs>

              <Rect x={0} y={0} width={boardW} height={boardH} fill="url(#boardBg)" />
              {/* Subtle arcade cabinet brass corner bolts & side rails */}
              <Rect x={0} y={0} width={5} height={boardH} fill="rgba(148,163,184,0.35)" />
              <Rect x={boardW - 5} y={0} width={5} height={boardH} fill="rgba(148,163,184,0.35)" />
              <Circle cx={13} cy={13} r={3.2} fill="#CBD5E1" stroke="#64748B" strokeWidth={1} />
              <Circle cx={boardW - 13} cy={13} r={3.2} fill="#CBD5E1" stroke="#64748B" strokeWidth={1} />

              {/* Aim trajectory preview dots */}
              {aimDots.map((d, i) => (
                <Circle key={`ad-${i}`} cx={d.x} cy={d.y} r={3.6 - i * 0.14} fill="#F97316" opacity={d.op} />
              ))}

              {/* Faceted Jewel Gem Pegs */}
              {frame.pegs.map((p) => {
                if (p.cleared) return null;
                const px = p.nx * boardW;
                const py = p.ny * boardH;
                const fillGrad =
                  p.kind === 'target'
                    ? 'url(#pegTarget)'
                    : p.kind === 'gold'
                      ? 'url(#pegGold)'
                      : p.kind === 'bumper'
                        ? 'url(#pegBumper)'
                        : 'url(#pegBlue)';
                const glowCol =
                  p.kind === 'target'
                    ? 'rgba(249,115,22,0.38)'
                    : p.kind === 'gold'
                      ? 'rgba(250,204,21,0.48)'
                      : 'rgba(14,165,233,0.32)';
                const rad = p.kind === 'bumper' ? PEG_R + 2 : PEG_R;
                return (
                  <G key={p.id}>
                    {/* Drop shadow */}
                    <Circle cx={px} cy={py + 2.8} r={rad} fill="rgba(15,23,42,0.16)" />
                    {p.lit && <Circle cx={px} cy={py} r={rad + 6.5} fill={glowCol} />}
                    <Circle
                      cx={px}
                      cy={py}
                      r={rad}
                      fill={fillGrad}
                      stroke={p.lit ? '#FEF08A' : '#FFFFFF'}
                      strokeWidth={p.lit ? 3 : 2}
                    />
                    {p.kind === 'bumper' ? (
                      <Circle cx={px} cy={py} r={3.5} fill="#CBD5E1" stroke="#1E293B" strokeWidth={1} />
                    ) : (
                      <Circle cx={px - 3.2} cy={py - 3.8} r={3.1} fill="rgba(255,255,255,0.68)" />
                    )}
                  </G>
                );
              })}

              {/* Moving Bonus Catch Bucket (metallic emerald basket) */}
              <G>
                <Polygon
                  points={`${frame.bucketX - bucketW / 2 - 4},${bucketY - 9} ${frame.bucketX + bucketW / 2 + 4},${bucketY - 9} ${frame.bucketX + bucketW / 2 - 6},${bucketY + 11} ${frame.bucketX - bucketW / 2 + 6},${bucketY + 11}`}
                  fill="#10B981"
                  stroke="#FFFFFF"
                  strokeWidth={2.2}
                />
                <Rect
                  x={frame.bucketX - bucketW / 2 - 5}
                  y={bucketY - 11}
                  width={bucketW + 10}
                  height={6}
                  rx={3}
                  fill="#047857"
                  stroke="#A7F3D0"
                  strokeWidth={1}
                />
                <Circle cx={frame.bucketX} cy={bucketY + 2} r={2.8} fill="#FEF08A" />
              </G>

              {/* High-detail Golden Cannon Turret */}
              <G transform={`rotate(${barrelDeg}, ${cannonX}, ${cannonY})`}>
                <Rect x={cannonX - 9.5} y={cannonY} width={19} height={27} rx={6} fill="#1E293B" stroke="#FFFFFF" strokeWidth={1.8} />
                <Rect x={cannonX - 5} y={cannonY + 3} width={4} height={21} rx={2} fill="rgba(255,255,255,0.2)" />
                {/* Golden muzzle ring */}
                <Rect x={cannonX - 11.5} y={cannonY + 24} width={23} height={5.5} rx={2.8} fill="#F59E0B" stroke="#FEF08A" strokeWidth={1.2} />
              </G>
              <Circle cx={cannonX} cy={cannonY} r={17.5} fill="#334155" stroke="#CBD5E1" strokeWidth={1.6} />
              <Circle cx={cannonX} cy={cannonY} r={14} fill="url(#pegGold)" stroke="#FFFFFF" strokeWidth={2} />
              <Circle cx={cannonX - 3.5} cy={cannonY - 4} r={3.8} fill="rgba(255,255,255,0.62)" />

              {/* Flying Pearl Orb + Fading Energy Trail */}
              {frame.ball && (
                <G>
                  {frame.ball.trail.map((tr, i) => (
                    <Circle
                      key={`tr-${i}`}
                      cx={tr.x}
                      cy={tr.y}
                      r={BALL_R * (0.38 + i * 0.11)}
                      fill="#38BDF8"
                      opacity={0.08 + i * 0.08}
                    />
                  ))}
                  <Circle cx={frame.ball.x} cy={frame.ball.y} r={BALL_R + 4.5} fill="rgba(14,165,233,0.26)" />
                  <Circle cx={frame.ball.x} cy={frame.ball.y} r={BALL_R} fill="url(#pearlOrb)" stroke="#0284C7" strokeWidth={1.8} />
                  <Circle cx={frame.ball.x - 2.6} cy={frame.ball.y - 2.8} r={2.6} fill="#FFFFFF" />
                </G>
              )}

              {/* Sparks */}
              {frame.sparks.map((sp, i) => (
                <Circle key={`sp-${i}`} cx={sp.x} cy={sp.y} r={sp.r} fill={sp.color} opacity={Math.max(0, sp.life)} />
              ))}
            </Svg>

            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              {frame.callouts.map((c) => (
                <Text
                  key={c.id}
                  style={[
                    styles.callout,
                    {
                      left: Math.max(4, Math.min(boardW - 76, c.x - 36)),
                      top: c.y,
                      color: c.color,
                      opacity: Math.max(0, Math.min(1, c.life * 1.4)),
                    },
                  ]}
                >
                  {c.text}
                </Text>
              ))}
            </View>

            {!overlay.visible && !frame.ball && ballsLeft === levelData.ballsAllowed && (
              <Text pointerEvents="none" style={styles.prompt}>
                DRAG TO AIM • RELEASE TO FIRE
              </Text>
            )}
          </View>
        </View>

        {/* Bottom Dock */}
        <View style={[styles.dock, Shadows.button]}>
          <Pressable onPress={() => setShowHowTo(true)} style={styles.dockBtn}>
            <Ionicons name="help-circle" size={17} color="#0EA5E9" />
            <Text style={styles.dockText}>How to Play</Text>
          </Pressable>
          <Pressable onPress={() => setShowPicker(true)} style={styles.dockBtn}>
            <Ionicons name="grid" size={16} color={Colors.textPrimary} />
            <Text style={styles.dockText}>
              Levels ({Math.min(unlockedLevel, TOTAL_GEM_CANNON_LEVELS)} / {TOTAL_GEM_CANNON_LEVELS})
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>

      {/* How to Play Modal */}
      <Modal visible={showHowTo} transparent animationType="fade" onRequestClose={() => setShowHowTo(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>How to Play</Text>
              <Pressable onPress={() => setShowHowTo(false)} hitSlop={8}>
                <Ionicons name="close-circle" size={28} color={Colors.textMuted} />
              </Pressable>
            </View>
            <View style={{ gap: 10 }}>
              <View style={styles.guideRow}>
                <View style={[styles.guideDot, { backgroundColor: '#F97316' }]} />
                <Text style={styles.guideText}>
                  <Text style={{ fontWeight: '800' }}>Clear all Orange Gems</Text> before your balls run out to beat the level!
                </Text>
              </View>
              <View style={styles.guideRow}>
                <View style={[styles.guideDot, { backgroundColor: '#FACC15' }]} />
                <Text style={styles.guideText}>
                  <Text style={{ fontWeight: '800' }}>Gold Gems</Text> give huge bonus points (+100).
                </Text>
              </View>
              <View style={styles.guideRow}>
                <View style={[styles.guideDot, { backgroundColor: '#10B981' }]} />
                <Text style={styles.guideText}>
                  Land your ball in the <Text style={{ fontWeight: '800' }}>moving green bucket</Text> for <Text style={{ fontWeight: '800', color: '#059669' }}>+1 FREE BALL!</Text>
                </Text>
              </View>
            </View>
            <Pressable onPress={() => setShowHowTo(false)} style={styles.gotItBtn}>
              <Text style={styles.gotItText}>Got It!</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Locked 1–100 Level Selector */}
      <Modal visible={showPicker} transparent animationType="fade" onRequestClose={() => setShowPicker(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { maxHeight: '76%' }]}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Select Board (1–100)</Text>
                <Text style={styles.modalSub}>
                  Unlocked {Math.min(TOTAL_GEM_CANNON_LEVELS, unlockedLevel)} / {TOTAL_GEM_CANNON_LEVELS}
                </Text>
              </View>
              <Pressable onPress={() => setShowPicker(false)} hitSlop={8}>
                <Ionicons name="close-circle" size={28} color={Colors.textMuted} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.pickerGrid}>
              {Array.from({ length: TOTAL_GEM_CANNON_LEVELS }, (_, i) => {
                const lvl = i + 1;
                const locked = lvl > unlockedLevel;
                const isBoss = lvl % 10 === 0;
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
                      active && { backgroundColor: '#F97316', borderColor: '#EA580C' },
                      isBoss && !locked && !active && {
                        backgroundColor: 'rgba(245,158,11,0.16)',
                        borderColor: '#F59E0B',
                      },
                      locked && { opacity: 0.44 },
                    ]}
                  >
                    {locked ? (
                      <View style={{ alignItems: 'center' }}>
                        <Ionicons name="lock-closed" size={11} color="#94A3B8" />
                        <Text style={styles.lvlLockedText}>{lvl}</Text>
                      </View>
                    ) : (
                      <Text style={[styles.lvlText, active && { color: '#FFFFFF' }]}>{lvl}</Text>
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
            ? `Board ${levelNum} Clear!`
            : overlay.mode === 'gameover'
              ? 'Out of Balls!'
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : 'Gem Cannon'
        }
        subtitle={
          overlay.mode === 'intro'
            ? 'Drag to aim the golden cannon, release to fire, and clear every orange gem! Catch the green bucket for free balls.'
            : overlay.mode === 'victory'
              ? `Cleared all gems with ${ballsLeft} ${ballsLeft === 1 ? 'ball' : 'balls'} left!`
              : `${targetsLeft} orange gems remaining — try aiming for a bounce chain!`
        }
        score={score}
        coinsEarned={overlay.coinsEarned}
        stars={overlay.stars}
        primaryLabel={
          overlay.mode === 'paused'
            ? 'Resume'
            : overlay.mode === 'victory'
              ? levelNum < TOTAL_GEM_CANNON_LEVELS
                ? `Board ${levelNum + 1}`
                : 'Play Again'
              : overlay.mode === 'gameover'
                ? 'Retry'
                : 'Play Now'
        }
        onPrimary={() => {
          if (overlay.mode === 'paused') {
            setOverlay({ visible: false, mode: 'paused' });
          } else if (overlay.mode === 'victory') {
            loadLevel(levelNum < TOTAL_GEM_CANNON_LEVELS ? levelNum + 1 : 1, false);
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
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: Spacing.md,
  },
  topDeck: {
    width: '100%',
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: Spacing.md,
  },
  progressCard: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: Radii.lg,
    borderWidth: 1.4,
    borderColor: Colors.borderSubtle,
    paddingHorizontal: 12,
    paddingVertical: 8,
    justifyContent: 'space-between',
    gap: 6,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardLabel: {
    ...Typography.badge,
    fontSize: 11,
    color: Colors.textPrimary,
  },
  pctText: {
    ...Typography.badge,
    fontSize: 11,
    color: '#EA580C',
  },
  track: {
    width: '100%',
    height: 7,
    borderRadius: 4,
    backgroundColor: '#E2E8F0',
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 4,
  },
  ballCard: {
    width: 66,
    backgroundColor: Colors.surface,
    borderRadius: Radii.lg,
    borderWidth: 1.4,
    borderColor: Colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
  },
  ballCardLow: {
    borderColor: '#EF4444',
    backgroundColor: 'rgba(239,68,68,0.1)',
  },
  ballBig: {
    fontSize: 16,
    fontWeight: '900',
    color: Colors.textPrimary,
    lineHeight: 19,
  },
  ballMini: {
    fontSize: 8.5,
    fontWeight: '800',
    color: Colors.textMuted,
  },
  stageOuter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  board: {
    borderRadius: 24,
    borderWidth: 2,
    borderColor: Colors.borderBright,
    overflow: 'hidden',
  },
  callout: {
    position: 'absolute',
    width: 72,
    textAlign: 'center',
    fontSize: 12.5,
    fontWeight: '900',
  },
  prompt: {
    position: 'absolute',
    bottom: 48,
    width: '100%',
    textAlign: 'center',
    ...Typography.badge,
    fontSize: 11,
    color: Colors.textSecondary,
    letterSpacing: 0.7,
  },
  dock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 5,
    backgroundColor: Colors.glassSurfaceStrong,
    borderRadius: Radii.pill,
    borderWidth: 1.4,
    borderColor: Colors.borderSubtle,
  },
  dockBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surfaceLight,
  },
  dockText: {
    ...Typography.badge,
    fontSize: 12,
    color: Colors.textPrimary,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.58)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  modalCard: {
    width: '100%',
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    borderWidth: 1.2,
    borderColor: Colors.borderSubtle,
    padding: Spacing.md,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  modalTitle: {
    ...Typography.h3,
    color: Colors.textPrimary,
  },
  modalSub: {
    fontSize: 11.5,
    fontWeight: '600',
    color: Colors.textMuted,
  },
  guideRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: Radii.lg,
    backgroundColor: Colors.surfaceLight,
  },
  guideDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  guideText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 17,
    color: Colors.textSecondary,
  },
  gotItBtn: {
    marginTop: 14,
    height: 44,
    borderRadius: Radii.pill,
    backgroundColor: '#F97316',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gotItText: {
    ...Typography.badge,
    color: '#FFFFFF',
    fontSize: 13,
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
    height: 46,
    borderRadius: 11,
    backgroundColor: Colors.surfaceLight,
    borderWidth: 1.2,
    borderColor: Colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lvlLockedText: {
    fontSize: 9,
    color: '#94A3B8',
    fontWeight: '700',
  },
  lvlText: {
    ...Typography.badge,
    fontSize: 13,
    color: Colors.textPrimary,
  },
});
