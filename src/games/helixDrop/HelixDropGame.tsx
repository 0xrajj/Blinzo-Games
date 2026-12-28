import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  GestureResponderEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ExpoWebGLRenderingContext, GLView } from 'expo-gl';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as THREE from 'three';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { AudioService } from '@/services/audio/audioService';
import { disposeThreeResources, safeEndFrame } from '@/utils/webglCleanup';
import { Radii, Spacing, Typography } from '@/theme';

const TOTAL_LEVELS = 100;
const TOWER_RADIUS = 1.05;
const RING_OUTER_R = 2.68;
const RING_THICKNESS = 0.28;
const RING_SPACING = 2.55;
const BALL_R = 0.46;
const BALL_Z = 1.96; // Bigger heavy stone boulder centered cleanly on the wedges
const SLICES = 12; // 12 wedges per floor (30° each)
const SLICE_ARC = (Math.PI * 2) / SLICES;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise(x: number, y: number, period: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const x0 = ((xi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y0 = ((yi % period) + period) % period;
  const y1 = (y0 + 1) % period;
  const a = hash2D(x0, y0);
  const b = hash2D(x1, y0);
  const c = hash2D(x0, y1);
  const d = hash2D(x1, y1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function playHelixSound(kind: 'bounce' | 'break' | 'smash' | 'gameover', combo = 0) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctor) {
        const ctx = new Ctor();
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        if (kind === 'bounce') {
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(175, now);
          osc.frequency.exponentialRampToValueAtTime(64, now + 0.11);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.22, now + 0.008);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.14);
          return;
        }
        if (kind === 'break' || kind === 'smash') {
          const base = 260 + Math.min(combo, 8) * 55;
          osc.type = kind === 'smash' ? 'sawtooth' : 'sine';
          osc.frequency.setValueAtTime(base, now);
          osc.frequency.exponentialRampToValueAtTime(base * 1.6, now + 0.12);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(kind === 'smash' ? 0.22 : 0.18, now + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.19);
          return;
        }
      }
    } catch {
      // Fallback below
    }
  }
  if (kind === 'bounce') {
    AudioService.playEffect('pop');
    void AudioService.playHaptic('light');
  } else if (kind === 'break') {
    AudioService.playEffect('whoosh');
    void AudioService.playHaptic('medium');
  } else if (kind === 'smash') {
    AudioService.playEffect('success');
    void AudioService.playHaptic('heavy');
  } else {
    AudioService.playEffect('gameover');
    void AudioService.playHaptic('heavy');
  }
}

/**
 * Lightweight, fast, realistic procedural textures via THREE.DataTexture.
 * Uses clean RGBA textures optimized for instant compilation on Android Expo Go, iOS & Web.
 */
