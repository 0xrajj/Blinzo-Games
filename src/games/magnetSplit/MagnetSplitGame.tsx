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
  Line,
  LinearGradient as SvgLinearGradient,
  Path,
  Polygon,
  RadialGradient as SvgRadialGradient,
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
import { Colors, DarkColors, Radii, Shadows, Spacing, Typography } from '@/theme';
import {
  getMagnetSplitLevel,
  MagnetSplitLevel,
  mulberry32,
  TOTAL_MAGNET_SPLIT_LEVELS,
} from './levels';

const ORB_R = 16;
const WALL_PAD = 18;
const RAIL_SLOTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;
const FLUX_NODE_FRACS = [0.25, 0.5, 0.75] as const;
const EMPTY_CORES: EnergyCore[] = [];
const EMPTY_OBS: Obstacle[] = [];
const EMPTY_PARTS: Particle[] = [];
const EMPTY_CALLOUTS: Callout[] = [];

const LEVEL_RANGES = [
  { label: '1–100', start: 1, end: 100 },
  { label: '101–200', start: 101, end: 200 },
] as const;

type ObstacleKind = 'centerSpike' | 'sideGates' | 'flipZone';

interface Obstacle {
  id: number;
  kind: ObstacleKind;
  y: number;
  h: number;
  baseSpan: number;
  span: number;
  oscAmp: number;
  oscPhase: number;
  passed: boolean;
  smashed?: boolean;
}

interface EnergyCore {
  id: number;
  x: number;
  y: number;
  collected: boolean;
}

interface Particle {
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

interface RenderState {
  split: number;
  scrollY: number;
  distPct: number;
  secsLeft: number;
  inverted: boolean;
  shieldReady: boolean;
  surgePct: number;
  shakeX: number;
  score: number;
  cores: EnergyCore[];
  obstacles: Obstacle[];
  particles: Particle[];
  callouts: Callout[];
  holding: boolean;
  flashAlpha: number;
}

let sharedWebCtx: AudioContext | null = null;
function playMagnetTone(kind: 'core' | 'pass' | 'flip' | 'smash' | 'shield' | 'crash' | 'win') {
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
        if (kind === 'core') {
          osc.type = 'sine';
          osc.frequency.setValueAtTime(660, now);
          osc.frequency.exponentialRampToValueAtTime(990, now + 0.08);
          gain.gain.setValueAtTime(0.09, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        } else if (kind === 'shield' || kind === 'win') {
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(kind === 'win' ? 523.25 : 440, now);
          osc.frequency.exponentialRampToValueAtTime(kind === 'win' ? 1046.5 : 880, now + 0.22);
          gain.gain.setValueAtTime(0.11, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
        } else if (kind === 'flip') {
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(520, now);
          osc.frequency.exponentialRampToValueAtTime(340, now + 0.14);
          gain.gain.setValueAtTime(0.09, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        } else if (kind === 'smash') {
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(300, now);
          osc.frequency.exponentialRampToValueAtTime(110, now + 0.16);
          gain.gain.setValueAtTime(0.12, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        } else if (kind === 'crash') {
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(180, now);
          osc.frequency.exponentialRampToValueAtTime(55, now + 0.25);
          gain.gain.setValueAtTime(0.14, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.27);
        } else {
          osc.type = 'sine';
          osc.frequency.setValueAtTime(420, now);
          osc.frequency.exponentialRampToValueAtTime(520, now + 0.05);
          gain.gain.setValueAtTime(0.04, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
        }
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.28);
        return;
      }
    } catch {
      // Fallback below
    }
  }
  if (kind === 'core' || kind === 'shield') AudioService.playEffect('coin');
  else if (kind === 'win') AudioService.playEffect('victory');
  else if (kind === 'crash') AudioService.playEffect('gameover');
  else if (kind === 'smash') AudioService.playEffect('pop');
}

export function MagnetSplitGame() {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const { recordGameResult, gameProgress, isDark } = useBlinzo();
  const palette = isDark ? DarkColors : Colors;
  const savedLevel = Math.max(1, gameProgress.magnetSplit?.unlockedLevel ?? 1);
  const { scheduleTimeout, clearAllTimeouts } = useTimeoutRegistry();

  const stageW = Math.min(width - 16, 440);
  const stageH = Math.min(Math.max(height - 255, 360), 560);
  const cx = stageW / 2;
  const orbY = Math.round(stageH * 0.72);
  const minHalfSep = ORB_R + 3;
  const maxHalfSep = Math.round(stageW / 2 - WALL_PAD - ORB_R - 8);

  const [levelNum, setLevelNum] = useState(savedLevel);
  const [unlockedLevel, setUnlockedLevel] = useState(savedLevel);
  const [levelData, setLevelData] = useState<MagnetSplitLevel>(() =>
    getMagnetSplitLevel(savedLevel)
  );
  const [score, setScore] = useState(0);
  const [showPicker, setShowPicker] = useState(false);
  const [pickerRangeIdx, setPickerRangeIdx] = useState(() =>
    savedLevel > 100 ? 1 : 0
  );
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

  const simRef = useRef({
    playing: false,
    dead: false,
    won: false,
    holding: false,
    split: 0.68,
    splitVel: 0,
    scrollY: 0,
    distance: 0,
    elapsed: 0,
    score: 0,
    surge: 0,
    shieldReady: false,
    inverted: false,
    flipTimer: 0,
    shakeMag: 0,
    flashAlpha: 0,
    spawnDist: 140,
    rng: mulberry32(getMagnetSplitLevel(savedLevel).seed),
    obstacles: [] as Obstacle[],
    cores: [] as EnergyCore[],
    particles: [] as Particle[],
    callouts: [] as Callout[],
    uid: 1,
    lastTime: 0,
  });

  const levelRef = useRef(levelData);
  levelRef.current = levelData;
  const overlayRef = useRef(overlay);
  overlayRef.current = overlay;

  const [rs, setRs] = useState<RenderState>({
    split: 0.68,
    scrollY: 0,
    distPct: 0,
    secsLeft: levelData.durationSec,
    inverted: false,
    shieldReady: false,
    surgePct: 0,
    shakeX: 0,
    score: 0,
    cores: [],
    obstacles: [],
    particles: [],
    callouts: [],
    holding: false,
    flashAlpha: 0,
  });

  const spawnBurst = useCallback((x: number, y: number, color: string, count = 12) => {
    const s = simRef.current;
    for (let i = 0; i < count && s.particles.length < 34; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const spd = 80 + Math.random() * 190;
      s.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: 2.5 + Math.random() * 3.5,
        color: i % 3 === 0 ? '#FFFFFF' : color,
        life: 1,
      });
    }
  }, []);

