import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  Path,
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
import { Colors, DarkColors, Radii, Shadows, Spacing, Typography } from '@/theme';
import {
  angleDiffDeg,
  getTargetHitLevel,
  normDeg,
  PIN_SKINS,
  PinSkin,
  TargetHitLevel,
  TOTAL_TARGET_HIT_LEVELS,
} from './levels';

const PIN_COLLISION_DEG = 14.5;
const GEM_COLLISION_DEG = 17;
const BONUS_WEDGE_HALF_DEG = 18;
const TARGET_HIT_SKINS_KEY = '@blinzo_target_hit_skins_v1';
const PIN_LEN = 54;
const PIN_SPEED_FACTOR = 1900; // px/sec scaled cleanly

const SCALE_NOTES = [293.66, 329.63, 392.0, 440.0, 493.88, 587.33, 659.25, 783.99];
let sharedWebCtx: AudioContext | null = null;

function playPinSound(type: 'stick' | 'gem' | 'perfect' | 'clang' | 'shatter', combo = 0) {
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
        if (type === 'clang') {
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(190, now);
          osc.frequency.exponentialRampToValueAtTime(75, now + 0.22);
          gain.gain.setValueAtTime(0.14, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        } else if (type === 'shatter') {
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(523.25, now);
          osc.frequency.exponentialRampToValueAtTime(1046.5, now + 0.2);
          gain.gain.setValueAtTime(0.13, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
        } else {
          const base = SCALE_NOTES[combo % SCALE_NOTES.length];
          const freq = type === 'perfect' ? base * 1.5 : type === 'gem' ? base * 1.25 : base;
          osc.type = type === 'stick' ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(freq, now);
          osc.frequency.exponentialRampToValueAtTime(freq * 1.12, now + 0.06);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.11, now + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        }
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.29);
        return;
      }
    } catch {
      // Fallback below
    }
  }
  if (type === 'clang') AudioService.playEffect('gameover');
  else if (type === 'shatter') AudioService.playEffect('victory');
  else if (type === 'gem' || type === 'perfect') AudioService.playEffect('coin');
  else AudioService.playEffect('pop');
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
}

interface FloatingCallout {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

interface ShatterPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  color: string;
  startDeg: number;
}

interface BouncingPin {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  life: number;
}

interface RenderSnapshot {
  wheelAngle: number;
  recoilY: number;
  shakeX: number;
  telegraphAlpha: number;
  stuckAngles: number[];
  gems: number[];
  flyingY: number | null;
  bouncingPin: BouncingPin | null;
  particles: Particle[];
  callouts: FloatingCallout[];
  shatter: ShatterPiece[];
}

function polarArcPath(
  cx: number,
  cy: number,
  r: number,
  centerDeg: number,
  halfWidthDeg: number
): string {
  const startRad = ((centerDeg - halfWidthDeg - 90) * Math.PI) / 180;
  const endRad = ((centerDeg + halfWidthDeg - 90) * Math.PI) / 180;
  const x1 = cx + r * Math.cos(startRad);
  const y1 = cy + r * Math.sin(startRad);
  const x2 = cx + r * Math.cos(endRad);
  const y2 = cy + r * Math.sin(endRad);
  const large = halfWidthDeg * 2 > 180 ? 1 : 0;
  return `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2}`;
}