function createFastRealisticTextures() {
  const mkTex = (data: Uint8Array, size: number, repX: number, repY: number) => {
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repX, repY);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };

  // 1. Ultra-Detailed Carved Ashlar Stone / Granite Masonry Pillar (256x256 Albedo + Bump)
  const pSize = 256;
  const pData = new Uint8Array(pSize * pSize * 4);
  const pBump = new Uint8Array(pSize * pSize * 4);
  for (let y = 0; y < pSize; y++) {
    const course = Math.floor(y / 32); // 8 horizontal carved stone courses per tile
    const courseLocalY = y % 32;
    const xShift = (course % 2) * 32; // staggered running-bond masonry joints
    for (let x = 0; x < pSize; x++) {
      const localX = (x + xShift) % 64;
      const isHorizJoint = courseLocalY <= 1 || courseLocalY >= 30;
      const isVertJoint = localX <= 1 || localX >= 62;
      const isJoint = isHorizJoint || isVertJoint;

      // Subtle per-block tone tint so each quarried block feels distinct
      const blockId = hash2D(course * 7.3 + 1.1, Math.floor((x + xShift) / 64) * 5.7);
      const blockTint = (blockId - 0.5) * 30;

      // 4-octave procedural rock noise + strata + chisel fluting + hairline cracks
      const f1 = smoothNoise(x * 0.05, y * 0.05, pSize);
      const f2 = smoothNoise(x * 0.14, y * 0.14, pSize);
      const f3 = smoothNoise(x * 0.32, y * 0.32, pSize);
      const f4 = smoothNoise(x * 0.65, y * 0.65, pSize);
      const speck = hash2D(x * 2.3, y * 2.9);
      const mineral = speck > 0.94 ? 34 : speck < 0.06 ? -30 : 0;
      const strata = Math.sin(y * 0.14 + f1 * 7.5) * 9;
      const chisel = Math.sin(x * 0.45) * 4.5;
      const crackWave = Math.abs(Math.sin((x * 0.09 + y * 0.06) + f2 * 3.8));
      const isCrack = !isJoint && crackWave < 0.045 && blockId > 0.45;

      const idx = (y * pSize + x) * 4;
      if (isJoint) {
        // Deep recessed weathered dark mortar seam
        const mv = Math.round(42 + f2 * 18);
        pData[idx] = mv;
        pData[idx + 1] = mv - 2;
        pData[idx + 2] = mv - 5;
        pData[idx + 3] = 255;
        pBump[idx] = 18;
        pBump[idx + 1] = 18;
        pBump[idx + 2] = 18;
        pBump[idx + 3] = 255;
      } else {
        // Natural bevel shading near stone block edges
        const edgeBevel =
          courseLocalY <= 3 ? 18 : courseLocalY >= 27 ? -18 : localX <= 3 ? 12 : localX >= 59 ? -14 : 0;
        const crackDark = isCrack ? -42 : 0;
        const base =
          132 +
          blockTint +
          (f1 - 0.5) * 44 +
          (f2 - 0.5) * 28 +
          (f3 - 0.5) * 18 +
          (f4 - 0.5) * 10 +
          strata +
          chisel +
          mineral +
          edgeBevel +
          crackDark;
        // Warm weathered limestone / granite tone
        pData[idx] = Math.max(32, Math.min(238, Math.round(base + 6)));
        pData[idx + 1] = Math.max(30, Math.min(232, Math.round(base + 2)));
        pData[idx + 2] = Math.max(28, Math.min(224, Math.round(base - 6)));
        pData[idx + 3] = 255;

        const bv = Math.max(
          16,
          Math.min(255, Math.round(140 + (f2 - 0.5) * 76 + (f3 - 0.5) * 55 + chisel * 2 + mineral + crackDark))
        );
        pBump[idx] = bv;
        pBump[idx + 1] = bv;
        pBump[idx + 2] = bv;
        pBump[idx + 3] = 255;
      }
    }
  }

  // 2. Detailed Chiseled Stone / Concrete Platform Wedge Texture (128x128 Albedo + Bump)
  const wSize = 128;
  const wData = new Uint8Array(wSize * wSize * 4);
  const wBump = new Uint8Array(wSize * wSize * 4);
  for (let y = 0; y < wSize; y++) {
    for (let x = 0; x < wSize; x++) {
      const f1 = smoothNoise(x * 0.09, y * 0.09, wSize);
      const f2 = smoothNoise(x * 0.24, y * 0.24, wSize);
      const f3 = smoothNoise(x * 0.55, y * 0.55, wSize);
      const speck = hash2D(x * 2.1, y * 2.3);
      const grit = speck > 0.93 ? 28 : speck < 0.07 ? -26 : 0;
      const border = x < 3 || x > wSize - 4 || y < 3 || y > wSize - 4 ? -22 : 0;
      const v = Math.min(255, Math.max(90, Math.round(188 + (f1 - 0.5) * 44 + (f2 - 0.5) * 28 + (f3 - 0.5) * 16 + grit + border)));
      const idx = (y * wSize + x) * 4;
      wData[idx] = v;
      wData[idx + 1] = v;
      wData[idx + 2] = Math.min(255, v + 3);
      wData[idx + 3] = 255;
      const bv = Math.min(255, Math.max(20, Math.round(135 + (f2 - 0.5) * 80 + (f3 - 0.5) * 65 + grit + border)));
      wBump[idx] = bv;
      wBump[idx + 1] = bv;
      wBump[idx + 2] = bv;
      wBump[idx + 3] = 255;
    }
  }

  // 2b. Cracked Stone Impact Scuff & Dust Decal (64x64 RGBA with radial alpha)
  const dSize = 64;
  const dData = new Uint8Array(dSize * dSize * 4);
  const dc = dSize / 2;
  for (let y = 0; y < dSize; y++) {
    for (let x = 0; x < dSize; x++) {
      const dx = x - dc;
      const dy = y - dc;
      const dist = Math.hypot(dx, dy) / dc;
      const ang = Math.atan2(dy, dx);
      // Radial hairline fracture spokes + dusty ring
      const crack = Math.abs(Math.sin(ang * 5.0 + smoothNoise(x * 0.25, y * 0.25, dSize) * 2.2));
      const isCrack = dist > 0.14 && dist < 0.88 && crack < 0.1;
      const ringDust = Math.exp(-Math.pow((dist - 0.48) * 5.0, 2));
      const alpha = Math.max(0, Math.min(1, (isCrack ? 0.85 * (1 - dist * 0.6) : 0) + ringDust * 0.52 + (dist < 0.34 ? 0.42 : 0)));
      const idx = (y * dSize + x) * 4;
      dData[idx] = isCrack ? 24 : 212;
      dData[idx + 1] = isCrack ? 22 : 206;
      dData[idx + 2] = isCrack ? 20 : 196;
      dData[idx + 3] = Math.round(alpha * 225);
    }
  }

  // 3. Industrial Hazard Warning Stripe Texture
  const hSize = 64;
  const hData = new Uint8Array(hSize * hSize * 4);
  for (let y = 0; y < hSize; y++) {
    for (let x = 0; x < hSize; x++) {
      const stripe = ((x + y) >> 3) & 1;
      const n = hash2D(x * 1.4, y * 1.4) * 14;
      const idx = (y * hSize + x) * 4;
      if (stripe === 0) {
        hData[idx] = Math.min(255, Math.round(240 + n));
        hData[idx + 1] = Math.round(46 + n * 0.4);
        hData[idx + 2] = Math.round(52 + n * 0.3);
      } else {
        hData[idx] = Math.round(38 + n * 0.3);
        hData[idx + 1] = Math.round(16 + n * 0.2);
        hData[idx + 2] = Math.round(20 + n * 0.2);
      }
      hData[idx + 3] = 255;
    }
  }

  // 4. Realistic 128x128 Raw Granite / Basalt Stone Boulder Texture + Bump
  const bSize = 128;
  const bData = new Uint8Array(bSize * bSize * 4);
  const bBump = new Uint8Array(bSize * bSize * 4);
  for (let y = 0; y < bSize; y++) {
    for (let x = 0; x < bSize; x++) {
      const f1 = smoothNoise(x * 0.08, y * 0.08, bSize);
      const f2 = smoothNoise(x * 0.22, y * 0.22, bSize);
      const f3 = smoothNoise(x * 0.48, y * 0.48, bSize);
      const speck = hash2D(x * 2.1, y * 2.7);
      // Natural white quartz crystals + black mica flakes + subtle mineral veins
      const veinVal = Math.sin((x + f1 * 24) * 0.13 + (y + f2 * 10) * 0.09);
      const vein = veinVal > 0.88 ? 42 : 0;
      const fissure = veinVal < -0.94 ? -48 : 0;
      const quartz = speck > 0.93 ? 46 : 0;
      const mica = speck < 0.08 ? -42 : 0;

      const base = 118 + (f1 - 0.5) * 46 + (f2 - 0.5) * 32 + (f3 - 0.5) * 18 + vein + fissure + quartz + mica;
      const idx = (y * bSize + x) * 4;
      bData[idx] = Math.max(24, Math.min(242, Math.round(base + 4)));
      bData[idx + 1] = Math.max(24, Math.min(238, Math.round(base + 2)));
      bData[idx + 2] = Math.max(24, Math.min(234, Math.round(base - 3)));
      bData[idx + 3] = 255;

      const bv = Math.max(15, Math.min(255, Math.round(135 + (f2 - 0.5) * 80 + (f3 - 0.5) * 65 + fissure + quartz * 0.4)));
      bBump[idx] = bv;
      bBump[idx + 1] = bv;
      bBump[idx + 2] = bv;
      bBump[idx + 3] = 255;
    }
  }

  // 5. Soft Radial Contact Shadow Disc Texture (grounding ball & platforms)
  const sSize = 64;
  const sData = new Uint8Array(sSize * sSize * 4);
  const sc = sSize / 2;
  for (let y = 0; y < sSize; y++) {
    for (let x = 0; x < sSize; x++) {
      const dist = Math.hypot(x - sc, y - sc) / sc;
      const alpha = Math.max(0, Math.pow(1 - Math.min(1, dist), 1.9));
      const idx = (y * sSize + x) * 4;
      sData[idx] = 8;
      sData[idx + 1] = 10;
      sData[idx + 2] = 14;
      sData[idx + 3] = Math.round(alpha * 220);
    }
  }

  return {
    pillar: mkTex(pData, pSize, 2, 7),
    pillarBump: mkTex(pBump, pSize, 2, 7),
    wedge: mkTex(wData, wSize, 1, 1),
    wedgeBump: mkTex(wBump, wSize, 1, 1),
    impactDecal: mkTex(dData, dSize, 1, 1),
    shadowDisc: mkTex(sData, sSize, 1, 1),
    hazard: mkTex(hData, hSize, 2, 1),
    ball: mkTex(bData, bSize, 1, 1),
    ballBump: mkTex(bBump, bSize, 1, 1),
  };
}