  const spawnCallout = useCallback((x: number, y: number, text: string, color: string) => {
    const s = simRef.current;
    if (s.callouts.length >= 4) s.callouts.shift();
    s.callouts.push({ id: s.uid++, x, y, text, color, life: 1 });
  }, []);

  const spawnWave = useCallback(() => {
    const s = simRef.current;
    const lvl = levelRef.current;
    const rand = s.rng;
    const y = -60;
    const roll = rand();

    if (roll < lvl.flipChance && !s.inverted) {
      s.obstacles.push({
        id: s.uid++,
        kind: 'flipZone',
        y,
        h: 34,
        baseSpan: 0,
        span: 0,
        oscAmp: 0,
        oscPhase: 0,
        passed: false,
      });
      return;
    }

    const canOsc = lvl.allowMovingGates && rand() < 0.45;
    if (roll < 0.56) {
      const baseSpan = Math.min(
        maxHalfSep - 30,
        Math.round(stageW * 0.14 * lvl.spikeScale)
      );
      s.obstacles.push({
        id: s.uid++,
        kind: 'centerSpike',
        y,
        h: 26,
        baseSpan,
        span: baseSpan,
        oscAmp: canOsc ? 12 : 0,
        oscPhase: rand() * Math.PI * 2,
        passed: false,
      });
      if (rand() < 0.72) {
        s.cores.push({ id: s.uid++, x: -0.92, y: y + 10, collected: false });
        s.cores.push({ id: s.uid++, x: 0.92, y: y + 10, collected: false });
      }
    } else {
      const baseSpan = Math.max(
        ORB_R * 2 + 12,
        Math.round(stageW * (0.215 - lvl.gateTightness))
      );
      s.obstacles.push({
        id: s.uid++,
        kind: 'sideGates',
        y,
        h: 26,
        baseSpan,
        span: baseSpan,
        oscAmp: canOsc ? 10 : 0,
        oscPhase: rand() * Math.PI * 2,
        passed: false,
      });
      if (rand() < 0.68) {
        s.cores.push({ id: s.uid++, x: 0, y: y - 48, collected: false });
      }
    }
  }, [maxHalfSep, stageW]);

  const loadLevel = useCallback(
    (lvl: number, showIntro = false) => {
      clearAllTimeouts();
      const clamped = Math.max(1, Math.min(TOTAL_MAGNET_SPLIT_LEVELS, lvl));
      const data = getMagnetSplitLevel(clamped);
      setLevelNum(clamped);
      setLevelData(data);
      levelRef.current = data;
      setScore(0);
      setShowConfetti(false);

      simRef.current = {
        playing: !showIntro,
        dead: false,
        won: false,
        holding: false,
        split: 0.68,
        splitVel: 0,
        scrollY: 0,
        distance: 0,
        elapsed: 0,
        score: 0,
        surge: 0,
        shieldReady: false,
        inverted: false,
        flipTimer: 0,
        shakeMag: 0,
        flashAlpha: 0,
        spawnDist: 140,
        rng: mulberry32(data.seed),
        obstacles: [],
        cores: [],
        particles: [],
        callouts: [],
        uid: simRef.current.uid + 1,
        lastTime: 0,
      };
      setRs({
        split: 0.68,
        scrollY: 0,
        distPct: 0,
        secsLeft: data.durationSec,
        inverted: false,
        shieldReady: false,
        surgePct: 0,
        shakeX: 0,
        score: 0,
        cores: [],
        obstacles: [],
        particles: [],
        callouts: [],
        holding: false,
        flashAlpha: 0,
      });
      setOverlay({ visible: showIntro, mode: 'intro' });
    },
    [clearAllTimeouts]
  );

