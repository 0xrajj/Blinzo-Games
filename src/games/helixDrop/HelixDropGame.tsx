import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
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
import { Radii, Shadows, Spacing, Typography } from '@/theme';

const TOTAL_LEVELS = 100;
const TOWER_RADIUS = 1.05;
const RING_OUTER_R = 2.65;
const RING_INNER_R = 1.02;
const RING_THICKNESS = 0.24;
const RING_SPACING = 2.55;
const BALL_R = 0.34;
const BALL_Z = 1.88; // radial orbit position of the ball in front of the pillar
const SLICES = 12; // 12 wedges per helix floor (30° each)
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

/** Synthesizes realistic heavy stone bounce or ring shatter audio on Web + native fallback. */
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
          osc.frequency.setValueAtTime(165, now);
          osc.frequency.exponentialRampToValueAtTime(62, now + 0.11);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.24, now + 0.008);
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

/** Builds ultra-realistic tileable PBR DataTextures (no external images required). */
function createHelixPBRTextures() {
  // 1. Brushed Architectural Concrete & Steel Central Pillar (Albedo + Normal + Roughness)
  const pSize = 64;
  const pAlbedo = new Uint8Array(pSize * pSize * 4);
  const pRough = new Uint8Array(pSize * pSize * 4);
  const pNorm = new Uint8Array(pSize * pSize * 4);
  const pHeight = new Float32Array(pSize * pSize);

  for (let y = 0; y < pSize; y++) {
    for (let x = 0; x < pSize; x++) {
      const grain = smoothNoise(x * 0.25, y * 0.12, pSize) * 0.45;
      const micro = hash2D(x * 1.3, y * 1.7) * 0.16;
      const band = Math.abs((y % 16) - 0) <= 0.6 ? -0.25 : 0; // machined seam
      const h = Math.max(0, Math.min(1, 0.55 + grain * 0.35 + micro * 0.25 + band));
      pHeight[y * pSize + x] = h;

      const idx = (y * pSize + x) * 4;
      const base = Math.round(168 + grain * 48 + micro * 18 + band * 90);
      pAlbedo[idx] = Math.max(40, Math.min(240, base));
      pAlbedo[idx + 1] = Math.max(44, Math.min(245, base + 6));
      pAlbedo[idx + 2] = Math.max(54, Math.min(255, base + 14));
      pAlbedo[idx + 3] = 255;

      const rv = Math.round(125 + (1 - h) * 85);
      pRough[idx] = rv;
      pRough[idx + 1] = rv;
      pRough[idx + 2] = rv;
      pRough[idx + 3] = 255;
    }
  }
  for (let y = 0; y < pSize; y++) {
    for (let x = 0; x < pSize; x++) {
      const l = pHeight[y * pSize + ((x - 1 + pSize) % pSize)];
      const r = pHeight[y * pSize + ((x + 1) % pSize)];
      const d = pHeight[((y - 1 + pSize) % pSize) * pSize + x];
      const u = pHeight[((y + 1) % pSize) * pSize + x];
      const nx = (l - r) * 2.2;
      const ny = (d - u) * 2.2;
      const nz = 1;
      const len = Math.hypot(nx, ny, nz);
      const idx = (y * pSize + x) * 4;
      pNorm[idx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      pNorm[idx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      pNorm[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      pNorm[idx + 3] = 255;
    }
  }

  const mkTex = (data: Uint8Array, size: number, repX: number, repY: number, isColor = true) => {
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repX, repY);
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };

  // 2. Granite / Ceramic Platform Wedge Surface Texture (Albedo + Normal)
  const wSize = 64;
  const wAlbedo = new Uint8Array(wSize * wSize * 4);
  const wNorm = new Uint8Array(wSize * wSize * 4);
  const wH = new Float32Array(wSize * wSize);
  for (let y = 0; y < wSize; y++) {
    for (let x = 0; x < wSize; x++) {
      const fbm =
        smoothNoise(x * 0.14, y * 0.14, wSize) * 0.6 +
        smoothNoise(x * 0.4, y * 0.4, wSize) * 0.28 +
        hash2D(x * 2.1, y * 2.3) * 0.12;
      wH[y * wSize + x] = fbm;
      const v = Math.round(188 + (fbm - 0.5) * 68);
      const idx = (y * wSize + x) * 4;
      wAlbedo[idx] = Math.min(255, Math.max(120, v));
      wAlbedo[idx + 1] = Math.min(255, Math.max(120, v));
      wAlbedo[idx + 2] = Math.min(255, Math.max(125, v + 5));
      wAlbedo[idx + 3] = 255;
    }
  }
  for (let y = 0; y < wSize; y++) {
    for (let x = 0; x < wSize; x++) {
      const l = wH[y * wSize + ((x - 1 + wSize) % wSize)];
      const r = wH[y * wSize + ((x + 1) % wSize)];
      const d = wH[((y - 1 + wSize) % wSize) * wSize + x];
      const u = wH[((y + 1) % wSize) * wSize + x];
      const nx = (l - r) * 1.9;
      const ny = (d - u) * 1.9;
      const len = Math.hypot(nx, ny, 1);
      const idx = (y * wSize + x) * 4;
      wNorm[idx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      wNorm[idx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      wNorm[idx + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
      wNorm[idx + 3] = 255;
    }
  }

  // 3. Industrial Hazard Warning Stripe Texture (Magma Crimson / Dark Obsidian)
  const hSize = 64;
  const hData = new Uint8Array(hSize * hSize * 4);
  for (let y = 0; y < hSize; y++) {
    for (let x = 0; x < hSize; x++) {
      const stripe = ((x + y) >> 3) & 1;
      const noise = hash2D(x * 1.5, y * 1.5) * 18;
      const idx = (y * hSize + x) * 4;
      if (stripe === 0) {
        hData[idx] = Math.min(255, Math.round(238 + noise));
        hData[idx + 1] = Math.round(48 + noise * 0.5);
        hData[idx + 2] = Math.round(52 + noise * 0.3);
      } else {
        hData[idx] = Math.round(36 + noise * 0.4);
        hData[idx + 1] = Math.round(14 + noise * 0.3);
        hData[idx + 2] = Math.round(18 + noise * 0.3);
      }
      hData[idx + 3] = 255;
    }
  }

  // 4. Realistic 128x128 Granite / Marble Hero Stone Ball Texture
  const bSize = 128;
  const bData = new Uint8Array(bSize * bSize * 4);
  const bNorm = new Uint8Array(bSize * bSize * 4);
  const bH = new Float32Array(bSize * bSize);
  for (let y = 0; y < bSize; y++) {
    for (let x = 0; x < bSize; x++) {
      const f1 = smoothNoise(x * 0.08, y * 0.08, bSize);
      const f2 = smoothNoise(x * 0.22, y * 0.22, bSize);
      const f3 = hash2D(x * 1.9, y * 2.3);
      const vein = Math.sin((x + f1 * 28) * 0.14 + y * 0.09) * 0.5 + 0.5;
      const speck = f3 > 0.9 ? -0.35 : 0;
      const h = Math.max(0, Math.min(1, f1 * 0.45 + f2 * 0.3 + vein * 0.25 + speck));
      bH[y * bSize + x] = h;
      const idx = (y * bSize + x) * 4;
      // Rich volcanic obsidian/cyan-veined marble stone ball
      bData[idx] = Math.round(38 + h * 75 + (vein > 0.88 ? 45 : 0));
      bData[idx + 1] = Math.round(115 + h * 115 + (vein > 0.88 ? 50 : 0));
      bData[idx + 2] = Math.round(185 + h * 70);
      bData[idx + 3] = 255;
    }
  }
  for (let y = 0; y < bSize; y++) {
    for (let x = 0; x < bSize; x++) {
      const l = bH[y * bSize + ((x - 1 + bSize) % bSize)];
      const r = bH[y * bSize + ((x + 1) % bSize)];
      const d = bH[((y - 1 + bSize) % bSize) * bSize + x];
      const u = bH[((y + 1) % bSize) * bSize + x];
      const nx = (l - r) * 2.4;
      const ny = (d - u) * 2.4;
      const len = Math.hypot(nx, ny, 1);
      const idx = (y * bSize + x) * 4;
      bNorm[idx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      bNorm[idx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      bNorm[idx + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
      bNorm[idx + 3] = 255;
    }
  }

  return {
    pillarAlbedo: mkTex(pAlbedo, pSize, 2, 10, true),
    pillarNormal: mkTex(pNorm, pSize, 2, 10, false),
    pillarRough: mkTex(pRough, pSize, 2, 10, false),
    wedgeAlbedo: mkTex(wAlbedo, wSize, 2, 2, true),
    wedgeNormal: mkTex(wNorm, wSize, 2, 2, false),
    hazardAlbedo: mkTex(hData, hSize, 2, 2, true),
    ballAlbedo: mkTex(bData, bSize, 1, 1, true),
    ballNormal: mkTex(bNorm, bSize, 1, 1, false),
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

const LEVEL_THEMES = [
  { bg: '#0B1220', fog: '#0E172A', safe: '#2DD4BF', accent: '#38BDF8', finish: '#FACC15' },
  { bg: '#130F1F', fog: '#1E1633', safe: '#A78BFA', accent: '#E879F9', finish: '#FDE047' },
  { bg: '#0C1712', fog: '#12261E', safe: '#34D399', accent: '#A3E635', finish: '#FBBF24' },
  { bg: '#1A110E', fog: '#2B1B15', safe: '#FB923C', accent: '#FACC15', finish: '#38BDF8' },
];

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
    ballY: 1.5,
    ballVy: 0,
    squash: 1,
    combo: 0,
    score: 0,
    floor: 0,
    totalFloors: 12,
    cameraY: 3.4,
    dragging: false,
    lastTouchX: 0,
    rings: [] as RingData[],
    shards: [] as ShardParticle[],
    towerGroup: null as THREE.Group | null,
    ballMesh: null as THREE.Mesh | null,
    fireHalo: null as THREE.Mesh | null,
    lastFrame: 0,
  });
  const rafRef = useRef<number | null>(null);
  const graphicsRef = useRef(settings.graphicsQuality);
  graphicsRef.current = settings.graphicsQuality;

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
      setOverlay({ visible: true, mode: 'paused' });
    }
  }, []);
  useAppStatePause(handleBackgroundPause, !overlay.visible);

  const startLevel = useCallback(
    (nextLevel: number, showIntro = false) => {
      stopLoop();
      const clamped = Math.max(1, Math.min(TOTAL_LEVELS, nextLevel));
      const floors = Math.min(28, 12 + Math.floor((clamped - 1) / 4));
      simRef.current = {
        ...simRef.current,
        playing: !showIntro,
        levelNum: clamped,
        towerRot: 0,
        rotVel: 0,
        ballY: 1.5,
        ballVy: 0,
        squash: 1,
        combo: 0,
        score: clamped === levelNum ? 0 : simRef.current.score,
        floor: 0,
        totalFloors: floors,
        cameraY: 3.4,
        dragging: false,
        rings: [],
        shards: [],
        lastFrame: 0,
      };
      setLevelNum(clamped);
      setFloor(0);
      setTotalFloors(floors);
      setCombo(0);
      if (showIntro) setScore(0);
      setShowConfetti(false);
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
    const deltaRot = dx * 0.011;
    s.towerRot += deltaRot;
    s.rotVel = deltaRot * 0.65;
  };

  const handleTouchEnd = () => {
    simRef.current.dragging = false;
  };

  const onContextCreate = useCallback(
    async (gl: ExpoWebGLRenderingContext) => {
      stopLoop();
      const s = simRef.current;
      const lvl = s.levelNum;
      const lvlTheme = LEVEL_THEMES[(lvl - 1) % LEVEL_THEMES.length];
      const floors = Math.min(28, 12 + Math.floor((lvl - 1) / 4));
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
        antialias: graphicsRef.current !== 'hd',
      });
      renderer.setSize(width, height);
      renderer.setPixelRatio(1);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(lvlTheme.bg);
      scene.fog = new THREE.FogExp2(lvlTheme.fog, 0.036);

      const camera = new THREE.PerspectiveCamera(48, width / height, 0.2, 80);
      camera.position.set(0, 3.8, 8.6);
      camera.lookAt(0, -0.8, 0);

      // Realistic Three-Point + Hemisphere Studio Lighting
      const hemi = new THREE.HemisphereLight('#E0F2FE', '#1E293B', 0.95);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight('#FFFBEB', 1.45);
      keyLight.position.set(6, 12, 9);
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight('#38BDF8', 0.85);
      rimLight.position.set(-7, 4, -5);
      scene.add(rimLight);

      const textures = createHelixPBRTextures();

      // Tower Root Group (rotates with player swipe!)
      const towerGroup = new THREE.Group();
      scene.add(towerGroup);
      s.towerGroup = towerGroup;

      // Central Brushed Concrete / Steel Pillar
      const pillarH = floors * RING_SPACING + 16;
      const pillarGeo = new THREE.CylinderGeometry(TOWER_RADIUS, TOWER_RADIUS, pillarH, 32);
      const pillarMat = new THREE.MeshStandardMaterial({
        map: textures.pillarAlbedo,
        normalMap: textures.pillarNormal,
        roughnessMap: textures.pillarRough,
        metalness: 0.35,
        roughness: 0.52,
      });
      const pillar = new THREE.Mesh(pillarGeo, pillarMat);
      pillar.position.y = -pillarH / 2 + 4;
      towerGroup.add(pillar);

      // Subtle architectural metallic collar rings around the top/bottom
      const capGeo = new THREE.TorusGeometry(TOWER_RADIUS + 0.06, 0.09, 10, 32);
      const capMat = new THREE.MeshStandardMaterial({
        color: '#94A3B8',
        metalness: 0.8,
        roughness: 0.25,
      });
      const topCap = new THREE.Mesh(capGeo, capMat);
      topCap.rotation.x = Math.PI / 2;
      topCap.position.y = 2.6;
      towerGroup.add(topCap);

      // Pre-built shared Wedge Extrude Geometry for realistic 3D beveled slabs
      const makeWedgeGeo = (arcAngle: number) => {
        const shape = new THREE.Shape();
        shape.absarc(0, 0, RING_OUTER_R, 0, arcAngle, false);
        shape.absarc(0, 0, RING_INNER_R, arcAngle, 0, true);
        const geo = new THREE.ExtrudeGeometry(shape, {
          depth: RING_THICKNESS,
          bevelEnabled: true,
          bevelThickness: 0.04,
          bevelSize: 0.035,
          bevelSegments: 2,
          curveSegments: 8,
        });
        geo.rotateX(Math.PI / 2);
        return geo;
      };
      const wedgeGeo = makeWedgeGeo(SLICE_ARC - 0.04);

      const safeMat = new THREE.MeshStandardMaterial({
        color: lvlTheme.safe,
        map: textures.wedgeAlbedo,
        normalMap: textures.wedgeNormal,
        metalness: 0.18,
        roughness: 0.42,
      });
      const hazardMat = new THREE.MeshStandardMaterial({
        map: textures.hazardAlbedo,
        emissive: new THREE.Color('#DC2626'),
        emissiveIntensity: 0.35,
        metalness: 0.35,
        roughness: 0.3,
      });
      const finishMat = new THREE.MeshStandardMaterial({
        color: lvlTheme.finish,
        map: textures.wedgeAlbedo,
        emissive: new THREE.Color('#F59E0B'),
        emissiveIntensity: 0.4,
        metalness: 0.65,
        roughness: 0.22,
      });

      // Build deterministic procedural Helix Rings for this level
      const rand = mulberry32(lvl * 9973 + 313);
      const rings: RingData[] = [];

      for (let f = 0; f <= floors; f++) {
        const y = -f * RING_SPACING;
        const rGroup = new THREE.Group();
        rGroup.position.y = y;
        const isFinish = f === floors;
        const slices: SliceKind[] = Array(SLICES).fill('safe');

        if (!isFinish) {
          // Ensure guaranteed safe gaps on every single floor!
          const gapSize = f === 0 ? 3 : lvl <= 15 ? 2 + (rand() < 0.35 ? 1 : 0) : 2;
          const gapStart = f === 0 ? 2 : Math.floor(rand() * SLICES);
          for (let g = 0; g < gapSize; g++) {
            slices[(gapStart + g) % SLICES] = 'gap';
          }
          // Add hazard slices (never on Floor 0 so landing safely feels awesome!)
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

      // Hero Textured Marble/Granite Ball + Fireball Smash Aura
      const ballGeo = new THREE.SphereGeometry(BALL_R, 28, 28);
      const ballMat = new THREE.MeshStandardMaterial({
        map: textures.ballAlbedo,
        normalMap: textures.ballNormal,
        metalness: 0.48,
        roughness: 0.24,
      });
      const ballMesh = new THREE.Mesh(ballGeo, ballMat);
      ballMesh.position.set(0, s.ballY, BALL_Z);
      scene.add(ballMesh);
      s.ballMesh = ballMesh;

      const haloGeo = new THREE.SphereGeometry(BALL_R * 1.45, 18, 18);
      const haloMat = new THREE.MeshBasicMaterial({
        color: '#F97316',
        transparent: true,
        opacity: 0,
      });
      const fireHalo = new THREE.Mesh(haloGeo, haloMat);
      ballMesh.add(fireHalo);
      s.fireHalo = fireHalo;

      // Helper to burst 3D shattered stone wedges when clearing or smashing a floor
      const spawnShatter = (ringY: number, isSmash: boolean) => {
        const shardGeo = new THREE.BoxGeometry(0.45, 0.14, 0.45);
        const shardMat = new THREE.MeshStandardMaterial({
          color: isSmash ? '#F97316' : lvlTheme.safe,
          emissive: isSmash ? new THREE.Color('#EA580C') : new THREE.Color('#000000'),
          emissiveIntensity: isSmash ? 0.5 : 0,
          roughness: 0.45,
        });
        for (let i = 0; i < 8; i++) {
          const ang = (i / 8) * Math.PI * 2;
          const m = new THREE.Mesh(shardGeo, shardMat);
          m.position.set(Math.cos(ang) * 1.9, ringY, Math.sin(ang) * 1.9);
          scene.add(m);
          s.shards.push({
            mesh: m,
            vx: Math.cos(ang) * (2.6 + Math.random() * 2.2),
            vy: 1.8 + Math.random() * 2.8,
            vz: Math.sin(ang) * (2.6 + Math.random() * 2.2),
            rx: (Math.random() - 0.5) * 9,
            ry: (Math.random() - 0.5) * 9,
            life: 1,
          });
        }
      };

      const renderLoop = (now: number) => {
        const dt =
          s.lastFrame === 0 ? 0.016 : Math.min(0.04, (now - s.lastFrame) / 1000);
        s.lastFrame = now;

        // Momentum spin on tower
        if (!s.dragging) {
          s.towerRot += s.rotVel;
          s.rotVel *= Math.pow(0.08, dt);
        }
        towerGroup.rotation.y = s.towerRot;

        if (s.playing) {
          // Realistic gravity physics
          const prevY = s.ballY;
          s.ballVy -= 26.5 * dt;
          s.ballY += s.ballVy * dt;
          s.squash += (1 - s.squash) * Math.min(1, dt * 14);

          // Check ring collisions when falling downward
          if (s.ballVy < 0) {
            // Find which angular slice is directly under the ball (at +Z world angle)
            const localAng = (((Math.PI / 2 - s.towerRot) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
            const sliceIdx = Math.floor(localAng / SLICE_ARC) % SLICES;

            for (let f = 0; f < s.rings.length; f++) {
              const rg = s.rings[f];
              if (rg.cleared) continue;
              const surfaceY = rg.y + BALL_R + 0.06;

              if (prevY >= surfaceY - 0.25 && s.ballY <= surfaceY) {
                const isFinish = f === s.totalFloors;
                const kind = rg.slices[sliceIdx];

                if (kind === 'gap' && !isFinish) {
                  // Clear the floor with combo!
                  rg.cleared = true;
                  rg.group.visible = false;
                  s.floor = f + 1;
                  s.combo += 1;
                  const pts = 25 * s.combo;
                  s.score += pts;
                  setFloor(s.floor);
                  setCombo(s.combo);
                  setScore(s.score);
                  spawnShatter(rg.y, s.combo >= 3);
                  playHelixSound('break', s.combo);
                  continue;
                }

                // Finish Golden Base reached -> LEVEL WIN!
                if (isFinish) {
                  s.playing = false;
                  s.ballY = surfaceY;
                  s.ballVy = 0;
                  const bonus = 150 + s.levelNum * 25;
                  s.score += bonus;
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

                // Fireball Smash (combo >= 3) breaks straight through even hazard rings!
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
                  s.ballVy = 9.6;
                  s.squash = 1.32;
                  spawnShatter(rg.y, true);
                  playHelixSound('smash');
                  break;
                }

                // Hazard tile -> Instant Game Over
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

                // Safe bounce!
                s.ballY = surfaceY;
                s.ballVy = 9.6;
                s.squash = 0.72;
                s.combo = 0;
                setCombo(0);
                playHelixSound('bounce');
                break;
              }
            }
          }

          // Smooth follow camera tracks downward smoothly
          const desiredCamY = s.ballY + 2.8;
          s.cameraY += Math.min(0, (desiredCamY - s.cameraY) * Math.min(1, dt * 6));
          camera.position.set(0, s.cameraY + 1.1, 8.6);
          camera.lookAt(0, s.cameraY - 2.3, 0);
        }

        // Apply squash-and-stretch + spin to hero marble ball
        ballMesh.position.y = s.ballY;
        const stretchY = s.squash;
        const stretchXZ = 1 / Math.sqrt(Math.max(0.4, s.squash));
        ballMesh.scale.set(stretchXZ, stretchY, stretchXZ);
        ballMesh.rotation.x += dt * 3.5;

        // Fireball Aura when combo >= 3
        const isFire = s.combo >= 3;
        (fireHalo.material as THREE.MeshBasicMaterial).opacity = isFire ? 0.42 : 0;

        // Update shattered 3D floor chunks
        for (let i = s.shards.length - 1; i >= 0; i--) {
          const sh = s.shards[i];
          sh.vy -= 18 * dt;
          sh.mesh.position.x += sh.vx * dt;
          sh.mesh.position.y += sh.vy * dt;
          sh.mesh.position.z += sh.vz * dt;
          sh.mesh.rotation.x += sh.rx * dt;
          sh.mesh.rotation.y += sh.ry * dt;
          sh.life -= dt * 1.4;
          sh.mesh.scale.setScalar(Math.max(0.01, sh.life));
          if (sh.life <= 0) {
            scene.remove(sh.mesh);
            s.shards.splice(i, 1);
          }
        }

        renderer.render(scene, camera);
        gl.endFrameEXP();
        rafRef.current = requestAnimationFrame(renderLoop);
      };

      rafRef.current = requestAnimationFrame(renderLoop);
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
              <Text style={[styles.levelBadgeText, { color: '#FACC15' }]}>
                {score}
              </Text>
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
        visible={overlay.visible}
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