type SliceKind = 'safe' | 'hazard' | 'gap';

interface RingData {
  y: number;
  slices: SliceKind[];
  cleared: boolean;
  group: THREE.Group;
}

interface ShardParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  life: number;
}

interface SplashRing {
  mesh: THREE.Mesh;
  life: number;
}

const LEVEL_THEMES = [
  { bg: '#0B1220', fog: '#0E172A', safe: '#2DD4BF', finish: '#FACC15' },
  { bg: '#130F1F', fog: '#1E1633', safe: '#A78BFA', finish: '#FDE047' },
  { bg: '#0C1712', fog: '#12261E', safe: '#34D399', finish: '#FBBF24' },
  { bg: '#1A110E', fog: '#2B1B15', safe: '#FB923C', finish: '#38BDF8' },
];

/**
 * Exact slice index directly under the ball sitting on the +Z axis (world theta = 0 in Three.js CylinderGeometry!).
 *
 * In Three.js CylinderGeometry(rTop, rBot, h, segs, 1, false, thetaStart, thetaLength):
 *   x = r * sin(theta), z = r * cos(theta)
 *   So theta = 0 points straight toward +Z (directly at the ball!).
 * When towerGroup.rotation.y = R, a slice built with thetaStart = i * SLICE_ARC sits at world angle:
 *   worldTheta = i * SLICE_ARC + R
 * For the ball at worldTheta = 0:
 *   i * SLICE_ARC + R ≡ 0 (mod 2π)  ==>  i * SLICE_ARC ≡ -R (mod 2π)
 */
function getSliceIndexAtBall(towerRot: number): number {
  const twoPi = Math.PI * 2;
  const localTheta = ((-towerRot % twoPi) + twoPi) % twoPi;
  return Math.floor(localTheta / SLICE_ARC) % SLICES;
}