  // Keyboard support for laptop/web play (Hold Space or ArrowUp!)
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ArrowUp') {
        e.preventDefault();
        simRef.current.holding = true;
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ArrowUp') {
        e.preventDefault();
        simRef.current.holding = false;
      }
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, []);

  useAppStatePause(() => {
    simRef.current.playing = false;
    simRef.current.holding = false;
    setOverlay((prev) => (prev.visible ? prev : { visible: true, mode: 'paused' }));
  }, !overlay.visible);

  // Main physics loop — full-rate integration with frame-budgeted SVG paints & zero idle churn
  useEffect(() => {
    let rafId = 0;
    let lastPaint = 0;
    let prevActive = true;
    const tick = (now: number) => {
      const s = simRef.current;
      const lvl = levelRef.current;
      const dt = s.lastTime === 0 ? 0.016 : Math.min(0.04, Math.max(0.008, (now - s.lastTime) / 1000));
      s.lastTime = now;

      if (s.playing && !s.dead && !s.won) {
        s.elapsed += dt;
        // Spring-damped magnetic attraction / repulsion physics
        const wantAttract = s.inverted ? !s.holding : s.holding;
        const targetSplit = wantAttract ? 0 : 1;
        const accel = (targetSplit - s.split) * 175 - s.splitVel * 16;
        s.splitVel += accel * dt;
        s.split = Math.max(0, Math.min(1, s.split + s.splitVel * dt));

        const dy = lvl.speed * dt;
        s.scrollY = (s.scrollY + dy) % 64;
        s.distance += dy;

        // Check Finish Line!
        if (s.distance >= lvl.targetDistance) {
          s.won = true;
          s.playing = false;
          s.flashAlpha = 0.45;
          setShowConfetti(true);
          spawnBurst(cx, orbY, '#FDE047', 24);
          spawnCallout(cx, orbY - 50, 'LEVEL CLEAR!', '#FDE047');
          playMagnetTone('win');
          void AudioService.playHaptic('success');

          const finalScore = s.score + 150 + (lvl.isBoss ? 150 : 0);
          s.score = finalScore;
          setScore(finalScore);
          const nextUnlock = Math.max(
            unlockedLevel,
            Math.min(TOTAL_MAGNET_SPLIT_LEVELS, lvl.level + 1)
          );
          setUnlockedLevel(nextUnlock);
          void recordGameResult({
            gameId: 'magnetSplit',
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
              stars: s.shieldReady ? 3 : s.score >= 250 ? 3 : 2,
            });
          }, 520);
        }

        if (s.inverted) {
          s.flipTimer -= dt;
          if (s.flipTimer <= 0) {
            s.inverted = false;
            spawnCallout(cx, orbY - 60, 'POLARITY OK', '#10B981');
          }
        }

        // Stop spawning right near finish line so ending feels clean & triumphant
        s.spawnDist += dy;
        const nearFinish = lvl.targetDistance - s.distance < 380;
        if (!nearFinish && s.spawnDist >= lvl.waveGap) {
          s.spawnDist = 0;
          spawnWave();
        }

        const halfSep = minHalfSep + s.split * (maxHalfSep - minHalfSep);
        const leftOrbX = cx - halfSep;
        const rightOrbX = cx + halfSep;

        for (let i = s.obstacles.length - 1; i >= 0; i--) {
          const ob = s.obstacles[i];
          ob.y += dy;
          if (ob.oscAmp > 0) {
            ob.span = Math.max(
              ORB_R * 2 + 10,
              ob.baseSpan + Math.sin(s.elapsed * 2.6 + ob.oscPhase) * ob.oscAmp
            );
          }

          if (!ob.passed && ob.y > orbY + ORB_R + ob.h / 2) {
            ob.passed = true;
            if (ob.kind !== 'flipZone') {
              s.score += 10;
              setScore(s.score);
              if (!s.shieldReady) {
                s.surge = Math.min(100, s.surge + 11);
                if (s.surge >= 100) {
                  s.shieldReady = true;
                  s.surge = 0;
                  spawnCallout(cx, orbY - 58, 'SHIELD READY!', '#FDE047');
                  playMagnetTone('shield');
                  void AudioService.playHaptic('success');
                }
              }
              playMagnetTone('pass');
            }
          }

          const hitY = ob.y + ob.h / 2 >= orbY - ORB_R + 3 && ob.y - ob.h / 2 <= orbY + ORB_R - 3;
          if (hitY && !ob.smashed && !s.won) {
            if (ob.kind === 'flipZone' && !ob.passed) {
              ob.passed = true;
              s.inverted = true;
              s.flipTimer = lvl.flipDuration;
              s.flashAlpha = 0.35;
              spawnCallout(cx, orbY - 62, 'POLARITY FLIP!', '#F59E0B');
              playMagnetTone('flip');
              void AudioService.playHaptic('medium');
            } else if (ob.kind === 'centerSpike' || ob.kind === 'sideGates') {
              const hitLeft =
                ob.kind === 'centerSpike'
                  ? leftOrbX + ORB_R - 3 > cx - ob.span
                  : leftOrbX - ORB_R + 3 < cx - ob.span;
              const hitRight =
                ob.kind === 'centerSpike'
                  ? rightOrbX - ORB_R + 3 < cx + ob.span
                  : rightOrbX + ORB_R - 3 > cx + ob.span;
              if (hitLeft || hitRight) {
                if (s.shieldReady) {
                  s.shieldReady = false;
                  ob.smashed = true;
                  s.shakeMag = 8;
                  s.flashAlpha = 0.4;
                  spawnBurst(cx, ob.y, '#FDE047', 16);
                  spawnCallout(cx, ob.y - 20, 'SMASH!', '#FDE047');
                  playMagnetTone('smash');
                  void AudioService.playHaptic('heavy');
                } else {
                  s.dead = true;
                  s.playing = false;
                  s.shakeMag = 12;
                  s.flashAlpha = 0.55;
                  spawnBurst(hitLeft ? leftOrbX : rightOrbX, orbY, '#F43F5E', 22);
                  playMagnetTone('crash');
                  void AudioService.playHaptic('heavy');
                  const coinsEarned = Math.max(4, Math.floor(s.score / 15));
                  void recordGameResult({
                    gameId: 'magnetSplit',
                    score: s.score,
                    coinsEarned,
                    won: false,
                  });
                  scheduleTimeout(() => {
                    setOverlay({ visible: true, mode: 'gameover', coinsEarned });
                  }, 420);
                }
              }
            }
          }

          if (ob.y > stageH + 80) s.obstacles.splice(i, 1);
        }

        for (let i = s.cores.length - 1; i >= 0; i--) {
          const c = s.cores[i];
          c.y += dy;
          if (!c.collected) {
            const coreX = cx + c.x * maxHalfSep;
            const dL = Math.hypot(leftOrbX - coreX, orbY - c.y);
            const dR = Math.hypot(rightOrbX - coreX, orbY - c.y);
            if (dL <= ORB_R + 14 || dR <= ORB_R + 14) {
              c.collected = true;
              s.score += 15;
              setScore(s.score);
              if (!s.shieldReady) {
                s.surge = Math.min(100, s.surge + 15);
                if (s.surge >= 100) {
                  s.shieldReady = true;
                  s.surge = 0;
                  spawnCallout(cx, orbY - 58, 'SHIELD READY!', '#FDE047');
                  playMagnetTone('shield');
                  void AudioService.playHaptic('success');
                } else {
                  playMagnetTone('core');
                  void AudioService.playHaptic('light');
                }
              } else {
                playMagnetTone('core');
              }
              spawnBurst(coreX, c.y, '#34D399', 8);
              spawnCallout(coreX, c.y - 16, '+15', '#34D399');
            }
          }
          if (c.collected || c.y > stageH + 60) s.cores.splice(i, 1);
        }
      }

      s.shakeMag *= Math.pow(0.002, dt);
      if (s.shakeMag < 0.2) s.shakeMag = 0;
      const shakeX = s.shakeMag > 0 ? Math.sin(now * 0.09) * s.shakeMag : 0;
      s.flashAlpha = Math.max(0, s.flashAlpha - dt * 1.9);

      for (let i = s.particles.length - 1; i >= 0; i--) {
        const p = s.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt * 2.4;
        if (p.life <= 0) s.particles.splice(i, 1);
      }
      for (let i = s.callouts.length - 1; i >= 0; i--) {
        const cl = s.callouts[i];
        cl.y -= dt * 42;
        cl.life -= dt * 1.5;
        if (cl.life <= 0) s.callouts.splice(i, 1);
      }

      const hasFx =
        s.shakeMag > 0 ||
        s.flashAlpha > 0.01 ||
        s.particles.length > 0 ||
        s.callouts.length > 0;
      const isRunning = s.playing && !s.dead && !s.won;

      if (!isRunning && !hasFx && !prevActive) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      if (now - lastPaint >= 15 || !isRunning) {
        lastPaint = now;
        prevActive = isRunning || hasFx;
        const distPct = Math.min(100, Math.round((s.distance / Math.max(1, lvl.targetDistance)) * 100));
        const secsLeft = Math.max(0, Math.ceil((lvl.targetDistance - s.distance) / Math.max(1, lvl.speed)));

        setRs({
          split: s.split,
          scrollY: s.scrollY,
          distPct,
          secsLeft,
          inverted: s.inverted,
          shieldReady: s.shieldReady,
          surgePct: s.surge,
          shakeX,
          score: s.score,
          cores: s.cores.length === 0 ? EMPTY_CORES : s.cores.slice(),
          obstacles: s.obstacles.length === 0 ? EMPTY_OBS : s.obstacles.slice(),
          particles: s.particles.length === 0 ? EMPTY_PARTS : s.particles.slice(),
          callouts: s.callouts.length === 0 ? EMPTY_CALLOUTS : s.callouts.slice(),
          holding: s.holding,
          flashAlpha: s.flashAlpha,
        });
      }

      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [cx, maxHalfSep, minHalfSep, orbY, recordGameResult, scheduleTimeout, spawnBurst, spawnCallout, spawnWave, stageH, unlockedLevel]);

  const halfSep = minHalfSep + rs.split * (maxHalfSep - minHalfSep);
  const leftOrbX = cx - halfSep;
  const rightOrbX = cx + halfSep;
  const canyonBg = isDark ? '#0B1218' : '#E8F2FF';
  const railColor = rs.inverted ? '#F59E0B' : isDark ? '#1E3A47' : '#CBD5E1';
  const conduitColor = rs.inverted ? '#FDE047' : rs.shieldReady ? '#FDE047' : '#0EA5E9';
  const activeRange = LEVEL_RANGES[pickerRangeIdx];

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Magnet Split"
          levelLabel={levelData.isBoss ? `BOSS ${levelNum}` : `LV ${levelNum}`}
          score={score}
          accentColor={levelData.isBoss ? '#F59E0B' : '#0EA5E9'}
          onPause={() => {
            simRef.current.playing = false;
            simRef.current.holding = false;
            setOverlay({ visible: true, mode: 'paused' });
          }}
          onRestart={() => loadLevel(levelNum, false)}
        />

        {/* Level Finish Progress & Shield Deck */}
        <View style={styles.topDeck}>
          <View
            style={[
              styles.surgeCard,
              {
                backgroundColor: palette.surface,
                borderColor: rs.shieldReady || rs.inverted ? '#F59E0B' : palette.borderSubtle,
              },
              Shadows.button,
            ]}
          >
            <View style={styles.surgeRow}>
              <Text
                style={[
                  styles.surgeLabel,
                  { color: rs.shieldReady || rs.inverted ? '#D97706' : palette.textPrimary },
                ]}
              >
                {rs.shieldReady
                  ? '★ SHIELD READY'
                  : rs.inverted
                    ? '⚡ POLARITY INVERTED'
                    : `FINISH: ${rs.distPct}%`}
              </Text>
              <Text style={[styles.bestLabel, { color: palette.textMuted }]}>
                ~{rs.secsLeft}s LEFT
              </Text>
            </View>
            <View
              style={[
                styles.surgeTrack,
                { backgroundColor: isDark ? 'rgba(255,255,255,0.12)' : '#E2E8F0' },
              ]}
            >
              <LinearGradient
                colors={rs.shieldReady ? ['#F59E0B', '#FDE047'] : ['#10B981', '#0EA5E9']}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={[styles.surgeFill, { width: `${Math.max(3, rs.distPct)}%` }]}
              />
            </View>
          </View>
        </View>

        {/* Charged Canyon Play Area */}
        <View style={styles.stageOuter}>
          <ConfettiBurst active={showConfetti} />
          <Pressable
            onPressIn={() => {
              simRef.current.holding = true;
            }}
            onPressOut={() => {
              simRef.current.holding = false;
            }}
            style={[
              styles.stageFrame,
              {
                width: stageW,
                height: stageH,
                backgroundColor: canyonBg,
                borderColor: rs.inverted
                  ? '#F59E0B'
                  : rs.shieldReady
                    ? '#FDE047'
                    : palette.borderBright,
              },
              Shadows.card,
            ]}
          >
            <Svg width={stageW} height={stageH} style={{ transform: [{ translateX: rs.shakeX }] }}>
              <Defs>
                <SvgLinearGradient id="tetherGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <Stop offset="0%" stopColor={rs.shieldReady ? '#FDE047' : '#0EA5E9'} />
                  <Stop offset="50%" stopColor="#FFFFFF" />
                  <Stop offset="100%" stopColor={rs.shieldReady ? '#F59E0B' : '#F43F5E'} />
                </SvgLinearGradient>
                <SvgRadialGradient id="northPoleGrad" cx="35%" cy="32%" r="70%">
                  <Stop offset="0%" stopColor={rs.shieldReady ? '#FFFBEB' : '#BAE6FD'} />
                  <Stop offset="45%" stopColor={rs.shieldReady ? '#F59E0B' : '#0EA5E9'} />
                  <Stop offset="100%" stopColor={rs.shieldReady ? '#92400E' : '#0369A1'} />
                </SvgRadialGradient>
                <SvgRadialGradient id="southPoleGrad" cx="35%" cy="32%" r="70%">
                  <Stop offset="0%" stopColor={rs.shieldReady ? '#FFFBEB' : '#FECDD3'} />
                  <Stop offset="45%" stopColor={rs.shieldReady ? '#F59E0B' : '#F43F5E'} />
                  <Stop offset="100%" stopColor={rs.shieldReady ? '#92400E' : '#9F1239'} />
                </SvgRadialGradient>
              </Defs>

              <Rect x={0} y={0} width={WALL_PAD} height={stageH} fill={railColor} />
              <Rect x={stageW - WALL_PAD} y={0} width={WALL_PAD} height={stageH} fill={railColor} />
              {RAIL_SLOTS.map((i) => {
                const y = i * 64 + rs.scrollY - 64;
                return (
                  <G key={`con-${i}`}>
                    <Rect x={WALL_PAD - 4} y={y} width={4} height={24} rx={2} fill={conduitColor} opacity={0.75} />
                    <Rect x={stageW - WALL_PAD} y={y} width={4} height={24} rx={2} fill={conduitColor} opacity={0.75} />
                    <Line
                      x1={cx}
                      y1={y}
                      x2={cx}
                      y2={y + 18}
                      stroke={isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)'}
                      strokeWidth={2}
                      strokeLinecap="round"
                    />
                  </G>
                );
              })}

              {rs.obstacles.map((ob) => {
                if (ob.smashed) return null;
                if (ob.kind === 'flipZone') {
                  return (
                    <Rect
                      key={ob.id}
                      x={WALL_PAD}
                      y={ob.y - ob.h / 2}
                      width={stageW - WALL_PAD * 2}
                      height={ob.h}
                      fill="rgba(245,158,11,0.22)"
                      stroke="#F59E0B"
                      strokeWidth={2}
                      strokeDasharray="10,6"
                    />
                  );
                }
                if (ob.kind === 'centerSpike') {
                  const x0 = cx - ob.span;
                  const x1 = cx + ob.span;
                  return (
                    <G key={ob.id}>
                      <Rect x={x0} y={ob.y - ob.h / 2} width={ob.span * 2} height={ob.h} rx={8} fill="#F43F5E" stroke="#FFFFFF" strokeWidth={2} />
                      <Polygon points={`${cx - 10},${ob.y + 4} ${cx},${ob.y - 6} ${cx + 10},${ob.y + 4}`} fill="#FFE4E6" />
                      <Line x1={x0 + 6} y1={ob.y - 7} x2={x1 - 6} y2={ob.y - 7} stroke="rgba(255,255,255,0.45)" strokeWidth={2.5} strokeLinecap="round" />
                    </G>
                  );
                }
                const leftW = Math.max(8, cx - ob.span - WALL_PAD);
                const rightX = cx + ob.span;
                const rightW = Math.max(8, stageW - WALL_PAD - rightX);
                return (
                  <G key={ob.id}>
                    <Rect x={WALL_PAD} y={ob.y - ob.h / 2} width={leftW} height={ob.h} rx={7} fill="#0284C7" stroke="#E0F2FE" strokeWidth={2} />
                    <Rect x={rightX} y={ob.y - ob.h / 2} width={rightW} height={ob.h} rx={7} fill="#0284C7" stroke="#E0F2FE" strokeWidth={2} />
                  </G>
                );
              })}

              {rs.cores.map((c) => {
                if (c.collected) return null;
                const x = cx + c.x * maxHalfSep;
                return (
                  <G key={c.id}>
                    <Circle cx={x} cy={c.y} r={13} fill="rgba(16,185,129,0.22)" />
                    <Polygon points={`${x},${c.y - 9} ${x + 8},${c.y} ${x},${c.y + 9} ${x - 8},${c.y}`} fill="#10B981" stroke="#FFFFFF" strokeWidth={1.6} />
                  </G>
                );
              })}

              {/* Realistic Multi-Arc Dipole Magnetic Field Flux Lines */}
              {(() => {
                const span = Math.max(8, rightOrbX - leftOrbX);
                const pulse = Math.sin(rs.scrollY * 0.2);
                const arcs = [
                  { amp: 14 + rs.split * 12 + pulse * 2.5, op: 0.42, w: 1.5, dash: '8,5' },
                  { amp: 28 + rs.split * 20 - pulse * 3, op: 0.28, w: 1.2, dash: '10,6' },
                  { amp: 44 + rs.split * 28 + pulse * 2, op: 0.16, w: 1, dash: '6,8' },
                ];
                // Crisp induction sine/arc wave along the central magnetic line
                const steps = 10;
                let waveD = `M ${leftOrbX} ${orbY}`;
                for (let sIdx = 1; sIdx < steps; sIdx++) {
                  const t = sIdx / steps;
                  const px = leftOrbX + span * t;
                  const env = Math.sin(t * Math.PI);
                  const py = orbY + Math.sin(t * Math.PI * 5 + rs.scrollY * 0.28) * (4.5 + rs.split * 3.5) * env;
                  waveD += ` L ${px.toFixed(1)} ${py.toFixed(1)}`;
                }
                waveD += ` L ${rightOrbX} ${orbY}`;

                return (
                  <G>
                    {arcs.map((a, idx) => (
                      <G key={`fx-${idx}`}>
                        <Path
                          d={`M ${leftOrbX + 8} ${orbY - 4} Q ${cx} ${orbY - a.amp} ${rightOrbX - 8} ${orbY - 4}`}
                          fill="none"
                          stroke="url(#tetherGrad)"
                          strokeWidth={a.w}
                          strokeDasharray={a.dash}
                          strokeDashoffset={-rs.scrollY * (idx % 2 === 0 ? 0.6 : -0.6)}
                          opacity={a.op}
                        />
                        <Path
                          d={`M ${leftOrbX + 8} ${orbY + 4} Q ${cx} ${orbY + a.amp} ${rightOrbX - 8} ${orbY + 4}`}
                          fill="none"
                          stroke="url(#tetherGrad)"
                          strokeWidth={a.w}
                          strokeDasharray={a.dash}
                          strokeDashoffset={rs.scrollY * (idx % 2 === 0 ? 0.6 : -0.6)}
                          opacity={a.op}
                        />
                      </G>
                    ))}
                    {/* Wide ambient magnetic field glow */}
                    <Line
                      x1={leftOrbX}
                      y1={orbY}
                      x2={rightOrbX}
                      y2={orbY}
                      stroke={rs.shieldReady ? '#FDE047' : 'rgba(56,189,248,0.28)'}
                      strokeWidth={rs.shieldReady ? 14 : 11}
                      strokeLinecap="round"
                    />
                    {/* Animated plasma induction coil wave */}
                    <Path
                      d={waveD}
                      fill="none"
                      stroke="url(#tetherGrad)"
                      strokeWidth={2.2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity={0.9}
                    />
                    {/* Crisp central magnetic beam core */}
                    <Line
                      x1={leftOrbX}
                      y1={orbY}
                      x2={rightOrbX}
                      y2={orbY}
                      stroke="#FFFFFF"
                      strokeWidth={Math.max(1.8, 3.2 - rs.split * 1.1)}
                      strokeLinecap="round"
                      opacity={0.85}
                    />
                    {/* Travelling glowing magnetic flux spark nodes */}
                    {FLUX_NODE_FRACS.map((f, idx) => {
                      const shift = ((f + rs.scrollY / 64 * (idx % 2 === 0 ? 0.25 : -0.25)) % 0.8 + 0.1);
                      const nx = leftOrbX + span * shift;
                      return (
                        <Circle
                          key={`nd-${idx}`}
                          cx={nx}
                          cy={orbY}
                          r={idx === 1 ? 3.4 : 2.3}
                          fill={rs.shieldReady ? '#FEF08A' : '#FFFFFF'}
                          opacity={0.92}
                        />
                      );
                    })}
                  </G>
                );
              })()}

              {/* Detailed Metallic North Pole (+ / Cyan) Electromagnet */}
              <G>
                <Circle cx={leftOrbX} cy={orbY} r={ORB_R + 8} fill={rs.shieldReady ? 'rgba(253,224,71,0.34)' : 'rgba(14,165,233,0.26)'} />
                {/* Brushed steel outer housing rim */}
                <Circle cx={leftOrbX} cy={orbY} r={ORB_R + 2} fill="#334155" stroke="#CBD5E1" strokeWidth={1.2} />
                {/* Copper coil collar facing right */}
                <Rect x={leftOrbX + ORB_R - 4} y={orbY - 7} width={5.5} height={14} rx={2} fill="#F59E0B" stroke="#FEF3C7" strokeWidth={0.8} />
                {/* Radial shaded magnetic pole dome */}
                <Circle cx={leftOrbX} cy={orbY} r={ORB_R - 1} fill="url(#northPoleGrad)" stroke="rgba(255,255,255,0.65)" strokeWidth={1.4} />
                {/* Specular highlight */}
                <Circle cx={leftOrbX - 4.5} cy={orbY - 5.5} r={4.2} fill="rgba(255,255,255,0.5)" />
                {/* Engraved + symbol */}
                <Line x1={leftOrbX - 5} y1={orbY} x2={leftOrbX + 5} y2={orbY} stroke="#FFFFFF" strokeWidth={2.7} strokeLinecap="round" />
                <Line x1={leftOrbX} y1={orbY - 5} x2={leftOrbX} y2={orbY + 5} stroke="#FFFFFF" strokeWidth={2.7} strokeLinecap="round" />
              </G>

              {/* Detailed Metallic South Pole (− / Coral) Electromagnet */}
              <G>
                <Circle cx={rightOrbX} cy={orbY} r={ORB_R + 8} fill={rs.shieldReady ? 'rgba(253,224,71,0.34)' : 'rgba(244,63,94,0.26)'} />
                {/* Brushed steel outer housing rim */}
                <Circle cx={rightOrbX} cy={orbY} r={ORB_R + 2} fill="#334155" stroke="#CBD5E1" strokeWidth={1.2} />
                {/* Copper coil collar facing left */}
                <Rect x={rightOrbX - ORB_R - 1.5} y={orbY - 7} width={5.5} height={14} rx={2} fill="#F59E0B" stroke="#FEF3C7" strokeWidth={0.8} />
                {/* Radial shaded magnetic pole dome */}
                <Circle cx={rightOrbX} cy={orbY} r={ORB_R - 1} fill="url(#southPoleGrad)" stroke="rgba(255,255,255,0.65)" strokeWidth={1.4} />
                {/* Specular highlight */}
                <Circle cx={rightOrbX - 4.5} cy={orbY - 5.5} r={4.2} fill="rgba(255,255,255,0.5)" />
                {/* Engraved − symbol */}
                <Line x1={rightOrbX - 5.5} y1={orbY} x2={rightOrbX + 5.5} y2={orbY} stroke="#FFFFFF" strokeWidth={2.9} strokeLinecap="round" />
              </G>

              {rs.particles.map((p, i) => (
                <Circle key={`pt-${i}`} cx={p.x} cy={p.y} r={p.r} fill={p.color} opacity={Math.max(0, p.life)} />
              ))}

              {rs.flashAlpha > 0.01 && (
                <Rect x={0} y={0} width={stageW} height={stageH} fill="#FDE047" opacity={rs.flashAlpha} />
              )}
            </Svg>

            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              {rs.callouts.map((c) => (
                <Text
                  key={c.id}
                  style={[
                    styles.calloutText,
                    {
                      left: Math.max(8, Math.min(stageW - 128, c.x - 60)),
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

            <View pointerEvents="none" style={styles.hintPill}>
              <Ionicons name={rs.holding ? 'contract' : 'expand'} size={14} color={rs.holding ? '#38BDF8' : '#FB7185'} />
              <Text style={styles.hintText}>
                {rs.inverted
                  ? rs.holding
                    ? 'SPLITTING (INVERTED)'
                    : 'ATTRACTING (INVERTED)'
                  : rs.holding
                    ? 'ATTRACTING'
                    : 'HOLD TO ATTRACT • RELEASE TO SPLIT'}
              </Text>
            </View>
          </Pressable>
        </View>

        {/* Bottom Dock: 1–200 Level Selector */}
        <View
          style={[
            styles.bottomDock,
            { backgroundColor: palette.glassSurfaceStrong, borderColor: palette.borderSubtle },
            Shadows.button,
          ]}
        >
          <Pressable
            onPress={() => {
              setPickerRangeIdx(levelNum > 100 ? 1 : 0);
              setShowPicker(true);
            }}
            style={[styles.dockBtn, { backgroundColor: palette.surfaceLight }]}
          >
            <Ionicons name="grid" size={16} color={palette.textPrimary} />
            <Text style={[styles.dockText, { color: palette.textPrimary }]}>
              Levels ({Math.min(unlockedLevel, TOTAL_MAGNET_SPLIT_LEVELS)} / {TOTAL_MAGNET_SPLIT_LEVELS})
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>

      {/* Locked 1–200 Level Selector */}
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
              { maxHeight: '78%', backgroundColor: palette.surface, borderColor: palette.borderSubtle },
            ]}
          >
            <View style={styles.modalHeader}>
              <View>
                <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>
                  Select Level (1–200)
                </Text>
                <Text style={[styles.modalSub, { color: palette.textMuted }]}>
                  Unlocked {Math.min(TOTAL_MAGNET_SPLIT_LEVELS, unlockedLevel)} / {TOTAL_MAGNET_SPLIT_LEVELS}
                </Text>
              </View>
              <Pressable onPress={() => setShowPicker(false)} hitSlop={8}>
                <Ionicons name="close-circle" size={28} color={palette.textMuted} />
              </Pressable>
            </View>

            <View style={styles.rangeTabsRow}>
              {LEVEL_RANGES.map((range, idx) => {
                const selected = idx === pickerRangeIdx;
                return (
                  <Pressable
                    key={range.label}
                    onPress={() => setPickerRangeIdx(idx)}
                    style={[
                      styles.rangeChip,
                      {
                        backgroundColor: selected ? '#0EA5E9' : palette.surfaceLight,
                        borderColor: selected ? '#0284C7' : palette.borderSubtle,
                      },
                    ]}
                  >
                    <Text style={[styles.rangeChipText, { color: selected ? '#FFFFFF' : palette.textSecondary }]}>
                      {range.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <ScrollView contentContainerStyle={styles.pickerGrid}>
              {Array.from({ length: activeRange.end - activeRange.start + 1 }, (_, i) => {
                const lvl = activeRange.start + i;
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
                      {
                        backgroundColor: active
                          ? '#0EA5E9'
                          : isBoss && !locked
                            ? 'rgba(245,158,11,0.18)'
                            : palette.surfaceLight,
                        borderColor: isBoss ? '#F59E0B' : palette.borderSubtle,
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
                      <View style={{ alignItems: 'center' }}>
                        <Text style={[styles.lvlText, { color: active ? '#FFFFFF' : palette.textPrimary }]}>
                          {lvl}
                        </Text>
                        {isBoss && (
                          <Ionicons name="trophy" size={10} color={active ? '#FEF08A' : '#D97706'} />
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
            ? levelData.isBoss
              ? `BOSS ${levelNum} CLEAR!`
              : `Level ${levelNum} Clear!`
            : overlay.mode === 'gameover'
              ? 'Tether Broken!'
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : 'Magnet Split'
        }
        subtitle={
          overlay.mode === 'intro'
            ? `Level ${levelNum} (~${levelData.durationSec}s) — Hold to attract through gates, release to split around spikes!`
            : overlay.mode === 'victory'
              ? `Finished in ~${levelData.durationSec}s! Ready for Level ${Math.min(TOTAL_MAGNET_SPLIT_LEVELS, levelNum + 1)}!`
              : overlay.mode === 'gameover'
                ? `Reached ${rs.distPct}% of Level ${levelNum} — try again!`
                : `${rs.distPct}% complete • ~${rs.secsLeft}s left`
        }
        score={score}
        coinsEarned={overlay.coinsEarned}
        stars={overlay.stars}
        primaryLabel={
          overlay.mode === 'paused'
            ? 'Resume'
            : overlay.mode === 'victory'
              ? levelNum < TOTAL_MAGNET_SPLIT_LEVELS
                ? `Level ${levelNum + 1}`
                : 'Play Again'
              : overlay.mode === 'gameover'
                ? 'Retry'
                : 'Launch'
        }
        onPrimary={() => {
          if (overlay.mode === 'paused') {
            simRef.current.playing = true;
            setOverlay({ visible: false, mode: 'paused' });
          } else if (overlay.mode === 'victory') {
            loadLevel(levelNum < TOTAL_MAGNET_SPLIT_LEVELS ? levelNum + 1 : 1, false);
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
    paddingBottom: Spacing.sm,
  },
  topDeck: {
    width: '100%',
    paddingHorizontal: Spacing.md,
  },
  surgeCard: {
    borderRadius: Radii.lg,
    borderWidth: 1.4,
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 6,
  },
  surgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  surgeLabel: {
    ...Typography.badge,
    fontSize: 10.5,
  },
  bestLabel: {
    ...Typography.badge,
    fontSize: 10.5,
  },
  surgeTrack: {
    width: '100%',
    height: 7,
    borderRadius: 4,
    overflow: 'hidden',
  },
  surgeFill: {
    height: '100%',
    borderRadius: 4,
  },
  stageOuter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageFrame: {
    borderRadius: 24,
    borderWidth: 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  calloutText: {
    position: 'absolute',
    width: 120,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '900',
    textShadowColor: 'rgba(0,0,0,0.7)',
    textShadowOffset: { width: 0, height: 1.5 },
    textShadowRadius: 3,
  },
  hintPill: {
    position: 'absolute',
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(11,17,20,0.68)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  hintText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#F8FAFC',
    letterSpacing: 0.5,
  },
  bottomDock: {
    alignSelf: 'center',
    padding: 5,
    borderRadius: Radii.pill,
    borderWidth: 1.4,
  },
  dockBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: Radii.pill,
  },
  dockText: {
    ...Typography.badge,
    fontSize: 11.5,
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
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  modalTitle: {
    ...Typography.h3,
  },
  modalSub: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  rangeTabsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  rangeChip: {
    paddingHorizontal: 14,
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
    gap: 8,
    justifyContent: 'center',
    paddingBottom: 12,
  },
  lvlTile: {
    width: 48,
    height: 46,
    borderRadius: 11,
    borderWidth: 1.2,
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
  },
});