function wedgePath(cx: number, cy: number, r: number, startDeg: number, spanDeg: number): string {
  const sRad = ((startDeg - 90) * Math.PI) / 180;
  const eRad = ((startDeg + spanDeg - 90) * Math.PI) / 180;
  const x1 = cx + r * Math.cos(sRad);
  const y1 = cy + r * Math.sin(sRad);
  const x2 = cx + r * Math.cos(eRad);
  const y2 = cy + r * Math.sin(eRad);
  const large = spanDeg > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`;
}

/**
 * High-detail forged throwing knife with beveled steel blade, fuller groove,
 * machined crossguard, leather-wrapped ribbed handle & weighted pommel ring.
 */
const PinGlyph: React.FC<{
  x: number;
  y: number;
  skin: PinSkin;
}> = React.memo(({ x, y, skin }) => (
  <G transform={`translate(${x}, ${y})`}>
    {/* Subtle blade shadow */}
    <Polygon points="1.5,1 -5,21 7.5,21" fill="rgba(0,0,0,0.2)" />

    {/* Forged tapered dagger blade — lit left facet & shaded right facet */}
    <Polygon points="0,0 -6.2,13 -4.6,23 0,23" fill={skin.bladeColor} />
    <Polygon points="0,0 6.2,13 4.6,23 0,23" fill={skin.shaftColor} />
    {/* Razor-sharp left edge highlight */}
    <Path d="M 0 0 L -6 13 L -4.6 22.5" stroke="rgba(255,255,255,0.85)" strokeWidth={1.1} fill="none" />
    {/* Right bevel edge */}
    <Path d="M 0 0 L 6 13 L 4.6 22.5" stroke="rgba(15,23,42,0.35)" strokeWidth={0.9} fill="none" />
    {/* Center fuller groove */}
    <Line x1={0} y1={4.5} x2={0} y2={20.5} stroke="rgba(15,23,42,0.35)" strokeWidth={1.4} strokeLinecap="round" />
    <Line x1={-0.6} y1={5} x2={-0.6} y2={19.5} stroke="rgba(255,255,255,0.55)" strokeWidth={0.6} strokeLinecap="round" />

    {/* Ricasso collar */}
    <Rect x={-5.2} y={22} width={10.4} height={3} rx={1} fill={skin.shaftColor} />

    {/* Machined contoured crossguard */}
    <Path
      d="M -11 25.5 Q -11 23.5 -8.5 23.5 L 8.5 23.5 Q 11 23.5 11 25.5 Q 11 28 8 28 L -8 28 Q -11 28 -11 25.5 Z"
      fill={skin.accentColor}
      stroke="rgba(15,23,42,0.35)"
      strokeWidth={0.8}
    />
    <Line x1={-8.5} y1={24.6} x2={8.5} y2={24.6} stroke="rgba(255,255,255,0.65)" strokeWidth={0.9} strokeLinecap="round" />

    {/* Ergonomic leather-wrapped grip handle */}
    <Path
      d="M -4.2 28 L 4.2 28 L 5.2 46 Q 5.4 51 0 52 Q -5.4 51 -5.2 46 Z"
      fill={skin.handleColor}
      stroke="rgba(15,23,42,0.42)"
      strokeWidth={0.9}
    />
    {/* Left glossy reflection along handle */}
    <Path d="M -2.5 29.5 L -3 46.5" stroke="rgba(255,255,255,0.32)" strokeWidth={1.3} strokeLinecap="round" />
    {/* Ribbed grip wrap bands */}
    <Line x1={-4.3} y1={31.5} x2={4.3} y2={33} stroke="rgba(0,0,0,0.38)" strokeWidth={1.4} />
    <Line x1={-4.6} y1={35.8} x2={4.6} y2={37.3} stroke="rgba(0,0,0,0.38)" strokeWidth={1.4} />
    <Line x1={-4.8} y1={40.2} x2={4.8} y2={41.7} stroke="rgba(0,0,0,0.38)" strokeWidth={1.4} />
    <Line x1={-4.9} y1={44.5} x2={4.9} y2={46} stroke="rgba(0,0,0,0.38)" strokeWidth={1.4} />

    {/* Handle rivets */}
    <Circle cx={0} cy={34.5} r={1.2} fill={skin.accentColor} />
    <Circle cx={0} cy={43.2} r={1.2} fill={skin.accentColor} />

    {/* Weighted pommel cap & lanyard ring */}
    <Circle cx={0} cy={52.5} r={4.2} fill={skin.accentColor} stroke="rgba(15,23,42,0.38)" strokeWidth={0.8} />
    <Circle cx={0} cy={52.5} r={1.9} fill="rgba(15,23,42,0.55)" />
  </G>
));

export function TargetHitGame() {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const { recordGameResult, gameProgress, coins, addCoins, isDark } = useBlinzo();
  const palette = isDark ? DarkColors : Colors;
  const savedLevel = Math.max(1, gameProgress.targetHit?.unlockedLevel ?? 1);
  const { scheduleTimeout, clearAllTimeouts } = useTimeoutRegistry();

  const [levelNum, setLevelNum] = useState(savedLevel);
  const [unlockedLevel, setUnlockedLevel] = useState(savedLevel);
  const [levelData, setLevelData] = useState<TargetHitLevel>(() => getTargetHitLevel(savedLevel));
  const [pinsLeft, setPinsLeft] = useState(() => getTargetHitLevel(savedLevel).pinsToStick);
  const [score, setScore] = useState(0);
  const [gemsCollected, setGemsCollected] = useState(0);
  const [ownedSkins, setOwnedSkins] = useState<string[]>(['steel']);
  const [activeSkinId, setActiveSkinId] = useState('steel');
  const [showPicker, setShowPicker] = useState(false);
  const [showSkins, setShowSkins] = useState(false);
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

  // Load persisted owned & equipped knife skins safely
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(TARGET_HIT_SKINS_KEY);
        if (!raw || cancelled) return;
        const parsed = JSON.parse(raw) as { owned?: string[]; active?: string };
        const validIds = new Set(PIN_SKINS.map((s) => s.id));
        const nextOwned = Array.isArray(parsed.owned)
          ? Array.from(new Set(['steel', ...parsed.owned.filter((id) => validIds.has(id))]))
          : ['steel'];
        const nextActive =
          parsed.active && nextOwned.includes(parsed.active) ? parsed.active : 'steel';
        setOwnedSkins(nextOwned);
        setActiveSkinId(nextActive);
      } catch {
        // Ignore corrupted storage and keep defaults
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persistSkins = useCallback(async (owned: string[], active: string) => {
    try {
      await AsyncStorage.setItem(TARGET_HIT_SKINS_KEY, JSON.stringify({ owned, active }));
    } catch {
      // Non-fatal storage error
    }
  }, []);

  const activeSkin = useMemo(
    () => PIN_SKINS.find((s) => s.id === activeSkinId) ?? PIN_SKINS[0],
    [activeSkinId]
  );

  // Clean responsive stage layout
  const stageW = Math.min(width - 16, 440);
  const stageH = Math.min(Math.max(height - 235, 360), 540);
  const cx = stageW / 2;
  const targetR = Math.round(Math.min(stageW * 0.23, 86));
  const cy = Math.round(stageH * 0.34);
  const launchY = stageH - 70;
  const rimY = cy + targetR;

  const [snap, setSnap] = useState<RenderSnapshot>(() => ({
    wheelAngle: 0,
    recoilY: 0,
    shakeX: 0,
    telegraphAlpha: 0,
    stuckAngles: [...getTargetHitLevel(savedLevel).prePins],
    gems: [...getTargetHitLevel(savedLevel).gems],
    flyingY: null,
    bouncingPin: null,
    particles: [],
    callouts: [],
    shatter: [],
  }));

  const simRef = useRef({
    playing: false,
    clearing: false,
    failed: false,
    wheelAngle: 0,
    elapsed: 0,
    recoilY: 0,
    shakeMag: 0,
    telegraphAlpha: 0,
    stuckAngles: [...levelData.prePins],
    gems: [...levelData.gems],
    pinsLeft: levelData.pinsToStick,
    score: 0,
    gemsCollected: 0,
    combo: 0,
    flyingY: null as number | null,
    bouncingPin: null as BouncingPin | null,
    particles: [] as Particle[],
    callouts: [] as FloatingCallout[],
    shatter: [] as ShatterPiece[],
    lastTime: 0,
    uid: 1,
  });

  const levelRef = useRef(levelData);
  levelRef.current = levelData;
  const overlayRef = useRef(overlay);
  overlayRef.current = overlay;
  const rafRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const spawnBurst = useCallback((x: number, y: number, color: string, count = 10) => {
    const s = simRef.current;
    for (let i = 0; i < count && s.particles.length < 36; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const spd = 90 + Math.random() * 190;
      s.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 40,
        size: 3 + Math.random() * 4,
        color: i % 3 === 0 ? '#FFFFFF' : color,
        life: 1,
      });
    }
  }, []);

  const spawnCallout = useCallback((x: number, y: number, text: string, color: string) => {
    const s = simRef.current;
    if (s.callouts.length >= 5) s.callouts.shift();
    s.callouts.push({ id: s.uid++, x, y, text, color, life: 1 });
  }, []);

  const loadLevel = useCallback(
    (lvl: number, showIntro = false) => {
      clearAllTimeouts();
      const clamped = Math.max(1, Math.min(TOTAL_TARGET_HIT_LEVELS, lvl));
      const data = getTargetHitLevel(clamped);
      setLevelNum(clamped);
      setLevelData(data);
      levelRef.current = data;
      setPinsLeft(data.pinsToStick);
      setScore(0);
      setGemsCollected(0);
      setShowConfetti(false);

      simRef.current = {
        playing: !showIntro,
        clearing: false,
        failed: false,
        wheelAngle: 0,
        elapsed: 0,
        recoilY: 0,
        shakeMag: 0,
        telegraphAlpha: 0,
        stuckAngles: [...data.prePins],
        gems: [...data.gems],
        pinsLeft: data.pinsToStick,
        score: 0,
        gemsCollected: 0,
        combo: 0,
        flyingY: null,
        bouncingPin: null,
        particles: [],
        callouts: [],
        shatter: [],
        lastTime: 0,
        uid: simRef.current.uid + 1,
      };
      setSnap({
        wheelAngle: 0,
        recoilY: 0,
        shakeX: 0,
        telegraphAlpha: 0,
        stuckAngles: [...data.prePins],
        gems: [...data.gems],
        flyingY: null,
        bouncingPin: null,
        particles: [],
        callouts: [],
        shatter: [],
      });
      setOverlay({ visible: showIntro, mode: 'intro' });
    },
    [clearAllTimeouts]
  );

  const triggerFail = useCallback(
    (reason: 'pin' | 'shield') => {
      const s = simRef.current;
      s.failed = true;
      s.playing = false;
      s.shakeMag = 10;
      s.flyingY = null;
      s.bouncingPin = {
        x: cx,
        y: rimY,
        vx: (Math.random() < 0.5 ? -1 : 1) * (180 + Math.random() * 90),
        vy: 140,
        rot: 0,
        vRot: (Math.random() < 0.5 ? -1 : 1) * 720,
        life: 1,
      };
      spawnBurst(cx, rimY, reason === 'shield' ? '#CBD5E1' : '#EF4444', 14);
      spawnCallout(cx, rimY - 20, reason === 'shield' ? 'BLOCKED!' : 'HIT PIN!', '#EF4444');
      playPinSound('clang');
      void AudioService.playHaptic('heavy');
      void recordGameResult({
        gameId: 'targetHit',
        score: s.score,
        coinsEarned: 3 + s.gemsCollected * 2,
        won: false,
      });
      scheduleTimeout(() => {
        setOverlay({ visible: true, mode: 'gameover', coinsEarned: 3 + s.gemsCollected * 2 });
      }, 480);
    },
    [cx, recordGameResult, rimY, scheduleTimeout, spawnBurst, spawnCallout]
  );

  const triggerClear = useCallback(() => {
    const s = simRef.current;
    const lvl = levelRef.current;
    s.clearing = true;
    s.playing = false;
    s.shakeMag = 8;

    const pieces: ShatterPiece[] = [];
    for (let i = 0; i < 4; i++) {
      const startDeg = i * 90;
      const midRad = ((startDeg + 45 - 90) * Math.PI) / 180;
      pieces.push({
        x: cx,
        y: cy,
        vx: Math.cos(midRad) * (170 + Math.random() * 90),
        vy: Math.sin(midRad) * (170 + Math.random() * 90) - 90,
        rot: s.wheelAngle,
        vRot: (i % 2 === 0 ? 1 : -1) * (240 + Math.random() * 140),
        color: i % 2 === 0 ? lvl.theme.face : lvl.theme.innerRing,
        startDeg,
      });
    }
    s.shatter = pieces;
    spawnBurst(cx, cy, lvl.theme.splinterColor, 20);
    playPinSound('shatter');
    void AudioService.playHaptic('success');
    setShowConfetti(true);

    const bonusCoins = lvl.rewardCoins + s.gemsCollected * 6;
    const finalScore = s.score + (lvl.isBoss ? 250 : 100);
    s.score = finalScore;
    setScore(finalScore);
    const nextUnlock = Math.max(unlockedLevel, Math.min(TOTAL_TARGET_HIT_LEVELS, lvl.level + 1));
    setUnlockedLevel(nextUnlock);
    void recordGameResult({
      gameId: 'targetHit',
      score: finalScore,
      coinsEarned: bonusCoins,
      levelCompleted: lvl.level,
      won: true,
    });
    scheduleTimeout(() => {
      setOverlay({ visible: true, mode: 'victory', coinsEarned: bonusCoins, stars: 3 });
    }, 620);
  }, [cx, cy, recordGameResult, scheduleTimeout, spawnBurst, unlockedLevel]);

  const handleThrow = useCallback(() => {
    const s = simRef.current;
    if (!s.playing || s.clearing || s.failed || overlayRef.current.visible) return;
    if (s.flyingY !== null || s.pinsLeft <= 0) return;
    s.flyingY = launchY;
    void AudioService.playHaptic('light');
  }, [launchY]);

  // Spacebar support for laptop/web play
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ArrowUp') {
        e.preventDefault();
        handleThrow();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleThrow]);

  useAppStatePause(() => {
    simRef.current.playing = false;
    setOverlay((prev) => (prev.visible ? prev : { visible: true, mode: 'paused' }));
  }, !overlay.visible);

  // Single 60/120Hz requestAnimationFrame physics loop
  useEffect(() => {
    mountedRef.current = true;
    const tick = (now: number) => {
      if (!mountedRef.current) return;
      const s = simRef.current;
      const dt = s.lastTime === 0 ? 0.016 : Math.min(0.04, Math.max(0.008, (now - s.lastTime) / 1000));
      s.lastTime = now;

      const lvl = levelRef.current;

      if (s.playing && !s.clearing && !s.failed) {
        s.elapsed += dt;
        let speed = lvl.baseSpeed;
        let telegraph = 0;

        if (lvl.pattern === 'reverse') {
          const cycle = s.elapsed % 4.4;
          if (cycle > 1.8 && cycle < 2.2) telegraph = (cycle - 1.8) / 0.4;
          if (cycle > 4.0) telegraph = (cycle - 4.0) / 0.4;
          speed = cycle < 2.2 ? lvl.baseSpeed : -lvl.baseSpeed;
        } else if (lvl.pattern === 'burst') {
          const cycle = s.elapsed % 3.2;
          if (cycle > 1.6 && cycle < 2.0) telegraph = (cycle - 1.6) / 0.4;
          speed = cycle < 2.0 ? lvl.baseSpeed * 0.78 : lvl.baseSpeed * 1.95;
        } else if (lvl.pattern === 'stutter') {
          const cycle = s.elapsed % 2.8;
          speed = cycle < 0.5 ? lvl.baseSpeed * 0.12 : lvl.baseSpeed * 1.35;
        } else if (lvl.pattern === 'pendulum') {
          speed = lvl.baseSpeed * 1.55 * Math.sin(s.elapsed * 1.75);
        }

        s.telegraphAlpha = telegraph;
        s.wheelAngle = normDeg(s.wheelAngle + speed * dt);
      } else {
        s.telegraphAlpha *= 0.85;
      }

      // Smooth recoil recovery & micro screen shake decay
      s.recoilY *= Math.pow(0.001, dt);
      if (Math.abs(s.recoilY) < 0.1) s.recoilY = 0;
      s.shakeMag *= Math.pow(0.002, dt);
      if (s.shakeMag < 0.2) s.shakeMag = 0;
      const shakeX = s.shakeMag > 0 ? Math.sin(now * 0.08) * s.shakeMag : 0;

      // Active pin flight + exact angular collision check on contact
      if (s.flyingY !== null && !s.failed && !s.clearing) {
        s.flyingY -= PIN_SPEED_FACTOR * dt;
        if (s.flyingY <= rimY) {
          const localHitDeg = normDeg(180 - s.wheelAngle);

          // 1. Check steel shield arcs first
          const hitShield = lvl.shields.some(
            (sh) => Math.abs(angleDiffDeg(localHitDeg, sh.angleDeg)) <= sh.halfWidthDeg + 3.5
          );
          if (hitShield) {
            triggerFail('shield');
          } else {
            // 2. Check existing stuck pins
            const hitPin = s.stuckAngles.some(
              (ang) => Math.abs(angleDiffDeg(localHitDeg, ang)) <= PIN_COLLISION_DEG
            );
            if (hitPin) {
              triggerFail('pin');
            } else {
              // 3. Clean stick!
              s.flyingY = null;
              s.stuckAngles.push(localHitDeg);
              s.pinsLeft -= 1;
              s.combo += 1;
              s.recoilY = -10;
              s.shakeMag = 3.5;

              let pts = 25;
              // Bonus gem slice check
              const gemIdx = s.gems.findIndex(
                (g) => Math.abs(angleDiffDeg(localHitDeg, g)) <= GEM_COLLISION_DEG
              );
              if (gemIdx !== -1) {
                s.gems.splice(gemIdx, 1);
                s.gemsCollected += 1;
                pts += 50;
                setGemsCollected(s.gemsCollected);
                spawnBurst(cx, rimY, '#22D3EE', 12);
                spawnCallout(cx, rimY - 26, '+50 GEM!', '#67E8F9');
                playPinSound('gem', s.combo);
              } else if (
                lvl.bonusZoneDeg !== null &&
                Math.abs(angleDiffDeg(localHitDeg, lvl.bonusZoneDeg)) <= BONUS_WEDGE_HALF_DEG
              ) {
                pts += 40;
                spawnBurst(cx, rimY, '#FDE047', 10);
                spawnCallout(cx, rimY - 26, 'PERFECT!', '#FDE047');
                playPinSound('perfect', s.combo);
              } else {
                spawnBurst(cx, rimY, lvl.theme.splinterColor, 8);
                playPinSound('stick', s.combo);
              }

              s.score += pts;
              setScore(s.score);
              setPinsLeft(s.pinsLeft);

              if (s.pinsLeft <= 0) {
                triggerClear();
              }
            }
          }
        }
      }

      // Update bouncing deflected pin
      if (s.bouncingPin) {
        s.bouncingPin.x += s.bouncingPin.vx * dt;
        s.bouncingPin.y += s.bouncingPin.vy * dt;
        s.bouncingPin.vy += 900 * dt;
        s.bouncingPin.rot += s.bouncingPin.vRot * dt;
        s.bouncingPin.life -= dt * 1.4;
        if (s.bouncingPin.life <= 0) s.bouncingPin = null;
      }

      // Update shatter wedges
      for (let i = s.shatter.length - 1; i >= 0; i--) {
        const sp = s.shatter[i];
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.vy += 760 * dt;
        sp.rot += sp.vRot * dt;
        if (sp.y > stageH + 180) s.shatter.splice(i, 1);
      }

      // Update particles
      for (let i = s.particles.length - 1; i >= 0; i--) {
        const p = s.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 420 * dt;
        p.life -= dt * 2.5;
        if (p.life <= 0) s.particles.splice(i, 1);
      }

      // Update callouts
      for (let i = s.callouts.length - 1; i >= 0; i--) {
        const c = s.callouts[i];
        c.y -= dt * 44;
        c.life -= dt * 1.6;
        if (c.life <= 0) s.callouts.splice(i, 1);
      }

      setSnap({
        wheelAngle: s.wheelAngle,
        recoilY: s.recoilY,
        shakeX,
        telegraphAlpha: s.telegraphAlpha,
        stuckAngles: [...s.stuckAngles],
        gems: [...s.gems],
        flyingY: s.flyingY,
        bouncingPin: s.bouncingPin ? { ...s.bouncingPin } : null,
        particles: s.particles.map((p) => ({ ...p })),
        callouts: s.callouts.map((c) => ({ ...c })),
        shatter: s.shatter.map((sp) => ({ ...sp })),
      });

      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      mountedRef.current = false;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [cx, cy, rimY, spawnBurst, spawnCallout, stageH, triggerClear, triggerFail]);

  const handleSelectOrBuySkin = (skin: PinSkin) => {
    if (ownedSkins.includes(skin.id)) {
      setActiveSkinId(skin.id);
      void persistSkins(ownedSkins, skin.id);
      AudioService.playEffect('select');
      return;
    }
    if (coins >= skin.cost) {
      const nextOwned = Array.from(new Set([...ownedSkins, skin.id]));
      void addCoins(-skin.cost);
      setOwnedSkins(nextOwned);
      setActiveSkinId(skin.id);
      void persistSkins(nextOwned, skin.id);
      AudioService.playEffect('coin');
      void AudioService.playHaptic('success');
    }
  };

  const bossBadge = levelData.isBoss;
  const totalPins = levelData.pinsToStick;

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Target Hit"
          levelLabel={bossBadge ? `BOSS ${levelNum}` : `LV ${levelNum}`}
          score={score}
          accentColor={bossBadge ? '#F59E0B' : '#F43F5E'}
          onPause={() => {
            simRef.current.playing = false;
            setOverlay({ visible: true, mode: 'paused' });
          }}
          onRestart={() => loadLevel(levelNum, false)}
        />

        {/* Boss / Theme Header Pill */}
        <View style={styles.statusRow}>
          <View
            style={[
              styles.themePill,
              {
                backgroundColor: bossBadge ? 'rgba(245,158,11,0.18)' : palette.surface,
                borderColor: bossBadge ? '#F59E0B' : palette.borderSubtle,
              },
            ]}
          >
            {bossBadge && <Ionicons name="trophy" size={13} color="#F59E0B" />}
            <Text
              style={[
                styles.themeText,
                { color: bossBadge ? '#D97706' : palette.textPrimary },
              ]}
            >
              {bossBadge ? levelData.bossTitle : levelData.theme.name.toUpperCase()}
            </Text>
          </View>

          <View
            style={[
              styles.patternPill,
              { backgroundColor: palette.surface, borderColor: palette.borderSubtle },
            ]}
          >
            <Ionicons name="sync" size={12} color="#0EA5E9" />
            <Text style={[styles.patternText, { color: palette.textSecondary }]}>
              {levelData.pattern.toUpperCase()}
            </Text>
          </View>

          {gemsCollected > 0 && (
            <View style={styles.gemPill}>
              <Text style={styles.gemPillText}>◆ {gemsCollected}</Text>
            </View>
          )}
        </View>

        {/* Interactive Play Stage */}
        <Pressable
          onPress={handleThrow}
          style={[styles.stageWrap, { width: stageW, height: stageH }]}
        >
          <ConfettiBurst active={showConfetti} />

          {/* Pin Queue Dots (Left Side) */}
          <View pointerEvents="none" style={styles.pinQueue}>
            {Array.from({ length: totalPins }, (_, i) => {
              const remaining = i < pinsLeft;
              return (
                <View
                  key={i}
                  style={[
                    styles.queuePip,
                    remaining
                      ? { backgroundColor: activeSkin.handleColor, borderColor: activeSkin.accentColor }
                      : { backgroundColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)', borderColor: 'transparent' },
                  ]}
                />
              );
            })}
          </View>

          <Svg width={stageW} height={stageH} style={{ transform: [{ translateX: snap.shakeX }] }}>
            {/* Telegraph Shimmer Ring before direction reversals/bursts */}
            {snap.telegraphAlpha > 0.04 && snap.shatter.length === 0 && (
              <Circle
                cx={cx}
                cy={cy + snap.recoilY}
                r={targetR + 16 + snap.telegraphAlpha * 8}
                fill="none"
                stroke="#FDE047"
                strokeWidth={3.5}
                opacity={snap.telegraphAlpha * 0.78}
              />
            )}

            {/* Rotating Target & Attached Entities */}
            {snap.shatter.length === 0 && (
              <G transform={`rotate(${snap.wheelAngle}, ${cx}, ${cy + snap.recoilY})`}>
                {/* Embedded Knives — anchored at bottom rim pointing INWARD (tip inside wood, handle outside) */}
                {snap.stuckAngles.map((deg, idx) => (
                  <G key={`sp-${idx}`} transform={`rotate(${deg - 180}, ${cx}, ${cy + snap.recoilY})`}>
                    <PinGlyph
                      x={cx}
                      y={cy + snap.recoilY + targetR - 14}
                      skin={activeSkin}
                    />
                  </G>
                ))}

                {/* Bonus Rim Gems — aligned precisely with bottom contact angle (deg - 180) */}
                {snap.gems.map((deg, idx) => (
                  <G key={`gem-${idx}`} transform={`rotate(${deg - 180}, ${cx}, ${cy + snap.recoilY})`}>
                    <Polygon
                      points={`${cx},${cy + snap.recoilY + targetR} ${cx + 9},${cy + snap.recoilY + targetR + 10} ${cx},${cy + snap.recoilY + targetR + 20} ${cx - 9},${cy + snap.recoilY + targetR + 10}`}
                      fill="#22D3EE"
                      stroke="#FFFFFF"
                      strokeWidth={1.6}
                    />
                  </G>
                ))}

                {/* Drop shadow & 3D timber side extrusion */}
                <Circle cx={cx} cy={cy + snap.recoilY + 9} r={targetR + 1} fill="rgba(0,0,0,0.28)" />
                <Circle cx={cx} cy={cy + snap.recoilY + 4} r={targetR} fill={levelData.theme.outerRing} />

                <Defs>
                  <RadialGradient id="targetFaceGrad" cx="42%" cy="38%" r="68%">
                    <Stop offset="0%" stopColor={levelData.theme.core} />
                    <Stop offset="42%" stopColor={levelData.theme.face} />
                    <Stop offset="85%" stopColor={levelData.theme.innerRing} />
                    <Stop offset="100%" stopColor={levelData.theme.outerRing} />
                  </RadialGradient>
                </Defs>

                {/* Outer Bark / Rind / Armor Ring */}
                <Circle cx={cx} cy={cy + snap.recoilY} r={targetR} fill={levelData.theme.outerRing} />
                {/* Bark notch texture ridges around outer circumference */}
                {levelData.theme.id === 'wood' &&
                  Array.from({ length: 18 }, (_, i) => {
                    const deg = i * 20;
                    const rad = ((deg - 90) * Math.PI) / 180;
                    const x1 = cx + (targetR - 9) * Math.cos(rad);
                    const y1 = cy + snap.recoilY + (targetR - 9) * Math.sin(rad);
                    const x2 = cx + targetR * Math.cos(rad);
                    const y2 = cy + snap.recoilY + targetR * Math.sin(rad);
                    return (
                      <Line
                        key={`bk-${i}`}
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke={i % 2 === 0 ? '#451A03' : '#92400E'}
                        strokeWidth={i % 3 === 0 ? 4.2 : 2.5}
                        strokeLinecap="round"
                      />
                    );
                  })}

                {/* Main Radial-Shaded Cross-Section Face */}
                <Circle cx={cx} cy={cy + snap.recoilY} r={targetR - 9} fill="url(#targetFaceGrad)" />

                {/* Inner cambium / rind edge ring */}
                <Circle
                  cx={cx}
                  cy={cy + snap.recoilY}
                  r={targetR - 11.5}
                  fill="none"
                  stroke={levelData.theme.id === 'watermelon' ? '#F0FDF4' : 'rgba(255,255,255,0.22)'}
                  strokeWidth={levelData.theme.id === 'watermelon' ? 5 : 2}
                />

                {/* Golden Precision Bonus Wedge */}
                {levelData.bonusZoneDeg !== null && (
                  <Path
                    d={wedgePath(
                      cx,
                      cy + snap.recoilY,
                      targetR - 9,
                      levelData.bonusZoneDeg - BONUS_WEDGE_HALF_DEG,
                      BONUS_WEDGE_HALF_DEG * 2
                    )}
                    fill="#FDE047"
                    opacity={0.62}
                  />
                )}

                {/* High-detail WOOD growth rings, radial split cracks & knot eyes */}
                {levelData.theme.id === 'wood' && (
                  <>
                    {[0.86, 0.77, 0.68, 0.59, 0.5, 0.41, 0.31, 0.21].map((frac, idx) => (
                      <Circle
                        key={`gr-${idx}`}
                        cx={cx + (idx % 2 === 0 ? 1 : -1)}
                        cy={cy + snap.recoilY + (idx % 3 === 0 ? -1 : 1)}
                        r={(targetR - 10) * frac}
                        fill="none"
                        stroke={idx % 2 === 0 ? 'rgba(92,40,10,0.44)' : 'rgba(254,243,199,0.26)'}
                        strokeWidth={idx % 3 === 0 ? 2.1 : 1.3}
                        strokeDasharray={idx % 2 === 0 ? undefined : '16,6'}
                      />
                    ))}
                    {/* Natural radial split cracks */}
                    <Path
                      d={`M ${cx + 2} ${cy + snap.recoilY - 2} Q ${cx + 18} ${cy + snap.recoilY - 14} ${cx + targetR * 0.68} ${cy + snap.recoilY - targetR * 0.28}`}
                      stroke="#451A03"
                      strokeWidth={1.8}
                      strokeLinecap="round"
                      fill="none"
                      opacity={0.68}
                    />
                    <Path
                      d={`M ${cx - 4} ${cy + snap.recoilY + 4} Q ${cx - 22} ${cy + snap.recoilY + 18} ${cx - targetR * 0.56} ${cy + snap.recoilY + targetR * 0.46}`}
                      stroke="#451A03"
                      strokeWidth={1.5}
                      strokeLinecap="round"
                      fill="none"
                      opacity={0.58}
                    />
                    <Path
                      d={`M ${cx + targetR * 0.12} ${cy + snap.recoilY + targetR * 0.72} L ${cx + targetR * 0.08} ${cy + snap.recoilY + targetR * 0.87}`}
                      stroke="#451A03"
                      strokeWidth={1.6}
                      strokeLinecap="round"
                      opacity={0.65}
                    />
                    {/* Organic wood knot eyes */}
                    <Ellipse
                      cx={cx - targetR * 0.38}
                      cy={cy + snap.recoilY - targetR * 0.26}
                      rx={8}
                      ry={5.5}
                      fill="#78350F"
                      opacity={0.55}
                    />
                    <Ellipse
                      cx={cx - targetR * 0.38}
                      cy={cy + snap.recoilY - targetR * 0.26}
                      rx={4}
                      ry={2.6}
                      fill="#451A03"
                      opacity={0.7}
                    />
                    <Ellipse
                      cx={cx + targetR * 0.36}
                      cy={cy + snap.recoilY + targetR * 0.34}
                      rx={6.5}
                      ry={4.5}
                      fill="#78350F"
                      opacity={0.48}
                    />
                    {/* Heartwood center pith */}
                    <Circle cx={cx} cy={cy + snap.recoilY} r={6} fill="#92400E" opacity={0.72} />
                    <Circle cx={cx} cy={cy + snap.recoilY} r={2.5} fill="#451A03" />
                  </>
                )}

                {/* Watermelon seeds */}
                {levelData.theme.id === 'watermelon' &&
                  [20, 68, 118, 162, 206, 250, 298, 340].map((deg, idx) => {
                    const rad = ((deg - 90) * Math.PI) / 180;
                    const rr = targetR * (idx % 2 === 0 ? 0.56 : 0.4);
                    return (
                      <Ellipse
                        key={`sd-${idx}`}
                        cx={cx + rr * Math.cos(rad)}
                        cy={cy + snap.recoilY + rr * Math.sin(rad)}
                        rx={3.6}
                        ry={2.2}
                        fill="#1E293B"
                        transform={`rotate(${deg}, ${cx + rr * Math.cos(rad)}, ${cy + snap.recoilY + rr * Math.sin(rad)})`}
                      />
                    );
                  })}

                {/* Swiss Cheese recessed holes */}
                {levelData.theme.id === 'cheese' && (
                  <>
                    <Circle cx={cx - 28} cy={cy + snap.recoilY - 18} r={9} fill="#CA8A04" opacity={0.62} />
                    <Circle cx={cx + 26} cy={cy + snap.recoilY - 10} r={11} fill="#CA8A04" opacity={0.55} />
                    <Circle cx={cx - 6} cy={cy + snap.recoilY + 28} r={8} fill="#CA8A04" opacity={0.6} />
                    <Circle cx={cx + 20} cy={cy + snap.recoilY + 24} r={5.5} fill="#CA8A04" opacity={0.52} />
                  </>
                )}

                {/* Iron Vault rivets & spokes */}
                {levelData.theme.id === 'vault' &&
                  Array.from({ length: 8 }, (_, i) => {
                    const deg = i * 45;
                    const rad = ((deg - 90) * Math.PI) / 180;
                    const rx = cx + (targetR - 17) * Math.cos(rad);
                    const ry = cy + snap.recoilY + (targetR - 17) * Math.sin(rad);
                    return (
                      <G key={`vt-${i}`}>
                        <Line
                          x1={cx}
                          y1={cy + snap.recoilY}
                          x2={rx}
                          y2={ry}
                          stroke="#1E293B"
                          strokeWidth={2.5}
                          opacity={0.55}
                        />
                        <Circle cx={rx} cy={ry} r={3.5} fill="#CBD5E1" stroke="#0F172A" strokeWidth={1} />
                      </G>
                    );
                  })}

                {/* Cyber Core / Non-wood inner bullseye rings */}
                {levelData.theme.id !== 'wood' && (
                  <>
                    <Circle
                      cx={cx}
                      cy={cy + snap.recoilY}
                      r={targetR * 0.62}
                      fill="none"
                      stroke={levelData.theme.innerRing}
                      strokeWidth={5.5}
                    />
                    <Circle
                      cx={cx}
                      cy={cy + snap.recoilY}
                      r={targetR * 0.3}
                      fill={levelData.theme.core}
                    />
                  </>
                )}

                {/* Top-left warm sunlight gloss arc */}
                <Path
                  d={polarArcPath(cx, cy + snap.recoilY, targetR - 14.5, -30, 42)}
                  stroke="rgba(255,255,255,0.48)"
                  strokeWidth={4.8}
                  strokeLinecap="round"
                  fill="none"
                />

                {/* Crosshair ticks */}
                <Line
                  x1={cx}
                  y1={cy + snap.recoilY - 10}
                  x2={cx}
                  y2={cy + snap.recoilY + 10}
                  stroke={levelData.theme.outerRing}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                />
                <Line
                  x1={cx - 10}
                  y1={cy + snap.recoilY}
                  x2={cx + 10}
                  y2={cy + snap.recoilY}
                  stroke={levelData.theme.outerRing}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                />

                {/* Metal Shield Arcs */}
                {levelData.shields.map((sh, idx) => (
                  <Path
                    key={`sh-${idx}`}
                    d={polarArcPath(cx, cy + snap.recoilY, targetR + 6, sh.angleDeg, sh.halfWidthDeg)}
                    stroke="#CBD5E1"
                    strokeWidth={9}
                    strokeLinecap="round"
                    fill="none"
                  />
                ))}
              </G>
            )}

            {/* Shatter Wedges on Stage Clear */}
            {snap.shatter.map((sp, i) => (
              <G
                key={`wt-${i}`}
                transform={`translate(${sp.x - cx}, ${sp.y - cy}) rotate(${sp.rot}, ${cx}, ${cy})`}
              >
                <Path d={wedgePath(cx, cy, targetR, sp.startDeg, 88)} fill={sp.color} />
              </G>
            ))}

            {/* Flying Pin */}
            {snap.flyingY !== null && <PinGlyph x={cx} y={snap.flyingY} skin={activeSkin} />}

            {/* Ready Pin at Launcher */}
            {snap.flyingY === null && pinsLeft > 0 && !simRef.current.failed && !simRef.current.clearing && (
              <PinGlyph x={cx} y={launchY} skin={activeSkin} />
            )}

            {/* Deflected Bouncing Pin */}
            {snap.bouncingPin && (
              <G
                transform={`translate(${snap.bouncingPin.x}, ${snap.bouncingPin.y}) rotate(${snap.bouncingPin.rot})`}
                opacity={Math.max(0, snap.bouncingPin.life)}
              >
                <PinGlyph x={0} y={-28} skin={activeSkin} />
              </G>
            )}

            {/* Burst Particles */}
            {snap.particles.map((p, i) => (
              <Circle
                key={`pt-${i}`}
                cx={p.x}
                cy={p.y}
                r={p.size}
                fill={p.color}
                opacity={Math.max(0, p.life)}
              />
            ))}
          </Svg>

          {/* Floating Callouts */}
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {snap.callouts.map((c) => (
              <Text
                key={c.id}
                style={[
                  styles.calloutText,
                  {
                    left: c.x - 60,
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

          {!overlay.visible && pinsLeft === levelData.pinsToStick && snap.flyingY === null && (
            <Text pointerEvents="none" style={[styles.tapHint, { color: palette.textMuted }]}>
              TAP TO THROW
            </Text>
          )}
        </Pressable>

        {/* Bottom Dock: Skins & 1–100 Locked Levels */}
        <View
          style={[
            styles.bottomDock,
            { backgroundColor: palette.glassSurfaceStrong, borderColor: palette.borderSubtle },
            Shadows.button,
          ]}
        >
          <Pressable
            onPress={() => setShowSkins(true)}
            style={[styles.dockBtn, { backgroundColor: palette.surfaceLight }]}
          >
            <Ionicons name="color-palette" size={17} color="#0EA5E9" />
            <Text style={[styles.dockText, { color: palette.textPrimary }]}>Skins</Text>
          </Pressable>
          <Pressable
            onPress={() => setShowPicker(true)}
            style={[styles.dockBtn, { backgroundColor: palette.surfaceLight }]}
          >
            <Ionicons name="grid" size={16} color={palette.textPrimary} />
            <Text style={[styles.dockText, { color: palette.textPrimary }]}>
              {Math.min(unlockedLevel, TOTAL_TARGET_HIT_LEVELS)} / {TOTAL_TARGET_HIT_LEVELS}
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>

      {/* Pin Skins Shop Modal */}
      <Modal
        visible={showSkins}
        transparent
        animationType="fade"
        onRequestClose={() => setShowSkins(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: palette.surface, borderColor: palette.borderSubtle }]}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Pin Skins</Text>
                <Text style={[styles.modalSub, { color: palette.textMuted }]}>
                  Your Coins: {coins}
                </Text>
              </View>
              <Pressable onPress={() => setShowSkins(false)} hitSlop={8}>
                <Ionicons name="close-circle" size={28} color={palette.textMuted} />
              </Pressable>
            </View>
            <View style={{ gap: 8 }}>
              {PIN_SKINS.map((skin) => {
                const owned = ownedSkins.includes(skin.id);
                const selected = skin.id === activeSkinId;
                const canBuy = coins >= skin.cost;
                return (
                  <Pressable
                    key={skin.id}
                    onPress={() => handleSelectOrBuySkin(skin)}
                    style={[
                      styles.skinRow,
                      {
                        backgroundColor: selected ? 'rgba(14,165,233,0.16)' : palette.surfaceLight,
                        borderColor: selected ? '#0EA5E9' : palette.borderSubtle,
                      },
                    ]}
                  >
                    <Svg width={36} height={46} viewBox="-12 0 24 60">
                      <PinGlyph x={0} y={2} skin={skin} />
                    </Svg>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.skinName, { color: palette.textPrimary }]}>
                        {skin.name}
                      </Text>
                      <Text style={[styles.skinMeta, { color: palette.textMuted }]}>
                        {selected ? 'Equipped' : owned ? 'Owned — tap to equip' : `${skin.cost} coins`}
                      </Text>
                    </View>
                    <LinearGradient
                      colors={selected ? ['#10B981', '#06B6D4'] : owned ? ['#0EA5E9', '#2563EB'] : canBuy ? ['#F59E0B', '#D97706'] : ['#64748B', '#475569']}
                      style={styles.skinBtn}
                    >
                      <Text style={styles.skinBtnText}>
                        {selected ? 'ON' : owned ? 'USE' : `${skin.cost}`}
                      </Text>
                    </LinearGradient>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </Modal>

      {/* Locked 1–100 Level Selector */}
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
              { maxHeight: '76%', backgroundColor: palette.surface, borderColor: palette.borderSubtle },
            ]}
          >
            <View style={styles.modalHeader}>
              <View>
                <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>
                  Select Level (1–100)
                </Text>
                <Text style={[styles.modalSub, { color: palette.textMuted }]}>
                  Boss targets every 5th stage!
                </Text>
              </View>
              <Pressable onPress={() => setShowPicker(false)} hitSlop={8}>
                <Ionicons name="close-circle" size={28} color={palette.textMuted} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.pickerGrid}>
              {Array.from({ length: TOTAL_TARGET_HIT_LEVELS }, (_, i) => {
                const lvl = i + 1;
                const locked = lvl > unlockedLevel;
                const isBoss = lvl % 5 === 0;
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
                          ? '#F43F5E'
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
                        <Text
                          style={[
                            styles.lvlText,
                            { color: active ? '#FFFFFF' : palette.textPrimary },
                          ]}
                        >
                          {lvl}
                        </Text>
                        {isBoss && (
                          <Ionicons
                            name="trophy"
                            size={10}
                            color={active ? '#FEF08A' : '#D97706'}
                          />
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
              ? 'BOSS SHATTERED!'
              : `Level ${levelNum} Clear!`
            : overlay.mode === 'gameover'
              ? 'Target Blocked!'
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : 'Target Hit'
        }
        subtitle={
          overlay.mode === 'intro'
            ? 'Tap anywhere to throw pins into the spinning target. Avoid stuck pins & steel shields!'
            : overlay.mode === 'victory'
              ? `Sliced ${gemsCollected} gems • Ready for Stage ${Math.min(TOTAL_TARGET_HIT_LEVELS, levelNum + 1)}!`
              : overlay.mode === 'gameover'
                ? `${pinsLeft} ${pinsLeft === 1 ? 'pin' : 'pins'} left — time the spin and strike again!`
                : `${pinsLeft} pins remaining on ${levelData.theme.name}`
        }
        score={score}
        coinsEarned={overlay.coinsEarned}
        stars={overlay.stars}
        primaryLabel={
          overlay.mode === 'paused'
            ? 'Resume'
            : overlay.mode === 'victory'
              ? levelNum < TOTAL_TARGET_HIT_LEVELS
                ? `Stage ${levelNum + 1}`
                : 'Play Again'
              : overlay.mode === 'gameover'
                ? 'Retry'
                : 'Play Now'
        }
        onPrimary={() => {
          if (overlay.mode === 'paused') {
            simRef.current.playing = true;
            setOverlay({ visible: false, mode: 'paused' });
          } else if (overlay.mode === 'victory') {
            loadLevel(levelNum < TOTAL_TARGET_HIT_LEVELS ? levelNum + 1 : 1, false);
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
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: Spacing.md,
  },
  themePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    borderWidth: 1.2,
  },
  themeText: {
    ...Typography.badge,
    fontSize: 10.5,
  },
  patternPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    borderWidth: 1.2,
  },
  patternText: {
    ...Typography.badge,
    fontSize: 10,
  },
  gemPill: {
    backgroundColor: 'rgba(34,211,238,0.18)',
    borderColor: '#22D3EE',
    borderWidth: 1.2,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  gemPillText: {
    ...Typography.badge,
    fontSize: 10.5,
    color: '#0891B2',
  },
  stageWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinQueue: {
    position: 'absolute',
    left: 14,
    bottom: 24,
    gap: 6,
    zIndex: 10,
  },
  queuePip: {
    width: 11,
    height: 11,
    borderRadius: 6,
    borderWidth: 1.4,
  },
  calloutText: {
    position: 'absolute',
    width: 120,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '900',
    textShadowColor: 'rgba(0,0,0,0.65)',
    textShadowOffset: { width: 0, height: 1.5 },
    textShadowRadius: 3,
  },
  tapHint: {
    position: 'absolute',
    bottom: 6,
    ...Typography.badge,
    fontSize: 11,
    letterSpacing: 1.2,
  },
  bottomDock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 6,
    borderRadius: Radii.pill,
    borderWidth: 1.4,
  },
  dockBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: Radii.pill,
  },
  dockText: {
    ...Typography.badge,
    fontSize: 12,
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
    marginBottom: 12,
  },
  modalTitle: {
    ...Typography.h3,
  },
  modalSub: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  skinRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 8,
    borderRadius: Radii.lg,
    borderWidth: 1.4,
  },
  skinName: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  skinMeta: {
    fontSize: 11,
    fontWeight: '600',
  },
  skinBtn: {
    minWidth: 58,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    alignItems: 'center',
  },
  skinBtnText: {
    ...Typography.badge,
    color: '#FFFFFF',
    fontSize: 11,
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