export const HelixDropGame: React.FC = () => {
  const router = useRouter();
  const { gameProgress, highScores, recordGameResult, settings } = useBlinzo();
  const unlockedLevel = Math.min(
    TOTAL_LEVELS,
    Math.max(1, gameProgress.helixDrop?.unlockedLevel ?? 1)
  );
  const bestScore = highScores.helixDrop ?? 0;

  const [levelNum, setLevelNum] = useState(() => unlockedLevel);
  const [floor, setFloor] = useState(0);
  const [totalFloors, setTotalFloors] = useState(12);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [glKey, setGlKey] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);

  // Step-by-step verified loading state
  const [isSceneReady, setIsSceneReady] = useState(false);
  const [loadingStep, setLoadingStep] = useState('Initializing 3D WebGL context...');
  const [loadError, setLoadError] = useState<string | null>(null);

  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    title?: string;
    subtitle?: string;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const theme = LEVEL_THEMES[(levelNum - 1) % LEVEL_THEMES.length];

  const simRef = useRef({
    playing: false,
    levelNum: unlockedLevel,
    towerRot: 0,
    rotVel: 0,
    ballY: 1.4,
    ballVy: 0,
    squash: 1,
    combo: 0,
    score: 0,
    floor: 0,
    totalFloors: 12,
    cameraY: 3.1,
    dragging: false,
    lastTouchX: 0,
    rings: [] as RingData[],
    shards: [] as ShardParticle[],
    splashes: [] as SplashRing[],
    lastFrame: 0,
    mounted: true,
  });
  const rafRef = useRef<number | null>(null);
  const cleanupGlRef = useRef<(() => void) | null>(null);
  const graphicsRef = useRef(settings.graphicsQuality);
  graphicsRef.current = settings.graphicsQuality;

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (cleanupGlRef.current) {
      cleanupGlRef.current();
      cleanupGlRef.current = null;
    }
  }, []);

  useEffect(() => {
    simRef.current.mounted = true;
    return () => {
      simRef.current.mounted = false;
      stopLoop();
    };
  }, [stopLoop]);

  const handleBackgroundPause = useCallback(() => {
    if (simRef.current.playing) {
      simRef.current.playing = false;
      setOverlay({ visible: true, mode: 'paused' });
    }
  }, []);
  useAppStatePause(handleBackgroundPause, !overlay.visible);

  const startLevel = useCallback(
    (nextLevel: number, showIntro = false) => {
      stopLoop();
      const clamped = Math.max(1, Math.min(TOTAL_LEVELS, nextLevel));
      const floors = Math.min(26, 10 + Math.floor((clamped - 1) / 5));
      simRef.current = {
        ...simRef.current,
        playing: !showIntro,
        levelNum: clamped,
        towerRot: 0,
        rotVel: 0,
        ballY: 1.4,
        ballVy: 0,
        squash: 1,
        combo: 0,
        score: clamped === levelNum ? 0 : simRef.current.score,
        floor: 0,
        totalFloors: floors,
        cameraY: 3.1,
        dragging: false,
        rings: [],
        shards: [],
        splashes: [],
        lastFrame: 0,
      };
      setLevelNum(clamped);
      setFloor(0);
      setTotalFloors(floors);
      setCombo(0);
      if (showIntro) setScore(0);
      setShowConfetti(false);
      setIsSceneReady(false);
      setLoadError(null);
      setLoadingStep('Initializing 3D WebGL context...');
      setGlKey((k) => k + 1);
      setOverlay({ visible: showIntro, mode: 'intro' });
    },
    [levelNum, stopLoop]
  );

  const handleTouchStart = (e: GestureResponderEvent) => {
    simRef.current.dragging = true;
    simRef.current.lastTouchX = e.nativeEvent.pageX;
    simRef.current.rotVel = 0;
  };

  const handleTouchMove = (e: GestureResponderEvent) => {
    const s = simRef.current;
    if (!s.dragging || !s.playing) return;
    const dx = e.nativeEvent.pageX - s.lastTouchX;
    s.lastTouchX = e.nativeEvent.pageX;
    const deltaRot = dx * 0.0115;
    s.towerRot += deltaRot;
    s.rotVel = deltaRot * 0.7;
  };

  const handleTouchEnd = () => {
    simRef.current.dragging = false;
  };

  const onContextCreate = useCallback(
    async (gl: ExpoWebGLRenderingContext) => {
      try {
        stopLoop();
        const s = simRef.current;
        if (!s.mounted) return;

        setLoadingStep('Creating renderer & lighting...');
        const lvl = s.levelNum;
        const lvlTheme = LEVEL_THEMES[(lvl - 1) % LEVEL_THEMES.length];
        const floors = Math.min(26, 10 + Math.floor((lvl - 1) / 5));
        s.totalFloors = floors;
        setTotalFloors(floors);

        const width = gl.drawingBufferWidth || 360;
        const height = gl.drawingBufferHeight || 640;

        const renderer = new THREE.WebGLRenderer({
          canvas: {
            width,
            height,
            style: {},
            addEventListener: () => {},
            removeEventListener: () => {},
            clientHeight: height,
            clientWidth: width,
          } as unknown as HTMLCanvasElement,
          context: gl as unknown as WebGLRenderingContext,
          antialias: Platform.OS === 'web' && graphicsRef.current !== 'hd',
        });
        renderer.setSize(width, height);
        renderer.setPixelRatio(1);
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.15;

        const scene = new THREE.Scene();
        scene.background = new THREE.Color(lvlTheme.bg);
        scene.fog = new THREE.FogExp2(lvlTheme.fog, 0.032);

        const camera = new THREE.PerspectiveCamera(48, width / height, 0.2, 80);
        camera.position.set(0, 4.1, 8.8);
        camera.lookAt(0, -0.6, 0);

        // Studio three-point + hemisphere lighting
        scene.add(new THREE.HemisphereLight('#E0F2FE', '#1E293B', 1.0));
        const keyLight = new THREE.DirectionalLight('#FFFBEB', 1.45);
        keyLight.position.set(5, 12, 9);
        scene.add(keyLight);
        const rimLight = new THREE.DirectionalLight('#38BDF8', 0.85);
        rimLight.position.set(-6, 4, -5);
        scene.add(rimLight);

        setLoadingStep('Generating procedural textures...');
        const textures = createFastRealisticTextures();

        const towerGroup = new THREE.Group();
        scene.add(towerGroup);

        // Central carved ashlar stone masonry pillar (256x256 + deep bump relief)
        const pillarH = floors * RING_SPACING + 18;
        const pillarMat = new THREE.MeshStandardMaterial({
          map: textures.pillar,
          bumpMap: textures.pillarBump,
          bumpScale: 0.085,
          metalness: 0.04,
          roughness: 0.9,
        });
        const pillar = new THREE.Mesh(
          new THREE.CylinderGeometry(TOWER_RADIUS, TOWER_RADIUS, pillarH, 36),
          pillarMat
        );
        pillar.position.y = -pillarH / 2 + 4;
        towerGroup.add(pillar);

        // 8 Sculpted Vertical Stone Pilaster Ribs for crisp architectural silhouette
        const ribGeo = new THREE.BoxGeometry(0.14, pillarH, 0.14);
        const ribMat = new THREE.MeshStandardMaterial({
          map: textures.wedge,
          color: '#78716C',
          metalness: 0.04,
          roughness: 0.88,
        });
        for (let r = 0; r < 8; r++) {
          const ang = (r / 8) * Math.PI * 2;
          const rib = new THREE.Mesh(ribGeo, ribMat);
          rib.position.set(
            Math.sin(ang) * (TOWER_RADIUS - 0.01),
            -pillarH / 2 + 4,
            Math.cos(ang) * (TOWER_RADIUS - 0.01)
          );
          rib.rotation.y = ang;
          towerGroup.add(rib);
        }

        // Carved double-beveled stone collar cornice bands along the column
        const collarMat = new THREE.MeshStandardMaterial({
          map: textures.wedge,
          bumpMap: textures.wedgeBump,
          bumpScale: 0.04,
          color: '#A8A29E',
          metalness: 0.05,
          roughness: 0.86,
        });
        const collarGeo = new THREE.TorusGeometry(TOWER_RADIUS + 0.075, 0.1, 10, 36);
        const aoBandGeo = new THREE.CylinderGeometry(TOWER_RADIUS + 0.16, TOWER_RADIUS + 0.04, 0.22, 28, 1, true);
        const aoBandMat = new THREE.MeshBasicMaterial({
          color: '#05070B',
          transparent: true,
          opacity: 0.42,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const topCap = new THREE.Mesh(collarGeo, collarMat);
        topCap.rotation.x = Math.PI / 2;
        topCap.position.y = 2.6;
        towerGroup.add(topCap);
        for (let cy = 0; cy <= floors; cy += 3) {
          const band = new THREE.Mesh(collarGeo, collarMat);
          band.rotation.x = Math.PI / 2;
          band.position.y = -cy * RING_SPACING - RING_SPACING * 0.5;
          towerGroup.add(band);
        }
        // Subtle ambient occlusion shadow collar right beneath every platform floor
        for (let fy = 0; fy <= floors; fy++) {
          const aoCollar = new THREE.Mesh(aoBandGeo, aoBandMat);
          aoCollar.position.y = -fy * RING_SPACING - RING_THICKNESS / 2 - 0.09;
          towerGroup.add(aoCollar);
        }

        setLoadingStep(`Assembling ${floors} tower floors...`);
        // Fast native CylinderGeometry pie-slice wedges (theta = 0 faces +Z directly at the ball!)
        const wedgeGeo = new THREE.CylinderGeometry(
          RING_OUTER_R,
          RING_OUTER_R,
          RING_THICKNESS,
          6,
          1,
          false,
          0.025,
          SLICE_ARC - 0.05
        );
        const safeMat = new THREE.MeshStandardMaterial({
          color: lvlTheme.safe,
          map: textures.wedge,
          bumpMap: textures.wedgeBump,
          bumpScale: 0.045,
          metalness: 0.08,
          roughness: 0.72,
        });
        const hazardMat = new THREE.MeshStandardMaterial({
          map: textures.hazard,
          emissive: new THREE.Color('#DC2626'),
          emissiveIntensity: 0.38,
          metalness: 0.25,
          roughness: 0.32,
        });
        const finishMat = new THREE.MeshStandardMaterial({
          color: lvlTheme.finish,
          map: textures.wedge,
          emissive: new THREE.Color('#F59E0B'),
          emissiveIntensity: 0.42,
          metalness: 0.65,
          roughness: 0.22,
        });

        const rand = mulberry32(lvl * 9973 + 313);
        const rings: RingData[] = [];

        for (let f = 0; f <= floors; f++) {
          const y = -f * RING_SPACING;
          const rGroup = new THREE.Group();
          rGroup.position.y = y;
          const isFinish = f === floors;
          const slices: SliceKind[] = Array(SLICES).fill('safe');

          if (!isFinish) {
            // Guaranteed clear gap on EVERY single floor (starts with slice 0 safe so ball lands cleanly!)
            const gapSize = f === 0 ? 3 : lvl <= 15 ? 2 + (rand() < 0.4 ? 1 : 0) : 2;
            const gapStart = f === 0 ? 3 : Math.floor(rand() * SLICES);
            for (let g = 0; g < gapSize; g++) {
              slices[(gapStart + g) % SLICES] = 'gap';
            }
            if (f > 0) {
              const hazardCount = Math.min(4, 1 + Math.floor((lvl + f * 0.4) / 14));
              for (let h = 0; h < hazardCount * 4; h++) {
                const idx = Math.floor(rand() * SLICES);
                if (slices[idx] === 'safe') {
                  slices[idx] = 'hazard';
                  if (slices.filter((k) => k === 'hazard').length >= hazardCount) break;
                }
              }
            }
          }

          for (let i = 0; i < SLICES; i++) {
            const kind = slices[i];
            if (kind === 'gap') continue;
            const mesh = new THREE.Mesh(
              wedgeGeo,
              isFinish ? finishMat : kind === 'hazard' ? hazardMat : safeMat
            );
            mesh.rotation.y = i * SLICE_ARC;
            rGroup.add(mesh);
          }

          towerGroup.add(rGroup);
          rings.push({ y, slices, cleared: false, group: rGroup });
        }
        s.rings = rings;

        // Realistic raw granite/basalt boulder ball with bump relief + fireball smash shell
        const ballMesh = new THREE.Mesh(
          new THREE.SphereGeometry(BALL_R, 28, 28),
          new THREE.MeshStandardMaterial({
            map: textures.ball,
            bumpMap: textures.ballBump,
            bumpScale: 0.045,
            metalness: 0.06,
            roughness: 0.82,
          })
        );
        ballMesh.position.set(0, s.ballY, BALL_Z);
        scene.add(ballMesh);

        const fireHalo = new THREE.Mesh(
          new THREE.SphereGeometry(BALL_R * 1.48, 16, 16),
          new THREE.MeshBasicMaterial({
            color: '#F97316',
            transparent: true,
            opacity: 0,
          })
        );
        ballMesh.add(fireHalo);

        // Dynamic soft contact shadow disc grounded beneath the bouncing granite boulder
        const ballShadowGeo = new THREE.PlaneGeometry(BALL_R * 2.5, BALL_R * 2.5);
        ballShadowGeo.rotateX(-Math.PI / 2);
        const ballShadowMat = new THREE.MeshBasicMaterial({
          map: textures.shadowDisc,
          transparent: true,
          opacity: 0.65,
          depthWrite: false,
        });
        const ballShadow = new THREE.Mesh(ballShadowGeo, ballShadowMat);
        ballShadow.position.set(0, -100, BALL_Z);
        scene.add(ballShadow);

        // Shared geometries for fast zero-allocation particles & bounce rings
        const shardGeo = new THREE.BoxGeometry(0.42, 0.14, 0.42);
        const safeShardMat = new THREE.MeshStandardMaterial({ color: lvlTheme.safe, roughness: 0.45 });
        const fireShardMat = new THREE.MeshStandardMaterial({
          color: '#F97316',
          emissive: new THREE.Color('#EA580C'),
          emissiveIntensity: 0.5,
          roughness: 0.4,
        });
        const splashGeo = new THREE.RingGeometry(BALL_R * 0.55, BALL_R * 1.12, 22);
        splashGeo.rotateX(-Math.PI / 2);
        const scuffGeo = new THREE.PlaneGeometry(BALL_R * 2.1, BALL_R * 2.1);
        scuffGeo.rotateX(-Math.PI / 2);
        const scuffMat = new THREE.MeshBasicMaterial({
          map: textures.impactDecal,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        });
        const pebbleGeo = new THREE.BoxGeometry(0.11, 0.09, 0.11);
        const pebbleMat = new THREE.MeshStandardMaterial({ color: '#A8A29E', roughness: 0.9 });

        const spawnShatter = (ringY: number, isSmash: boolean) => {
          const mat = isSmash ? fireShardMat : safeShardMat;
          for (let i = 0; i < 8; i++) {
            const ang = (i / 8) * Math.PI * 2;
            const m = new THREE.Mesh(shardGeo, mat);
            m.position.set(Math.cos(ang) * 1.85, ringY, Math.sin(ang) * 1.85);
            scene.add(m);
            s.shards.push({
              mesh: m,
              vx: Math.cos(ang) * (2.4 + Math.random() * 2.0),
              vy: 1.6 + Math.random() * 2.6,
              vz: Math.sin(ang) * (2.4 + Math.random() * 2.0),
              rx: (Math.random() - 0.5) * 9,
              ry: (Math.random() - 0.5) * 9,
              life: 1,
            });
          }
        };

        const spawnSplash = (rg: RingData) => {
          // 1. Expanding dust shockwave ring
          const mat = new THREE.MeshBasicMaterial({
            color: '#E7E5E4',
            transparent: true,
            opacity: 0.72,
          });
          const m = new THREE.Mesh(splashGeo, mat);
          m.position.set(0, rg.y + RING_THICKNESS / 2 + 0.02, BALL_Z);
          scene.add(m);
          s.splashes.push({ mesh: m, life: 1 });

          // 2. Persistent cracked-stone scuff decal stamped directly on the rotating wedge!
          const localAngle = -s.towerRot;
          const scuff = new THREE.Mesh(scuffGeo, scuffMat);
          scuff.position.set(
            Math.sin(localAngle) * BALL_Z,
            RING_THICKNESS / 2 + 0.014,
            Math.cos(localAngle) * BALL_Z
          );
          scuff.rotation.y = Math.random() * Math.PI * 2;
          rg.group.add(scuff);

          // 3. Tiny 5-pebble stone chip spray bursting from the impact site
          for (let i = 0; i < 5; i++) {
            const ang = Math.random() * Math.PI * 2;
            const pm = new THREE.Mesh(pebbleGeo, pebbleMat);
            pm.position.set(
              Math.cos(ang) * 0.22,
              rg.y + RING_THICKNESS / 2 + 0.08,
              BALL_Z + Math.sin(ang) * 0.22
            );
            scene.add(pm);
            s.shards.push({
              mesh: pm,
              vx: Math.cos(ang) * (1.2 + Math.random() * 1.4),
              vy: 2.2 + Math.random() * 2.0,
              vz: Math.sin(ang) * (1.2 + Math.random() * 1.4),
              rx: (Math.random() - 0.5) * 14,
              ry: (Math.random() - 0.5) * 14,
              life: 0.55,
            });
          }
        };

        // Render first frame immediately & verify loading completed!
        let contextAlive = true;
        cleanupGlRef.current = () => {
          contextAlive = false;
          disposeThreeResources(scene, renderer, gl as unknown as WebGLRenderingContext);
        };

        renderer.render(scene, camera);
        safeEndFrame(gl);
        if (s.mounted) {
          setLoadingStep('Ready!');
          setIsSceneReady(true);
        }

        const renderLoop = (now: number) => {
          if (!s.mounted || !contextAlive) return;
          const dt =
            s.lastFrame === 0 ? 0.016 : Math.min(0.038, Math.max(0.004, (now - s.lastFrame) / 1000));
          s.lastFrame = now;

          // Smooth idle rotation during intro screen so the 3D tower feels alive immediately
          if (!s.playing) {
            if (!s.dragging) s.towerRot += dt * 0.45;
            towerGroup.rotation.y = s.towerRot;
          } else {
            if (!s.dragging) {
              s.towerRot += s.rotVel;
              s.rotVel *= Math.pow(0.06, dt);
            }
            towerGroup.rotation.y = s.towerRot;

            // Realistic ball gravity & collision physics
            const prevY = s.ballY;
            s.ballVy -= 27 * dt;
            s.ballY += s.ballVy * dt;
            s.squash += (1 - s.squash) * Math.min(1, dt * 14);

            if (s.ballVy < 0) {
              const sliceIdx = getSliceIndexAtBall(s.towerRot);

              for (let f = 0; f < s.rings.length; f++) {
                const rg = s.rings[f];
                if (rg.cleared) continue;
                // Exact top surface of CylinderGeometry ring slab + ball radius
                const surfaceY = rg.y + RING_THICKNESS / 2 + BALL_R;

                if (prevY >= surfaceY - 0.28 && s.ballY <= surfaceY) {
                  const isFinish = f === s.totalFloors;
                  const kind = rg.slices[sliceIdx];

                  if (kind === 'gap' && !isFinish) {
                    rg.cleared = true;
                    rg.group.visible = false;
                    s.floor = f + 1;
                    s.combo += 1;
                    s.score += 25 * s.combo;
                    setFloor(s.floor);
                    setCombo(s.combo);
                    setScore(s.score);
                    spawnShatter(rg.y, s.combo >= 3);
                    playHelixSound('break', s.combo);
                    continue;
                  }

                  if (isFinish) {
                    s.playing = false;
                    s.ballY = surfaceY;
                    s.ballVy = 0;
                    s.score += 150 + s.levelNum * 25;
                    setScore(s.score);
                    setShowConfetti(true);
                    AudioService.playEffect('victory');
                    const coinsEarned = 18 + Math.floor(s.levelNum / 4) * 4;
                    void recordGameResult({
                      gameId: 'helixDrop',
                      score: s.score,
                      coinsEarned,
                      levelCompleted: s.levelNum,
                      won: true,
                    });
                    setOverlay({
                      visible: true,
                      mode: 'victory',
                      title: s.levelNum >= TOTAL_LEVELS ? 'Tower Master!' : `Level ${s.levelNum} Complete!`,
                      subtitle: `Smashed all ${s.totalFloors} floors! Score: ${s.score}`,
                      coinsEarned,
                    });
                    break;
                  }

                  if (s.combo >= 3) {
                    rg.cleared = true;
                    rg.group.visible = false;
                    s.floor = f + 1;
                    s.combo = 0;
                    s.score += 75;
                    setFloor(s.floor);
                    setCombo(0);
                    setScore(s.score);
                    s.ballY = surfaceY;
                    s.ballVy = 9.8;
                    s.squash = 1.32;
                    spawnShatter(rg.y, true);
                    playHelixSound('smash');
                    break;
                  }

                  if (kind === 'hazard') {
                    s.playing = false;
                    playHelixSound('gameover');
                    const coinsEarned = Math.max(5, Math.floor(s.score / 50));
                    void recordGameResult({
                      gameId: 'helixDrop',
                      score: s.score,
                      coinsEarned,
                      won: false,
                    });
                    setOverlay({
                      visible: true,
                      mode: 'gameover',
                      title: 'Hit Hazard Zone!',
                      subtitle: `Reached Floor ${s.floor} / ${s.totalFloors} • Score ${s.score}`,
                      coinsEarned,
                    });
                    break;
                  }

                  // Exact safe surface bounce + animated impact splash ring
                  s.ballY = surfaceY;
                  s.ballVy = 9.8;
                  s.squash = 0.72;
                  s.combo = 0;
                  setCombo(0);
                  spawnSplash(rg);
                  playHelixSound('bounce');
                  break;
                }
              }
            }

            // Smooth downward follow camera
            const desiredCamY = s.ballY + 2.6;
            if (desiredCamY < s.cameraY) {
              s.cameraY += (desiredCamY - s.cameraY) * Math.min(1, dt * 6.5);
            }
            camera.position.set(0, s.cameraY + 1.2, 8.8);
            camera.lookAt(0, s.cameraY - 2.4, 0);
          }

          // Squash & stretch marble physics
          ballMesh.position.y = s.ballY;
          const stretchY = s.squash;
          const stretchXZ = 1 / Math.sqrt(Math.max(0.4, s.squash));
          ballMesh.scale.set(stretchXZ, stretchY, stretchXZ);
          ballMesh.rotation.x += dt * 3.8;

          (fireHalo.material as THREE.MeshBasicMaterial).opacity = s.combo >= 3 ? 0.42 : 0;

          // Update dynamic soft contact shadow directly beneath the boulder on the next solid ring
          const activeSlice = getSliceIndexAtBall(s.towerRot);
          let shadowPlaced = false;
          for (let f = 0; f < s.rings.length; f++) {
            const rg = s.rings[f];
            if (rg.cleared) continue;
            const topY = rg.y + RING_THICKNESS / 2;
            if (topY <= s.ballY - BALL_R + 0.15) {
              const isFinish = f === s.totalFloors;
              if (isFinish || rg.slices[activeSlice] !== 'gap') {
                const distAbove = Math.max(0, s.ballY - BALL_R - topY);
                const shScale = Math.max(0.42, 1.08 - distAbove * 0.14);
                ballShadow.position.set(0, topY + 0.025, BALL_Z);
                ballShadow.scale.set(shScale, 1, shScale);
                ballShadowMat.opacity = Math.max(0.14, 0.72 - distAbove * 0.16);
                ballShadow.visible = true;
                shadowPlaced = true;
              }
              break;
            }
          }
          if (!shadowPlaced) ballShadow.visible = false;

          // Update shattered floor chunks
          for (let i = s.shards.length - 1; i >= 0; i--) {
            const sh = s.shards[i];
            sh.vy -= 18 * dt;
            sh.mesh.position.x += sh.vx * dt;
            sh.mesh.position.y += sh.vy * dt;
            sh.mesh.position.z += sh.vz * dt;
            sh.mesh.rotation.x += sh.rx * dt;
            sh.mesh.rotation.y += sh.ry * dt;
            sh.life -= dt * 1.5;
            sh.mesh.scale.setScalar(Math.max(0.01, sh.life));
            if (sh.life <= 0) {
              scene.remove(sh.mesh);
              s.shards.splice(i, 1);
            }
          }

          // Update expanding bounce ripple decals
          for (let i = s.splashes.length - 1; i >= 0; i--) {
            const sp = s.splashes[i];
            sp.life -= dt * 2.6;
            const sc = 1 + (1 - sp.life) * 2.1;
            sp.mesh.scale.set(sc, 1, sc);
            (sp.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, sp.life * 0.78);
            if (sp.life <= 0) {
              scene.remove(sp.mesh);
              (sp.mesh.material as THREE.Material).dispose();
              s.splashes.splice(i, 1);
            }
          }

          renderer.render(scene, camera);
          if (!safeEndFrame(gl)) return;
          rafRef.current = requestAnimationFrame(renderLoop);
        };

        rafRef.current = requestAnimationFrame(renderLoop);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to initialize 3D WebGL scene.';
        setLoadError(msg);
      }
    },
    [recordGameResult, stopLoop]
  );

  const progressPct = Math.min(100, Math.round((floor / Math.max(1, totalFloors)) * 100));

  return (
    <LinearGradient colors={[theme.bg, theme.fog, '#050811']} style={styles.root}>
      {/* Full-Screen 3D WebGL Canvas */}
      <View
        style={StyleSheet.absoluteFill}
        collapsable={false}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={handleTouchStart}
        onResponderMove={handleTouchMove}
        onResponderRelease={handleTouchEnd}
        onResponderTerminate={handleTouchEnd}
      >
        <GLView key={glKey} style={StyleSheet.absoluteFill} onContextCreate={onContextCreate} />
      </View>

      {/* Step-by-Step Loading Activity Overlay */}
      {!isSceneReady ? (
        <View style={styles.loadingOverlay}>
          {loadError ? (
            <View style={styles.loadingCard}>
              <Ionicons name="alert-circle" size={32} color="#EF4444" />
              <Text style={styles.loadingTitle}>3D Load Error</Text>
              <Text style={styles.loadingStep}>{loadError}</Text>
              <Pressable onPress={() => startLevel(levelNum, false)} style={styles.retryBtn}>
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.loadingCard}>
              <ActivityIndicator size="large" color="#38BDF8" />
              <Text style={styles.loadingTitle}>Loading Helix Drop 3D</Text>
              <Text style={styles.loadingStep}>{loadingStep}</Text>
            </View>
          )}
        </View>
      ) : null}

      <ConfettiBurst active={showConfetti} />

      <SafeAreaView pointerEvents="box-none" style={styles.hudOverlay}>
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} hitSlop={8} style={styles.iconBtn}>
            <Ionicons name="chevron-back" size={24} color="#F8FAFC" />
          </Pressable>

          <View style={styles.hudCenter}>
            <View style={styles.levelBadge}>
              <Text style={styles.levelBadgeText}>LVL {levelNum}</Text>
            </View>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  { width: `${progressPct}%`, backgroundColor: theme.safe },
                ]}
              />
            </View>
            <View style={styles.levelBadge}>
              <Text style={[styles.levelBadgeText, { color: '#FACC15' }]}>{score}</Text>
            </View>
          </View>

          <Pressable
            onPress={() => startLevel(levelNum, false)}
            hitSlop={8}
            style={styles.iconBtn}
          >
            <Ionicons name="refresh" size={20} color="#F8FAFC" />
          </Pressable>
        </View>

        {combo >= 2 ? (
          <View style={[styles.comboBadge, combo >= 3 && styles.fireBadge]}>
            <Ionicons name="flame" size={14} color={combo >= 3 ? '#FFFFFF' : '#FACC15'} />
            <Text style={styles.comboText}>
              {combo >= 3 ? `SMASH x${combo}!` : `COMBO x${combo}`}
            </Text>
          </View>
        ) : null}

        <View pointerEvents="none" style={styles.bottomTip}>
          <Text style={styles.bottomTipText}>
            Swipe left / right to spin the tower • Best {Math.max(bestScore, score)}
          </Text>
        </View>
      </SafeAreaView>

      <GameOverlayModal
        visible={isSceneReady && overlay.visible}
        mode={overlay.mode}
        title={
          overlay.title ??
          (overlay.mode === 'intro' ? 'Helix Drop 3D' : 'Game Paused')
        }
        subtitle={
          overlay.subtitle ??
          (overlay.mode === 'intro'
            ? 'Swipe to rotate the 3D pillar and drop your stone marble through the gaps. Smash 3+ floors in a row for Fireball Smash!'
            : `Level ${levelNum} • Floor ${floor} / ${totalFloors}`)
        }
        score={overlay.mode === 'victory' || overlay.mode === 'gameover' ? score : undefined}
        coinsEarned={overlay.coinsEarned}
        stars={overlay.mode === 'victory' ? 3 : undefined}
        primaryLabel={
          overlay.mode === 'intro'
            ? 'Start Dropping'
            : overlay.mode === 'paused'
              ? 'Resume'
              : overlay.mode === 'victory' && levelNum < TOTAL_LEVELS
                ? 'Next Level'
                : 'Play Again'
        }
        onPrimary={() => {
          if (overlay.mode === 'intro' || overlay.mode === 'paused') {
            setOverlay((o) => ({ ...o, visible: false }));
            simRef.current.playing = true;
          } else if (overlay.mode === 'victory' && levelNum < TOTAL_LEVELS) {
            startLevel(levelNum + 1, false);
          } else {
            startLevel(levelNum, false);
          }
        }}
        secondaryLabel={overlay.mode === 'paused' ? 'Restart' : undefined}
        onSecondary={overlay.mode === 'paused' ? () => startLevel(levelNum, false) : undefined}
        tertiaryLabel={overlay.mode !== 'intro' ? 'Back to Hub' : undefined}
        onTertiary={overlay.mode !== 'intro' ? () => router.back() : undefined}
      />
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(11, 18, 32, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 50,
    padding: Spacing.xl,
  },
  loadingCard: {
    backgroundColor: '#1E293B',
    borderWidth: 1.5,
    borderColor: '#334155',
    borderRadius: Radii.xl,
    paddingVertical: Spacing.xl,
    paddingHorizontal: Spacing.xl,
    alignItems: 'center',
    gap: 10,
    minWidth: 240,
  },
  loadingTitle: {
    ...Typography.cardTitle,
    color: '#F8FAFC',
    fontSize: 17,
  },
  loadingStep: {
    ...Typography.caption,
    color: '#94A3B8',
    textAlign: 'center',
    fontSize: 12,
  },
  retryBtn: {
    marginTop: 6,
    backgroundColor: '#0EA5E9',
    paddingHorizontal: 22,
    paddingVertical: 8,
    borderRadius: Radii.pill,
  },
  retryText: {
    ...Typography.badge,
    color: '#FFFFFF',
    fontSize: 13,
  },
  hudOverlay: {
    flex: 1,
    justifyContent: 'space-between',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.xs,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(15,23,42,0.58)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hudCenter: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 10,
  },
  levelBadge: {
    backgroundColor: 'rgba(15,23,42,0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    minWidth: 52,
    alignItems: 'center',
  },
  levelBadgeText: {
    ...Typography.badge,
    color: '#F8FAFC',
    fontSize: 12,
  },
  progressTrack: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.16)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  comboBadge: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(15,23,42,0.78)',
    borderWidth: 1.5,
    borderColor: '#FACC15',
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    marginTop: 10,
  },
  fireBadge: {
    backgroundColor: '#EA580C',
    borderColor: '#FEF08A',
  },
  comboText: {
    ...Typography.badge,
    color: '#FFFFFF',
    fontSize: 12,
  },
  bottomTip: {
    alignItems: 'center',
    paddingBottom: Spacing.md,
  },
  bottomTipText: {
    ...Typography.caption,
    color: 'rgba(248,250,252,0.72)',
    fontSize: 11.5,
    backgroundColor: 'rgba(15,23,42,0.45)',
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    overflow: 'hidden',
  },
});
