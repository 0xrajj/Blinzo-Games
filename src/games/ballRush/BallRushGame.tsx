import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GestureResponderEvent, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { ExpoWebGLRenderingContext, GLView } from 'expo-gl';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  LinearGradient as SvgLinearGradient,
  Path,
  RadialGradient,
  Stop,
} from 'react-native-svg';
import * as THREE from 'three';
import { UniverseBackground } from '@/components';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { AudioService } from '@/services/audio/audioService';
import { disposeThreeResources, safeEndFrame } from '@/utils/webglCleanup';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

const BALL_R = 0.45;
const TRACK_HALF_W = 2.65;
const LANE_X = [-1.8, 0, 1.8] as const;
const SEG_LEN = 30;
const SEG_COUNT = 6;

/** Plays a heavy stone-on-concrete thud sound when the boulder lands after a jump. */
function playStoneThud(intensity = 0.7) {
  const clamped = Math.max(0.35, Math.min(1, intensity));
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctor) {
        const ctx = new Ctor();
        const now = ctx.currentTime;
        // Deep low-frequency stone slam body
        const osc = ctx.createOscillator();
        const oscGain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(128 + clamped * 24, now);
        osc.frequency.exponentialRampToValueAtTime(34, now + 0.16);
        oscGain.gain.setValueAtTime(0.001, now);
        oscGain.gain.linearRampToValueAtTime(0.42 * clamped, now + 0.008);
        oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        osc.connect(oscGain);
        oscGain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.24);

        // Short filtered concrete grit burst
        const bufLen = Math.floor(ctx.sampleRate * 0.09);
        const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
        const ch = buf.getChannelData(0);
        for (let i = 0; i < bufLen; i++) {
          ch[i] = (Math.random() * 2 - 1) * (1 - i / bufLen);
        }
        const noise = ctx.createBufferSource();
        noise.buffer = buf;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 320;
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.22 * clamped, now);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        noise.connect(filter);
        filter.connect(nGain);
        nGain.connect(ctx.destination);
        noise.start(now);
        return;
      }
    } catch {
      // Fallback to AudioService below
    }
  }
  // Native Android/iOS heavy impact cue
  AudioService.playEffect(clamped > 0.8 ? 'gameover' : 'pop');
  void AudioService.playHaptic(clamped > 0.72 ? 'heavy' : 'medium');
}

/**
 * Generates lightweight tileable procedural PBR textures (Albedo, Normal, Roughness, AO, Caustics)
 * via THREE.DataTexture so they work identically on Android Expo Go, iOS, and Web.
 */
function createProceduralTrackTextures() {
  const size = 64;
  const heightField = new Float32Array(size * size);
  const hash = (x: number, y: number) => {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  };
  const smoothNoise = (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const a = hash(xi % size, yi % size);
    const b = hash((xi + 1) % size, yi % size);
    const c = hash(xi % size, (yi + 1) % size);
    const d = hash((xi + 1) % size, (yi + 1) % size);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Multi-octave tileable brushed surface noise + subtle panel seams
      const n1 = smoothNoise(x * 0.12, y * 0.12) * 0.55;
      const n2 = smoothNoise(x * 0.35, y * 0.35) * 0.3;
      const n3 = smoothNoise(x * 0.9, y * 0.25) * 0.15;
      const seam = x % 32 === 0 || y % 32 === 0 ? -0.18 : 0;
      heightField[y * size + x] = Math.max(0, Math.min(1, n1 + n2 + n3 + seam));
    }
  }

  const albedoData = new Uint8Array(size * size * 4);
  const normalData = new Uint8Array(size * size * 4);
  const roughData = new Uint8Array(size * size * 4);
  const causticsData = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const h = heightField[y * size + x];
      const u = x / (size - 1);

      // Subtle edge ambient occlusion (darker near side rails)
      const edgeDist = Math.min(u, 1 - u);
      const ao = 0.62 + 0.38 * Math.min(1, edgeDist / 0.18);

      // Realistic weathered asphalt / concrete highway albedo with edge AO & subtle lane wear
      const laneWear =
        Math.exp(-Math.pow((u - 0.16) / 0.08, 2)) * 10 +
        Math.exp(-Math.pow((u - 0.5) / 0.09, 2)) * 10 +
        Math.exp(-Math.pow((u - 0.84) / 0.08, 2)) * 10;
      const roadBase = 52 + h * 34 - laneWear;
      albedoData[idx] = Math.round(roadBase * ao);
      albedoData[idx + 1] = Math.round((roadBase + 1) * ao);
      albedoData[idx + 2] = Math.round((roadBase + 3) * ao);
      albedoData[idx + 3] = 255;

      // Tangent-space Normal Map from height gradients
      const hL = heightField[y * size + ((x - 1 + size) % size)];
      const hR = heightField[y * size + ((x + 1) % size)];
      const hD = heightField[((y - 1 + size) % size) * size + x];
      const hU = heightField[((y + 1) % size) * size + x];
      const strength = 3.1;
      let nx = (hL - hR) * strength;
      let ny = (hD - hU) * strength;
      let nz = 1.0;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
      normalData[idx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      normalData[idx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      normalData[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      normalData[idx + 3] = 255;

      // Roughness Map (authentic matte asphalt grain with subtle tire-track sheen)
      const rough = Math.round((0.68 + (1 - h) * 0.24 - laneWear * 0.01) * 255);
      roughData[idx] = rough;
      roughData[idx + 1] = rough;
      roughData[idx + 2] = rough;
      roughData[idx + 3] = 255;

      // Tileable Water Caustics shimmer pattern
      const cx = (x / size) * Math.PI * 2;
      const cy = (y / size) * Math.PI * 2;
      const wave =
        Math.sin(cx * 2 + Math.sin(cy * 2)) +
        Math.cos(cy * 3 + Math.sin(cx * 2));
      const cVal = Math.pow(Math.max(0, 1 - Math.abs(wave) * 0.72), 3.0);
      causticsData[idx] = Math.round(cVal * 80);
      causticsData[idx + 1] = Math.round(cVal * 210);
      causticsData[idx + 2] = Math.round(cVal * 255);
      causticsData[idx + 3] = Math.round(cVal * 110);
    }
  }

  const configureTex = (data: Uint8Array, repX: number, repY: number) => {
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repX, repY);
    tex.needsUpdate = true;
    return tex;
  };

  return {
    albedoMap: configureTex(albedoData, 1, 5),
    normalMap: configureTex(normalData, 1, 5),
    roughnessMap: configureTex(roughData, 1, 5),
    causticsMap: configureTex(causticsData, 2, 6),
  };
}

const RealisticCoinIcon: React.FC<{ size?: number }> = ({ size = 22 }) => (
  <Svg width={size} height={size} viewBox="0 0 32 32">
    <Defs>
      <SvgLinearGradient id="coinRim" x1="0%" y1="0%" x2="100%" y2="100%">
        <Stop offset="0%" stopColor="#FFF7AE" />
        <Stop offset="35%" stopColor="#FBBF24" />
        <Stop offset="75%" stopColor="#D97706" />
        <Stop offset="100%" stopColor="#92400E" />
      </SvgLinearGradient>
      <RadialGradient id="coinFace" cx="35%" cy="30%" r="70%">
        <Stop offset="0%" stopColor="#FEF08A" />
        <Stop offset="55%" stopColor="#F59E0B" />
        <Stop offset="100%" stopColor="#B45309" />
      </RadialGradient>
      <SvgLinearGradient id="coinEmblem" x1="0%" y1="0%" x2="0%" y2="100%">
        <Stop offset="0%" stopColor="#FFFBEB" />
        <Stop offset="100%" stopColor="#FDE047" />
      </SvgLinearGradient>
    </Defs>
    <Circle cx="16.5" cy="17.2" r="13.5" fill="rgba(120, 53, 15, 0.35)" />
    <Circle cx="16" cy="16" r="13.5" fill="url(#coinRim)" />
    <Circle cx="16" cy="16" r="10.4" fill="url(#coinFace)" stroke="#B45309" strokeWidth="0.9" />
    <Circle
      cx="16"
      cy="16"
      r="9.3"
      fill="none"
      stroke="rgba(255, 251, 235, 0.55)"
      strokeWidth="0.8"
    />
    <Path
      d="M16 9.5 L17.9 13.6 L22.4 14.2 L19.1 17.3 L19.9 21.8 L16 19.6 L12.1 21.8 L12.9 17.3 L9.6 14.2 L14.1 13.6 Z"
      fill="url(#coinEmblem)"
      stroke="#92400E"
      strokeWidth="0.6"
      strokeLinejoin="round"
    />
    <Path
      d="M8.5 11.2 A9.5 9.5 0 0 1 15.2 6.8"
      fill="none"
      stroke="rgba(255, 255, 255, 0.85)"
      strokeWidth="1.4"
      strokeLinecap="round"
    />
  </Svg>
);

export const BallRushGame: React.FC = () => {
  const router = useRouter();
  const { recordGameResult, selectedDifficulty, settings } = useBlinzo();
  const graphicsRef = useRef(settings.graphicsQuality);
  graphicsRef.current = settings.graphicsQuality;
  const baseSpeed =
    selectedDifficulty === 'easy' ? 0.21 : selectedDifficulty === 'hard' ? 0.34 : 0.27;
  const baseSpeedRef = useRef(baseSpeed);
  baseSpeedRef.current = baseSpeed;

  const [score, setScore] = useState(0);
  const [distanceM, setDistanceM] = useState(0);
  const [speedMult, setSpeedMult] = useState(1);
  const [coinsRun, setCoinsRun] = useState(0);
  const [glKey, setGlKey] = useState(0);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const simRef = useRef({
    laneIdx: 1,
    x: 0,
    y: BALL_R,
    vy: 0,
    z: 0,
    steer: 0,
    speed: 0.22,
    score: 0,
    coinsCollected: 0,
    lastDistUi: -1,
    lastSpeedUi: -1,
    lastScoreUi: -1,
    playing: false,
    touchStartX: 0,
    touchStartY: 0,
    swipedThisTouch: false,
  });
  const isPointerDownWebRef = useRef(false);
  const rafRef = useRef<number | null>(null);

  const coinPop = useSharedValue(1);
  const coinPillAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: coinPop.value }],
  }));

  useEffect(() => {
    if (coinsRun > 0) {
      coinPop.value = withSequence(
        withSpring(1.25, { damping: 8, stiffness: 320 }),
        withSpring(1, { damping: 12, stiffness: 220 })
      );
    }
  }, [coinsRun, coinPop]);

  const cleanupGlRef = useRef<(() => void) | null>(null);
  const mountedRef = useRef(true);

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
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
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

  const resetRun = useCallback(
    (showIntro = false) => {
      simRef.current.playing = false;
      stopLoop();
      setScore(0);
      setDistanceM(0);
      setSpeedMult(1);
      setCoinsRun(0);
      setGlKey((k) => k + 1);
      simRef.current = {
        laneIdx: 1,
        x: 0,
        y: BALL_R,
        vy: 0,
        z: 0,
        steer: 0,
        speed: baseSpeed,
        score: 0,
        coinsCollected: 0,
        lastDistUi: -1,
        lastSpeedUi: -1,
        lastScoreUi: -1,
        playing: !showIntro,
        touchStartX: 0,
        touchStartY: 0,
        swipedThisTouch: false,
      };
      setOverlay({ visible: showIntro, mode: 'intro' });
    },
    [stopLoop]
  );

  const shiftLane = useCallback((delta: -1 | 1) => {
    const s = simRef.current;
    if (!s.playing) return;
    const next = Math.max(0, Math.min(2, s.laneIdx + delta));
    if (next !== s.laneIdx) {
      s.laneIdx = next;
      s.steer = delta;
      AudioService.playEffect('tap');
    }
  }, []);

  const triggerJump = useCallback(() => {
    const s = simRef.current;
    if (!s.playing) return;
    if (s.y <= BALL_R + 0.06) {
      s.vy = 0.28;
      AudioService.playEffect('jump');
    }
  }, []);

  const triggerFastDrop = useCallback(() => {
    const s = simRef.current;
    if (!s.playing) return;
    if (s.y > BALL_R + 0.02) {
      s.vy = -0.44;
      AudioService.playEffect('whoosh');
    }
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      if (e.key === 'ArrowLeft' || k === 'a') shiftLane(-1);
      if (e.key === 'ArrowRight' || k === 'd') shiftLane(1);
      if (e.key === ' ' || e.key === 'ArrowUp' || k === 'w') triggerJump();
      if (e.key === 'ArrowDown' || k === 's') triggerFastDrop();
    };
    window.addEventListener('keydown', onDown);
    return () => window.removeEventListener('keydown', onDown);
  }, [shiftLane, triggerFastDrop, triggerJump]);

  const onContextCreate = useCallback(
    (gl: ExpoWebGLRenderingContext) => {
      stopLoop();

      const canvasStub =
        Platform.OS === 'web'
          ? (gl.canvas as unknown as HTMLCanvasElement)
          : ({
              width: gl.drawingBufferWidth,
              height: gl.drawingBufferHeight,
              style: {},
              addEventListener: () => {},
              removeEventListener: () => {},
              clientHeight: gl.drawingBufferHeight,
            } as unknown as HTMLCanvasElement);

      const gq = graphicsRef.current;
      const renderer = new THREE.WebGLRenderer({
        context: gl,
        canvas: canvasStub,
        antialias: Platform.OS === 'web' && gq === 'ultra_hd',
        powerPreference: 'high-performance',
        precision: 'mediump',
      });
      renderer.setPixelRatio(
        Platform.OS === 'android'
          ? gq === 'hd' ? 0.72 : 1.0
          : gq === 'hd' ? 0.72 : gq === 'ultra_hd' ? 1.1 : 0.92
      );
      renderer.setSize(gl.drawingBufferWidth, gl.drawingBufferHeight);
      renderer.setClearColor(0x0b1220, 1);
      // Balanced ACES Filmic Tone Mapping for rich specular highlights & deep shadows
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.16;

      const scene = new THREE.Scene();
      // Volumetric-style exponential depth fog blending smoothly into horizon
      scene.fog = new THREE.FogExp2(0x0b1220, 0.0175);

      const camera = new THREE.PerspectiveCamera(
        64,
        gl.drawingBufferWidth / Math.max(1, gl.drawingBufferHeight),
        0.1,
        140
      );

      // Soft Diagonal Key Sun + Cool Sky Hemisphere + Rear Cyan Rim Light
      const hemi = new THREE.HemisphereLight(0xbae6fd, 0x090d16, 0.95);
      scene.add(hemi);
      const dir = new THREE.DirectionalLight(0xfff7ed, 1.35);
      dir.position.set(10, 18, 10);
      scene.add(dir);
      const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.95);
      rimLight.position.set(-9, 11, -12);
      scene.add(rimLight);

      // Procedural PBR Track Textures (Noise Albedo + AO, Normal Map, Roughness Map, Caustics)
      const pbr = createProceduralTrackTextures();

      // Infinite Recycled Concrete / Asphalt Highway Bridge Segments
      const trackSegments: THREE.Group[] = [];
      const deckGeo = new THREE.BoxGeometry(TRACK_HALF_W * 2, 0.45, SEG_LEN);
      const deckMat = new THREE.MeshStandardMaterial({
        map: pbr.albedoMap,
        normalMap: pbr.normalMap,
        normalScale: new THREE.Vector2(1.05, 1.05),
        roughnessMap: pbr.roughnessMap,
        roughness: 0.84,
        metalness: 0.08,
      });
      // Subtle wet-asphalt reflection sheen
      const causticGeo = new THREE.PlaneGeometry(TRACK_HALF_W * 2, SEG_LEN);
      const causticMat = new THREE.MeshBasicMaterial({
        map: pbr.causticsMap,
        transparent: true,
        opacity: 0.08,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      // Realistic Roadside Concrete Parapet Walls + Steel Highway Guardrail + Cat-Eye Reflectors
      const railGeo = new THREE.BoxGeometry(0.42, 0.34, SEG_LEN);
      const railTopGeo = new THREE.BoxGeometry(0.28, 0.34, SEG_LEN);
      const railMat = new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        map: pbr.albedoMap,
        roughness: 0.92,
        metalness: 0.05,
      });
      const guardBeamGeo = new THREE.BoxGeometry(0.08, 0.14, SEG_LEN);
      const guardPostGeo = new THREE.BoxGeometry(0.11, 0.56, 0.11);
      const steelMat = new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        roughness: 0.36,
        metalness: 0.72,
      });
      const reflectorGeo = new THREE.BoxGeometry(0.1, 0.08, 0.24);
      const reflectorAmberMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
      const reflectorRedMat = new THREE.MeshBasicMaterial({ color: 0xf87171 });

      const curbStripeGeo = new THREE.BoxGeometry(0.09, 0.02, SEG_LEN);
      const curbStripeMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
      // Classic dashed white highway lane dividers
      const dashGeo = new THREE.BoxGeometry(0.09, 0.02, 3.6);
      const dashMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });

      for (let i = 0; i < SEG_COUNT; i++) {
        const seg = new THREE.Group();
        const deck = new THREE.Mesh(deckGeo, deckMat);
        deck.position.y = -0.225;
        const causticLayer = new THREE.Mesh(causticGeo, causticMat);
        causticLayer.rotation.x = -Math.PI / 2;
        causticLayer.position.y = 0.008;

        // Stepped concrete parapet wall on left & right shoulders
        const rLBase = new THREE.Mesh(railGeo, railMat);
        rLBase.position.set(-TRACK_HALF_W - 0.21, 0.12, 0);
        const rLTop = new THREE.Mesh(railTopGeo, railMat);
        rLTop.position.set(-TRACK_HALF_W - 0.28, 0.44, 0);
        const rRBase = new THREE.Mesh(railGeo, railMat);
        rRBase.position.set(TRACK_HALF_W + 0.21, 0.12, 0);
        const rRTop = new THREE.Mesh(railTopGeo, railMat);
        rRTop.position.set(TRACK_HALF_W + 0.28, 0.44, 0);

        // Brushed steel highway guardrail beam mounted above concrete wall
        const gBeamL = new THREE.Mesh(guardBeamGeo, steelMat);
        gBeamL.position.set(-TRACK_HALF_W - 0.24, 0.94, 0);
        const gBeamR = new THREE.Mesh(guardBeamGeo, steelMat);
        gBeamR.position.set(TRACK_HALF_W + 0.24, 0.94, 0);

        // Solid yellow shoulder edge lines
        const shL = new THREE.Mesh(curbStripeGeo, curbStripeMat);
        shL.position.set(-TRACK_HALF_W + 0.12, 0.015, 0);
        const shR = new THREE.Mesh(curbStripeGeo, curbStripeMat);
        shR.position.set(TRACK_HALF_W - 0.12, 0.015, 0);
        seg.add(deck, causticLayer, rLBase, rLTop, rRBase, rRTop, gBeamL, gBeamR, shL, shR);

        // Steel guardrail posts & glowing cat-eye reflectors every 6m
        for (let zOff = -12; zOff <= 12; zOff += 6) {
          const postL = new THREE.Mesh(guardPostGeo, steelMat);
          postL.position.set(-TRACK_HALF_W - 0.29, 0.78, zOff);
          const postR = new THREE.Mesh(guardPostGeo, steelMat);
          postR.position.set(TRACK_HALF_W + 0.29, 0.78, zOff);
          const refL = new THREE.Mesh(reflectorGeo, reflectorAmberMat);
          refL.position.set(-TRACK_HALF_W - 0.13, 0.56, zOff);
          const refR = new THREE.Mesh(reflectorGeo, reflectorRedMat);
          refR.position.set(TRACK_HALF_W + 0.13, 0.56, zOff);
          seg.add(postL, postR, refL, refR);
        }

        // Dashed white highway lane dividers between the 3 lanes
        for (let zOff = -12; zOff <= 12; zOff += 8) {
          const dL = new THREE.Mesh(dashGeo, dashMat);
          dL.position.set(-0.9, 0.016, zOff);
          const dR = new THREE.Mesh(dashGeo, dashMat);
          dR.position.set(0.9, 0.016, zOff);
          seg.add(dL, dR);
        }

        seg.position.set(0, 0, -i * SEG_LEN + 10);
        scene.add(seg);
        trackSegments.push(seg);
      }

      // Ultra-Realistic Animated Ocean Below the Concrete Highway Bridge (Single GPU Shader Draw Call)
      const oceanUniforms = {
        uTime: { value: 0 },
        uPlayerZ: { value: 0 },
        uFogColor: { value: new THREE.Color(0x0b1220) },
      };
      const oceanMat = new THREE.ShaderMaterial({
        uniforms: oceanUniforms,
        vertexShader: `
          uniform float uTime;
          varying vec3 vWorldPos;
          varying float vWave;
          varying float vSlopeX;
          varying float vSlopeZ;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vec2 p = wp.xz;
            // 4-directional Gerstner-style rolling swells with steepened crests
            float p1 = p.x * 0.44 + p.y * 0.22 + uTime * 1.45;
            float p2 = p.x * -0.32 + p.y * 0.56 + uTime * 1.85;
            float p3 = p.x * 0.85 - p.y * 0.62 + uTime * 2.35;
            float p4 = p.x * -0.58 - p.y * 0.94 + uTime * 2.8;
            float h = sin(p1) * 0.16 + sin(p2) * 0.11 + sin(p3) * 0.06 + sin(p4) * 0.04;
            // Steepened crest sharpening
            h += 0.05 * pow(max(0.0, sin(p1) * 0.5 + 0.5), 2.5);
            wp.y += h;
            // Analytical slope derivatives for physically accurate wave normals
            vSlopeX = cos(p1) * 0.44 * 0.16 + cos(p2) * -0.32 * 0.11 + cos(p3) * 0.85 * 0.06 + cos(p4) * -0.58 * 0.04;
            vSlopeZ = cos(p1) * 0.22 * 0.16 + cos(p2) * 0.56 * 0.11 + cos(p3) * -0.62 * 0.06 + cos(p4) * -0.94 * 0.04;
            vWorldPos = wp.xyz;
            vWave = h;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform float uPlayerZ;
          uniform vec3 uFogColor;
          varying vec3 vWorldPos;
          varying float vWave;
          varying float vSlopeX;
          varying float vSlopeZ;

          void main() {
            vec2 p = vWorldPos.xz;
            // Combine swell slope with fine high-frequency capillary ripples
            float r1 = sin(p.x * 2.3 + p.y * 1.5 + uTime * 2.8);
            float r2 = cos(p.x * 1.9 - p.y * 2.6 + uTime * 2.2);
            vec3 n = normalize(vec3(-vSlopeX * 2.2 + r1 * 0.08, 1.0, -vSlopeZ * 2.2 + r2 * 0.08));

            vec3 viewDir = normalize(cameraPosition - vWorldPos);
            vec3 sunDir = normalize(vec3(0.42, 0.72, -0.55));
            vec3 halfVec = normalize(sunDir + viewDir);

            // Fresnel sky reflection
            float ndv = max(dot(n, viewDir), 0.0);
            float fresnel = pow(1.0 - ndv, 3.8);

            // Physically inspired deep ocean absorption -> sunlit teal crests -> sky sheen
            vec3 deepCol = vec3(0.006, 0.05, 0.11);
            vec3 midCol = vec3(0.015, 0.23, 0.34);
            vec3 crestCol = vec3(0.06, 0.42, 0.52);
            vec3 skyCol = vec3(0.24, 0.58, 0.78);
            vec3 col = mix(deepCol, midCol, clamp(vWave * 2.2 + 0.45, 0.0, 1.0));
            col = mix(col, crestCol, smoothstep(0.08, 0.28, vWave) * 0.7);
            col = mix(col, skyCol, fresnel * 0.72);

            // Crisp sunlight specular sparkles hugging real wave slopes
            float spec = pow(max(dot(n, halfVec), 0.0), 72.0);
            float broadSpec = pow(max(dot(n, halfVec), 0.0), 14.0);
            col += vec3(0.98, 0.96, 0.9) * spec * 1.6;
            col += vec3(0.35, 0.65, 0.85) * broadSpec * 0.28;

            // Dynamic white sea foam along concrete bridge piers & steep crests
            float distFromBridge = abs(p.x);
            float foamNoise = sin(p.y * 1.6 + uTime * 3.1 + r1 * 1.8) * 0.5 + 0.5;
            float pierFoam = smoothstep(5.6, 2.75, distFromBridge) * smoothstep(0.48, 0.92, foamNoise);
            float crestFoam = smoothstep(0.2, 0.31, vWave) * smoothstep(0.35, 0.85, foamNoise) * 0.7;
            col = mix(col, vec3(0.88, 0.95, 1.0), clamp(pierFoam * 0.62 + crestFoam, 0.0, 0.82));

            // Smooth horizon exponential fog blend
            float dFog = max(0.0, (uPlayerZ - vWorldPos.z) * 0.015);
            float fogFactor = 1.0 - exp(-dFog * dFog);
            col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

            gl_FragColor = vec4(col, 1.0);
          }
        `,
      });
      const oceanGeo = new THREE.PlaneGeometry(140, 260, 28, 42);
      const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
      oceanMesh.rotation.x = -Math.PI / 2;
      oceanMesh.position.set(0, -1.65, -60);
      scene.add(oceanMesh);

      // Shared Procedural Concrete & Hazard Textures (used by both side pillars & roadblocks)
      const createConcreteTexture = () => {
        const s = 64;
        const data = new Uint8Array(s * s * 4);
        for (let y = 0; y < s; y++) {
          for (let x = 0; x < s; x++) {
            const idx = (y * s + x) * 4;
            const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
            const grain = (n - Math.floor(n) - 0.5) * 34;
            const mottle = Math.sin(x * 0.25) * Math.cos(y * 0.22) * 14;
            const grime = (1 - y / s) * -18;
            const v = Math.max(85, Math.min(185, 146 + grain + mottle + grime));
            data[idx] = Math.round(v);
            data[idx + 1] = Math.round(v * 0.99);
            data[idx + 2] = Math.round(v * 0.95);
            data[idx + 3] = 255;
          }
        }
        const tex = new THREE.DataTexture(data, s, s, THREE.RGBAFormat);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.needsUpdate = true;
        return tex;
      };

      const createHazardStripeTexture = (c1: [number, number, number], c2: [number, number, number]) => {
        const s = 64;
        const data = new Uint8Array(s * s * 4);
        for (let y = 0; y < s; y++) {
          for (let x = 0; x < s; x++) {
            const idx = (y * s + x) * 4;
            const stripe = Math.floor((x + y) / 10) % 2 === 0;
            const col = stripe ? c1 : c2;
            data[idx] = col[0];
            data[idx + 1] = col[1];
            data[idx + 2] = col[2];
            data[idx + 3] = 255;
          }
        }
        const tex = new THREE.DataTexture(data, s, s, THREE.RGBAFormat);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(2, 1);
        tex.needsUpdate = true;
        return tex;
      };

      const concreteTex = createConcreteTexture();
      const yellowBlackHazardTex = createHazardStripeTexture([250, 204, 21], [24, 24, 27]);
      const redWhiteHazardTex = createHazardStripeTexture([220, 38, 38], [241, 245, 249]);
      const redYellowHazardTex = createHazardStripeTexture([220, 38, 38], [250, 204, 21]);
      redYellowHazardTex.repeat.set(3, 1);

      const concreteMat = new THREE.MeshStandardMaterial({
        map: concreteTex,
        roughness: 0.9,
        metalness: 0.05,
      });
      const concreteBaseMat = new THREE.MeshStandardMaterial({
        color: 0x64748b,
        map: concreteTex,
        roughness: 0.95,
        metalness: 0.04,
      });
      const lowStripeMat = new THREE.MeshStandardMaterial({
        map: yellowBlackHazardTex,
        emissive: 0x261a02,
        emissiveIntensity: 0.25,
        roughness: 0.5,
        metalness: 0.1,
      });

      // Realistic Concrete Side Pillars (Stepped Plinth + Weathered Column + Red/Yellow Blinking Bands + Glass Beacon Lights)
      const pillars: THREE.Group[] = [];
      const pilPlinthGeo = new THREE.BoxGeometry(0.96, 0.55, 0.96);
      const pilCollarGeo = new THREE.BoxGeometry(0.76, 0.24, 0.76);
      const pilShaftGeo = new THREE.CylinderGeometry(0.32, 0.36, 3.85, 8);
      const pilBandLowGeo = new THREE.CylinderGeometry(0.365, 0.37, 0.34, 8);
      const pilBandHighGeo = new THREE.CylinderGeometry(0.335, 0.34, 0.3, 8);
      const pilCrownGeo = new THREE.BoxGeometry(0.86, 0.32, 0.86);
      const pilHousingGeo = new THREE.CylinderGeometry(0.14, 0.16, 0.14, 12);
      const pilHousingMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.45,
        metalness: 0.75,
      });
      const pilLensGeo = new THREE.SphereGeometry(0.13, 12, 10);
      const pilHaloGeo = new THREE.SphereGeometry(0.24, 12, 10);

      // Shared sharp-blink Red & Yellow LED glass beacon materials + steady reflective stripe band
      const pilRedYellowBandMat = new THREE.MeshStandardMaterial({
        map: redYellowHazardTex,
        emissive: 0x3f1208,
        emissiveIntensity: 0.14,
        roughness: 0.36,
        metalness: 0.18,
      });
      const pilRedLensMat = new THREE.MeshStandardMaterial({
        color: 0xff3b3b,
        emissive: 0xff1e1e,
        emissiveIntensity: 4.5,
        roughness: 0.1,
        metalness: 0.05,
        fog: false,
      });
      const pilYellowLensMat = new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xfacc15,
        emissiveIntensity: 4.5,
        roughness: 0.1,
        metalness: 0.05,
        fog: false,
      });
      const pilRedHaloMat = new THREE.MeshBasicMaterial({
        color: 0xff2a2a,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      const pilYellowHaloMat = new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });

      const buildConcretePillar = (xPos: number) => {
        const g = new THREE.Group();
        const plinth = new THREE.Mesh(pilPlinthGeo, concreteBaseMat);
        plinth.position.y = 0.275;
        const collar = new THREE.Mesh(pilCollarGeo, concreteMat);
        collar.position.y = 0.67;
        const shaft = new THREE.Mesh(pilShaftGeo, concreteMat);
        shaft.position.y = 2.68;
        // Red & Yellow reflective warning bands wrapping lower & upper concrete column
        const bandLow = new THREE.Mesh(pilBandLowGeo, pilRedYellowBandMat);
        bandLow.position.y = 1.25;
        const bandHigh = new THREE.Mesh(pilBandHighGeo, pilRedYellowBandMat);
        bandHigh.position.y = 3.55;
        const crown = new THREE.Mesh(pilCrownGeo, concreteBaseMat);
        crown.position.y = 4.66;

        // Realistic dual Red & Yellow glass hazard beacon housings with glowing bloom halos
        const hRed = new THREE.Mesh(pilHousingGeo, pilHousingMat);
        hRed.position.set(-0.22, 4.86, 0);
        const lRed = new THREE.Mesh(pilLensGeo, pilRedLensMat);
        lRed.position.set(-0.22, 4.95, 0);
        const haloRed = new THREE.Mesh(pilHaloGeo, pilRedHaloMat);
        haloRed.position.set(-0.22, 4.95, 0);

        const hYel = new THREE.Mesh(pilHousingGeo, pilHousingMat);
        hYel.position.set(0.22, 4.86, 0);
        const lYel = new THREE.Mesh(pilLensGeo, pilYellowLensMat);
        lYel.position.set(0.22, 4.95, 0);
        const haloYel = new THREE.Mesh(pilHaloGeo, pilYellowHaloMat);
        haloYel.position.set(0.22, 4.95, 0);

        g.add(plinth, collar, shaft, bandLow, bandHigh, crown, hRed, lRed, haloRed, hYel, lYel, haloYel);
        g.position.set(xPos, -0.35, 0);
        return g;
      };

      for (let i = 0; i < 8; i++) {
        const pair = new THREE.Group();
        pair.add(buildConcretePillar(-4.1), buildConcretePillar(4.1));
        pair.position.set(0, 0, -i * 22);
        scene.add(pair);
        pillars.push(pair);
      }

      // Procedural Real-World Carved Granite Stone Sphere (Albedo + Normal + Roughness)
      const createStoneBallPBR = () => {
        const s = 128;
        const height = new Float32Array(s * s);
        const albedo = new Uint8Array(s * s * 4);
        const normal = new Uint8Array(s * s * 4);
        const rough = new Uint8Array(s * s * 4);

        const hash2 = (x: number, y: number) => {
          const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
          return n - Math.floor(n);
        };
        const valueNoise = (x: number, y: number) => {
          const xi = Math.floor(x);
          const yi = Math.floor(y);
          const xf = x - xi;
          const yf = y - yi;
          const u = xf * xf * (3 - 2 * xf);
          const v = yf * yf * (3 - 2 * yf);
          const a = hash2(xi, yi);
          const b = hash2(xi + 1, yi);
          const c = hash2(xi, yi + 1);
          const d = hash2(xi + 1, yi + 1);
          return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
        };

        for (let y = 0; y < s; y++) {
          for (let x = 0; x < s; x++) {
            const u = x / s;
            const v = y / s;
            // Multi-octave granite rock grain + natural dark cracks
            const n1 = valueNoise(u * 8, v * 8) * 0.5;
            const n2 = valueNoise(u * 20, v * 20) * 0.3;
            const n3 = valueNoise(u * 48, v * 48) * 0.2;
            const speck = hash2(x * 1.7, y * 1.7);
            const vein = Math.abs(Math.sin((u * 3.1 + n1 * 1.8) * Math.PI * 2));
            const crack = vein < 0.045 ? -0.35 : 0;
            height[y * s + x] = Math.max(0, Math.min(1, n1 + n2 + n3 + (speck - 0.5) * 0.16 + crack));
          }
        }

        for (let y = 0; y < s; y++) {
          for (let x = 0; x < s; x++) {
            const idx = (y * s + x) * 4;
            const h = height[y * s + x];
            const speck = hash2(x * 3.1, y * 2.9);

            // Warm weathered granite stone with natural mica/quartz mineral flecks
            let r = 104 + h * 78;
            let g = 100 + h * 75;
            let b = 94 + h * 70;
            if (speck > 0.94) {
              r += 32;
              g += 30;
              b += 26;
            } else if (speck < 0.08) {
              r -= 32;
              g -= 32;
              b -= 30;
            }
            albedo[idx] = Math.max(30, Math.min(220, Math.round(r)));
            albedo[idx + 1] = Math.max(30, Math.min(218, Math.round(g)));
            albedo[idx + 2] = Math.max(30, Math.min(212, Math.round(b)));
            albedo[idx + 3] = 255;

            const hL = height[y * s + ((x - 1 + s) % s)];
            const hR = height[y * s + ((x + 1) % s)];
            const hD = height[((y - 1 + s) % s) * s + x];
            const hU = height[((y + 1) % s) * s + x];
            const nx = (hL - hR) * 3.4;
            const ny = (hD - hU) * 3.4;
            const nz = 1.0;
            const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
            normal[idx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
            normal[idx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
            normal[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
            normal[idx + 3] = 255;

            const rv = Math.round((0.72 + (1 - h) * 0.24) * 255);
            rough[idx] = rv;
            rough[idx + 1] = rv;
            rough[idx + 2] = rv;
            rough[idx + 3] = 255;
          }
        }

        const makeTex = (buf: Uint8Array) => {
          const t = new THREE.DataTexture(buf, s, s, THREE.RGBAFormat);
          t.wrapS = THREE.RepeatWrapping;
          t.wrapT = THREE.RepeatWrapping;
          t.needsUpdate = true;
          return t;
        };
        return { map: makeTex(albedo), normalMap: makeTex(normal), roughnessMap: makeTex(rough) };
      };

      const stonePBR = createStoneBallPBR();

      // Pure Real-World Rolling Granite Stone Ball (No cartoon rings or halos!)
      const ballGroup = new THREE.Group();
      const ballMesh = new THREE.Mesh(
        new THREE.SphereGeometry(BALL_R, 32, 26),
        new THREE.MeshStandardMaterial({
          map: stonePBR.map,
          normalMap: stonePBR.normalMap,
          normalScale: new THREE.Vector2(1.35, 1.35),
          roughnessMap: stonePBR.roughnessMap,
          roughness: 0.88,
          metalness: 0.04,
        })
      );
      ballGroup.add(ballMesh);
      ballGroup.position.set(0, BALL_R, 0);
      scene.add(ballGroup);

      const shadowMesh = new THREE.Mesh(
        new THREE.CircleGeometry(BALL_R * 1.05, 20),
        new THREE.MeshBasicMaterial({
          color: 0x020617,
          transparent: true,
          opacity: 0.42,
        })
      );
      shadowMesh.rotation.x = -Math.PI / 2;
      shadowMesh.position.set(0, 0.02, 0);
      scene.add(shadowMesh);

      // Realistic Concrete Jersey Barriers & Police Roadblocks (Zero GC leak on infinite run)
      const highStripeMat = new THREE.MeshStandardMaterial({
        map: redWhiteHazardTex,
        emissive: 0x280505,
        emissiveIntensity: 0.3,
        roughness: 0.45,
        metalness: 0.1,
      });
      const beaconAmberMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
      const beaconRedMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      const beaconBlueMat = new THREE.MeshBasicMaterial({ color: 0x3b82f6 });

      // Stepped Jersey Barrier Geometries
      const baseFootGeo = new THREE.BoxGeometry(1.54, 0.24, 0.92);
      const lowBodyGeo = new THREE.BoxGeometry(1.44, 0.52, 0.66);
      const lowTopGeo = new THREE.BoxGeometry(1.38, 0.22, 0.44);
      const lowStripeGeo = new THREE.BoxGeometry(1.46, 0.2, 0.48);

      const highBodyGeo = new THREE.BoxGeometry(1.44, 1.32, 0.64);
      const highTopGeo = new THREE.BoxGeometry(1.38, 0.32, 0.44);
      const highStripeGeo = new THREE.BoxGeometry(1.46, 0.28, 0.68);
      const beaconGeo = new THREE.CylinderGeometry(0.08, 0.09, 0.14, 10);

      // Procedural Minted Gold Bullion Coin Face (Albedo + Normal Relief Map)
      const createCoinPBRMaps = () => {
        const s = 64;
        const height = new Float32Array(s * s);
        const albedo = new Uint8Array(s * s * 4);
        const normal = new Uint8Array(s * s * 4);

        for (let y = 0; y < s; y++) {
          for (let x = 0; x < s; x++) {
            const dx = (x / (s - 1)) * 2 - 1;
            const dy = (y / (s - 1)) * 2 - 1;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const angle = Math.atan2(dy, dx);
            // Outer milled rim + recessed coin field + embossed star relief
            const outerRim = dist > 0.78 && dist < 0.96 ? 0.9 : 0;
            const innerRing = Math.abs(dist - 0.68) < 0.04 ? 0.72 : 0;
            const starLim = 0.26 + 0.2 * Math.cos(5 * (angle - Math.PI / 2));
            const star = dist < starLim ? 0.95 : 0;
            const brush = Math.sin(angle * 48) * 0.04;
            height[y * s + x] = Math.max(0.15, Math.max(outerRim, innerRing, star) + brush);
          }
        }

        for (let y = 0; y < s; y++) {
          for (let x = 0; x < s; x++) {
            const idx = (y * s + x) * 4;
            const h = height[y * s + x];
            // Rich 24k minted gold albedo with recessed darker antique patina
            albedo[idx] = Math.round(205 + h * 50);
            albedo[idx + 1] = Math.round(150 + h * 72);
            albedo[idx + 2] = Math.round(22 + h * 58);
            albedo[idx + 3] = 255;

            const hL = height[y * s + ((x - 1 + s) % s)];
            const hR = height[y * s + ((x + 1) % s)];
            const hD = height[((y - 1 + s) % s) * s + x];
            const hU = height[((y + 1) % s) * s + x];
            let nx = (hL - hR) * 3.0;
            let ny = (hD - hU) * 3.0;
            let nz = 1.0;
            const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
            normal[idx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
            normal[idx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
            normal[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
            normal[idx + 3] = 255;
          }
        }

        const makeTex = (buf: Uint8Array) => {
          const t = new THREE.DataTexture(buf, s, s, THREE.RGBAFormat);
          t.needsUpdate = true;
          return t;
        };
        return { map: makeTex(albedo), normalMap: makeTex(normal) };
      };

      const coinPBR = createCoinPBRMaps();
      const coinRimGeo = new THREE.TorusGeometry(0.31, 0.022, 10, 32);
      const coinRimMat = new THREE.MeshStandardMaterial({
        color: 0xfde047,
        emissive: 0x451a03,
        emissiveIntensity: 0.18,
        roughness: 0.18,
        metalness: 0.96,
      });
      const coinFaceGeo = new THREE.CylinderGeometry(0.31, 0.31, 0.052, 32);
      const coinFaceMat = new THREE.MeshStandardMaterial({
        map: coinPBR.map,
        normalMap: coinPBR.normalMap,
        normalScale: new THREE.Vector2(1.4, 1.4),
        emissive: 0x3b1d04,
        emissiveIntensity: 0.14,
        roughness: 0.24,
        metalness: 0.9,
      });

      // Pre-allocated Object Pools (Zero scene.add/remove during gameplay = zero GC lag)
      type PooledObs = { group: THREE.Group; w: number; h: number; inUse: boolean };
      type PooledCoin = {
        group: THREE.Group;
        phase: number;
        baseY: number;
        collected: boolean;
        popTimer: number;
        inUse: boolean;
      };

      const obsLowPool: PooledObs[] = [];
      const obsHighPool: PooledObs[] = [];
      const coinPool: PooledCoin[] = [];

      // Pre-allocated concrete crack rubble chunks (burst outward when ball smashes a roadblock!)
      type RubblePiece = {
        mesh: THREE.Mesh;
        vx: number;
        vy: number;
        vz: number;
        rx: number;
        ry: number;
        active: boolean;
      };
      const rubbleGeo = new THREE.BoxGeometry(0.24, 0.2, 0.22);
      const rubblePool: RubblePiece[] = [];
      for (let i = 0; i < 18; i++) {
        const rm = new THREE.Mesh(rubbleGeo, i % 3 === 0 ? concreteBaseMat : concreteMat);
        rm.visible = false;
        scene.add(rm);
        rubblePool.push({ mesh: rm, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, active: false });
      }
      let crashTimer = 0; // >0 while watching the concrete wall crack & shatter before Game Over
      let crashShake = 0;
      let pendingGameOver: { finalScore: number; earnedCoins: number; dist: number } | null = null;

      for (let i = 0; i < 16; i++) {
        const g = new THREE.Group();
        // Low Jumpable Concrete Jersey Barrier with Yellow/Black Hazard Stripes
        const foot = new THREE.Mesh(baseFootGeo, concreteBaseMat);
        foot.position.y = 0.12;
        const body = new THREE.Mesh(lowBodyGeo, concreteMat);
        body.position.y = 0.48;
        const top = new THREE.Mesh(lowTopGeo, concreteMat);
        top.position.y = 0.82;
        const stripe = new THREE.Mesh(lowStripeGeo, lowStripeMat);
        stripe.position.y = 0.8;
        const bL = new THREE.Mesh(beaconGeo, beaconAmberMat);
        bL.position.set(-0.56, 0.99, 0);
        const bR = new THREE.Mesh(beaconGeo, beaconAmberMat);
        bR.position.set(0.56, 0.99, 0);
        g.add(foot, body, top, stripe, bL, bR);
        g.visible = false;
        scene.add(g);
        obsLowPool.push({ group: g, w: 1.46, h: 0.95, inUse: false });
      }
      for (let i = 0; i < 10; i++) {
        const g = new THREE.Group();
        // Tall Police / Forces Concrete Roadblock with Red/White Stripes & Red/Blue Beacons
        const foot = new THREE.Mesh(baseFootGeo, concreteBaseMat);
        foot.position.y = 0.12;
        const body = new THREE.Mesh(highBodyGeo, concreteMat);
        body.position.y = 0.88;
        const top = new THREE.Mesh(highTopGeo, concreteMat);
        top.position.y = 1.66;
        const stripeMid = new THREE.Mesh(highStripeGeo, highStripeMat);
        stripeMid.position.y = 1.15;
        const bL = new THREE.Mesh(beaconGeo, beaconRedMat);
        bL.position.set(-0.56, 1.88, 0);
        const bR = new THREE.Mesh(beaconGeo, beaconBlueMat);
        bR.position.set(0.56, 1.88, 0);
        g.add(foot, body, top, stripeMid, bL, bR);
        g.visible = false;
        scene.add(g);
        obsHighPool.push({ group: g, w: 1.46, h: 1.85, inUse: false });
      }
      for (let i = 0; i < 14; i++) {
        const cg = new THREE.Group();
        const rim = new THREE.Mesh(coinRimGeo, coinRimMat);
        const face = new THREE.Mesh(coinFaceGeo, coinFaceMat);
        face.rotation.x = Math.PI / 2;
        cg.add(rim, face);
        cg.visible = false;
        scene.add(cg);
        coinPool.push({
          group: cg,
          phase: 0,
          baseY: 0.65,
          collected: false,
          popTimer: 0,
          inUse: false,
        });
      }

      let nextWaveZ = -26;

      const spawnWave = (wz: number) => {
        const lanes = [0, 1, 2];
        const count = Math.random() < 0.48 ? 2 : 1;
        const chosen: number[] = [];
        for (let i = 0; i < count; i++) {
          const pick = Math.floor(Math.random() * lanes.length);
          chosen.push(lanes.splice(pick, 1)[0]);
        }

        chosen.forEach((laneIdx) => {
          const isTall = Math.random() < 0.35;
          const pool = isTall ? obsHighPool : obsLowPool;
          const item = pool.find((p) => !p.inUse);
          if (item) {
            item.inUse = true;
            item.group.position.set(LANE_X[laneIdx], 0, wz);
            item.group.visible = true;
          }
        });

        const openLane = lanes[0] ?? chosen[0];
        const coinY = lanes.length > 0 ? 0.65 : 1.55;
        const coin = coinPool.find((c) => !c.inUse);
        if (coin) {
          coin.inUse = true;
          coin.collected = false;
          coin.popTimer = 0;
          coin.baseY = coinY;
          coin.phase = Math.abs(wz) * 0.3;
          coin.group.scale.set(1, 1, 1);
          coin.group.position.set(LANE_X[openLane], coinY, wz);
          coin.group.visible = true;
        }
      };

      for (let i = 0; i < 6; i++) {
        spawnWave(nextWaveZ);
        nextWaveZ -= 18;
      }

      let lastFrameNow = 0;
      let elapsed = 0;
      let contextAlive = true;
      const allObsPools = [obsLowPool, obsHighPool];

      cleanupGlRef.current = () => {
        contextAlive = false;
        disposeThreeResources(scene, renderer, gl as unknown as WebGLRenderingContext);
      };

      const animate = (now: number) => {
        if (!contextAlive || !mountedRef.current) return;
        const dt =
          lastFrameNow === 0
            ? 1
            : Math.min(2.0, Math.max(0.4, (now - lastFrameNow) / 16.667));
        lastFrameNow = now;
        elapsed += 0.016 * dt;
        const t = elapsed;
        const s = simRef.current;

        // Animate scrolling wet-road sheen, endless ocean, & blinking Red/Yellow pillar beacons
        pbr.causticsMap.offset.y = -t * 0.22;
        pbr.causticsMap.offset.x = Math.sin(t * 0.55) * 0.08;
        oceanUniforms.uTime.value = t;
        oceanUniforms.uPlayerZ.value = s.z;
        oceanMesh.position.z = s.z - 65;

        // Sharp crisp highway LED double-strobe (ONLY the glass lens blinks ON/OFF cleanly!)
        const cycle = t % 1.2;
        const redOn = (cycle >= 0.0 && cycle < 0.12) || (cycle >= 0.22 && cycle < 0.34);
        const yellowOn = (cycle >= 0.6 && cycle < 0.72) || (cycle >= 0.82 && cycle < 0.94);

        pilRedLensMat.emissiveIntensity = redOn ? 4.8 : 0.08;
        pilRedLensMat.color.setHex(redOn ? 0xff3b3b : 0x450a0a);
        pilRedHaloMat.opacity = redOn ? 0.62 : 0.0;

        pilYellowLensMat.emissiveIntensity = yellowOn ? 4.8 : 0.08;
        pilYellowLensMat.color.setHex(yellowOn ? 0xfef08a : 0x422006);
        pilYellowHaloMat.opacity = yellowOn ? 0.62 : 0.0;

        if (s.playing) {
          // Faster continuous speed scaling with delta-time
          const dist = Math.abs(s.z);
          s.speed = Math.min(0.78, baseSpeedRef.current + dist * 0.00048);
          s.z -= s.speed * dt;

          const targetX = LANE_X[s.laneIdx];
          const dxLane = targetX - s.x;
          s.x += dxLane * Math.min(1, 0.34 * dt);
          s.steer = Math.abs(dxLane) > 0.05 ? Math.sign(dxLane) : 0;

          s.y += s.vy * dt;
          s.vy -= 0.017 * dt;
          if (s.y <= BALL_R) {
            if (s.vy < -0.09) {
              const impactStrength = Math.min(1, Math.abs(s.vy) / 0.36);
              playStoneThud(impactStrength);
              crashShake = Math.max(crashShake, impactStrength * 0.14);
            }
            s.y = BALL_R;
            s.vy = 0;
          }

          ballGroup.position.set(s.x, s.y, s.z);
          ballGroup.rotation.x -= s.speed * 1.9 * dt;
          ballGroup.rotation.z = -s.steer * 0.28;

          const shadowScale = Math.max(0.35, 1 - (s.y - BALL_R) * 0.35);
          shadowMesh.position.set(s.x, 0.02, s.z);
          shadowMesh.scale.set(shadowScale, shadowScale, 1);

          // Recycle track segments & side pillars infinitely
          for (const seg of trackSegments) {
            if (seg.position.z > s.z + SEG_LEN) {
              seg.position.z -= SEG_LEN * SEG_COUNT;
            }
          }
          for (const pil of pillars) {
            if (pil.position.z > s.z + 14) {
              pil.position.z -= 22 * 8;
            }
          }

          // Spawn new waves ahead
          while (nextWaveZ > s.z - 105) {
            spawnWave(nextWaveZ);
            const spacing = Math.max(13.5, 19.5 - (s.speed - 0.27) * 12);
            nextWaveZ -= spacing;
          }

          let crashed = false;
          for (const pool of allObsPools) {
            for (const om of pool) {
              if (!om.inUse) continue;
              if (om.group.position.z > s.z + 10) {
                om.inUse = false;
                om.group.visible = false;
                continue;
              }
              const halfW = om.w / 2 + BALL_R * 0.68;
              const halfD = 0.42 + BALL_R * 0.68;
              const inX = Math.abs(s.x - om.group.position.x) < halfW;
              const inZ = Math.abs(s.z - om.group.position.z) < halfD;
              const inY = s.y - BALL_R < om.h - 0.08;
              if (inX && inZ && inY) {
                s.playing = false;
                crashed = true;
                AudioService.playEffect('gameover');
                void AudioService.playHaptic('heavy');

                // Crack & shatter the struck concrete barrier + spawn flying concrete rubble!
                const cx = om.group.position.x;
                const cz = om.group.position.z;
                om.group.rotation.x = -0.22;
                om.group.rotation.z = (s.x >= cx ? -1 : 1) * 0.16;
                om.group.position.y = -0.1;

                for (const rb of rubblePool) {
                  rb.active = true;
                  rb.mesh.visible = true;
                  rb.mesh.position.set(
                    cx + (Math.random() - 0.5) * 1.1,
                    0.35 + Math.random() * (om.h * 0.75),
                    cz + (Math.random() - 0.5) * 0.35
                  );
                  const sc = 0.65 + Math.random() * 0.9;
                  rb.mesh.scale.set(sc, sc, sc);
                  rb.vx = (Math.random() - 0.5) * 0.32;
                  rb.vy = 0.14 + Math.random() * 0.24;
                  rb.vz = -0.12 - Math.random() * 0.32;
                  rb.rx = (Math.random() - 0.5) * 0.32;
                  rb.ry = (Math.random() - 0.5) * 0.32;
                }

                crashTimer = 0.85;
                crashShake = 0.42;
                const finalScore = s.score + Math.floor(dist);
                const earnedCoins = Math.max(2, s.coinsCollected * 2 + Math.floor(dist / 60));
                pendingGameOver = { finalScore, earnedCoins, dist };
                setScore(finalScore);
                break;
              }
            }
            if (crashed) break;
          }

          for (const cm of coinPool) {
            if (!cm.inUse) continue;
            if (cm.group.position.z > s.z + 10) {
              cm.inUse = false;
              cm.group.visible = false;
              continue;
            }
            if (cm.collected) {
              if (cm.popTimer > 0) {
                cm.popTimer -= 0.14 * dt;
                cm.group.position.y += 0.1 * dt;
                cm.group.rotation.y += 0.38 * dt;
                const sc = Math.max(0.01, cm.popTimer);
                cm.group.scale.set(sc, sc, sc);
                if (cm.popTimer <= 0.14) {
                  cm.group.visible = false;
                  cm.inUse = false;
                  cm.popTimer = 0;
                }
              }
              continue;
            }
            cm.group.rotation.y += 0.07 * dt;
            cm.group.position.y = cm.baseY + Math.sin(t * 3.8 + cm.phase) * 0.07;
            const dx = s.x - cm.group.position.x;
            const dz = s.z - cm.group.position.z;
            const dy = s.y - cm.group.position.y;
            if (dx * dx + dz * dz + dy * dy < 0.96) {
              cm.collected = true;
              cm.popTimer = 1;
              s.coinsCollected += 1;
              s.score += 20;
              setCoinsRun(s.coinsCollected);
              AudioService.playEffect('coin');
            }
          }

          const distInt = Math.floor(dist);
          const spdTenth = Math.round((s.speed / 0.27) * 10) / 10;
          const totalScore = s.score + distInt;
          if (distInt !== s.lastDistUi) {
            s.lastDistUi = distInt;
            setDistanceM(distInt);
          }
          if (spdTenth !== s.lastSpeedUi) {
            s.lastSpeedUi = spdTenth;
            setSpeedMult(spdTenth);
          }
          if (totalScore !== s.lastScoreUi) {
            s.lastScoreUi = totalScore;
            setScore(totalScore);
          }
        }

        // Animate shattered concrete rubble chunks & camera shake after smash
        if (crashTimer > 0) {
          crashTimer -= 0.016 * dt;
          crashShake = Math.max(0, crashShake * 0.88);
          for (const rb of rubblePool) {
            if (!rb.active) continue;
            rb.mesh.position.x += rb.vx * dt;
            rb.mesh.position.y += rb.vy * dt;
            rb.mesh.position.z += rb.vz * dt;
            rb.vy -= 0.016 * dt;
            if (rb.mesh.position.y < 0.08) {
              rb.mesh.position.y = 0.08;
              rb.vy *= -0.32;
              rb.vx *= 0.72;
              rb.vz *= 0.72;
            }
            rb.mesh.rotation.x += rb.rx * dt;
            rb.mesh.rotation.y += rb.ry * dt;
          }
          if (crashTimer <= 0 && pendingGameOver) {
            const pg = pendingGameOver;
            pendingGameOver = null;
            recordGameResult({
              gameId: 'ballRush',
              score: pg.finalScore,
              coinsEarned: pg.earnedCoins,
              won: pg.dist >= 180,
            });
            setOverlay({
              visible: true,
              mode: 'gameover',
              coinsEarned: pg.earnedCoins,
            });
          }
        }

        if (crashShake > 0.004) {
          crashShake *= 0.82;
        } else {
          crashShake = 0;
        }
        const shakeOffsetX = crashShake > 0 ? (Math.random() - 0.5) * crashShake : 0;
        const shakeOffsetY = crashShake > 0 ? (Math.random() - 0.5) * crashShake * 0.7 : 0;
        camera.position.set(s.x * 0.45 + shakeOffsetX, 3.25 + shakeOffsetY, s.z + 6.4);
        camera.lookAt(s.x * 0.3, 0.55, s.z - 9);

        renderer.render(scene, camera);
        if (!safeEndFrame(gl)) return;

        rafRef.current = requestAnimationFrame(animate);
      };

      rafRef.current = requestAnimationFrame(animate);
    },
    [recordGameResult, stopLoop]
  );

  const beginGesture = (x: number, y: number) => {
    const s = simRef.current;
    s.touchStartX = x;
    s.touchStartY = y;
    s.swipedThisTouch = false;
  };

  const moveGesture = (x: number, y: number) => {
    const s = simRef.current;
    if (!s.playing || s.swipedThisTouch) return;
    const dx = x - s.touchStartX;
    const dy = y - s.touchStartY;
    if (Math.abs(dx) >= 22 && Math.abs(dx) > Math.abs(dy)) {
      s.swipedThisTouch = true;
      shiftLane(dx < 0 ? -1 : 1);
    } else if (dy <= -22 && Math.abs(dy) > Math.abs(dx)) {
      s.swipedThisTouch = true;
      triggerJump();
    } else if (dy >= 22 && Math.abs(dy) > Math.abs(dx)) {
      s.swipedThisTouch = true;
      triggerFastDrop();
    }
  };

  const endGesture = () => {
    const s = simRef.current;
    if (!s.playing) return;
    if (!s.swipedThisTouch) {
      triggerJump();
    }
  };

  const viewportGestureProps =
    Platform.OS === 'web'
      ? {
          onPointerDown: (e: { clientX: number; clientY: number }) => {
            isPointerDownWebRef.current = true;
            beginGesture(e.clientX, e.clientY);
          },
          onPointerMove: (e: { clientX: number; clientY: number }) => {
            if (!isPointerDownWebRef.current) return;
            moveGesture(e.clientX, e.clientY);
          },
          onPointerUp: () => {
            if (!isPointerDownWebRef.current) return;
            isPointerDownWebRef.current = false;
            endGesture();
          },
        }
      : {
          onStartShouldSetResponder: () => true,
          onMoveShouldSetResponder: () => true,
          onResponderGrant: (e: GestureResponderEvent) =>
            beginGesture(e.nativeEvent.pageX, e.nativeEvent.pageY),
          onResponderMove: (e: GestureResponderEvent) =>
            moveGesture(e.nativeEvent.pageX, e.nativeEvent.pageY),
          onResponderRelease: endGesture,
        };

  return (
    <View style={styles.fullRoot}>
      {/* True Full-Screen Edge-to-Edge 3D Highway Viewport */}
      <View
        style={styles.glWrapFull}
        {...(viewportGestureProps as Record<string, unknown>)}
      >
        <GLView key={glKey} style={styles.glView} onContextCreate={onContextCreate} />
      </View>

      {/* Floating Transparent HUD Overlay */}
      <SafeAreaView pointerEvents="box-none" style={styles.overlaySafe}>
        <View pointerEvents="box-none">
          <GameHUD
            title="Ball Rush 3D"
            levelLabel={`INFINITE • ${speedMult.toFixed(1)}x`}
            score={score}
            accentColor={Colors.electricBlue}
            onPause={() => {
              simRef.current.playing = false;
              setOverlay({ visible: true, mode: 'paused' });
            }}
            onRestart={() => resetRun(false)}
          />

          {/* Compact Telemetry Bar tucked neatly under the top HUD */}
          <View pointerEvents="none" style={[styles.telemetryCard, Shadows.card]}>
            <View style={styles.metricChip}>
              <Text style={styles.metricLabel}>DIST</Text>
              <Text style={styles.metricVal}>{distanceM}m</Text>
            </View>
            <View style={styles.metricChip}>
              <Text style={styles.metricLabel}>SPEED</Text>
              <Text style={[styles.metricVal, { color: Colors.orange }]}>
                {speedMult.toFixed(1)}x
              </Text>
            </View>
            <Animated.View style={[styles.coinPill, coinPillAnimStyle]}>
              <RealisticCoinIcon size={18} />
              <Text style={styles.coinText}>{coinsRun}</Text>
            </Animated.View>
          </View>
        </View>

        <View pointerEvents="none" style={styles.bottomHintWrap}>
          <View style={styles.tapPromptPill}>
            <Ionicons name="swap-vertical" size={14} color={Colors.electricBlue} />
            <Text style={styles.tapPromptText}>
              Swipe ◀ ▶ Lanes • Swipe ▲ Jump • Swipe ▼ Drop!
            </Text>
          </View>
        </View>
      </SafeAreaView>

      <GameOverlayModal
        visible={overlay.visible}
        mode={overlay.mode}
        showDifficulty
        title={
          overlay.mode === 'intro'
            ? 'Ball Rush 3D — Infinite'
            : overlay.mode === 'paused'
              ? 'Game Paused'
              : 'Barrier Smashed!'
        }
        subtitle={
          overlay.mode === 'intro'
            ? 'Endless high-speed 3D highway rush! Swipe LEFT/RIGHT to switch lanes, swipe UP to jump, and swipe DOWN to drop fast!'
            : overlay.mode === 'paused'
              ? 'Ready to roll back onto the endless highway?'
              : `You smashed through at ${distanceM}m (${speedMult.toFixed(1)}x speed)!`
        }
        score={overlay.mode === 'gameover' ? score : undefined}
        coinsEarned={overlay.coinsEarned}
        primaryLabel={
          overlay.mode === 'intro'
            ? 'Start Endless Run'
            : overlay.mode === 'paused'
              ? 'Resume'
              : 'Run Again'
        }
        onPrimary={() => {
          if (overlay.mode === 'intro' || overlay.mode === 'paused') {
            setOverlay((o) => ({ ...o, visible: false }));
            simRef.current.playing = true;
          } else {
            resetRun(false);
          }
        }}
        secondaryLabel={overlay.mode === 'paused' ? 'Restart' : undefined}
        onSecondary={overlay.mode === 'paused' ? () => resetRun(false) : undefined}
        tertiaryLabel={overlay.mode !== 'intro' ? 'Back to Hub' : undefined}
        onTertiary={overlay.mode !== 'intro' ? () => router.back() : undefined}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  fullRoot: {
    flex: 1,
    backgroundColor: '#0B1220',
  },
  glWrapFull: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  overlaySafe: {
    flex: 1,
    justifyContent: 'space-between',
  },
  bottomHintWrap: {
    alignItems: 'center',
    paddingBottom: Spacing.md,
  },
  safeArea: { flex: 1 },
  telemetryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    marginHorizontal: Spacing.md,
    marginTop: 4,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  metricChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metricLabel: {
    ...Typography.badge,
    color: '#CBD5E1',
    fontSize: 10,
  },
  metricVal: {
    ...Typography.caption,
    color: '#38BDF8',
    fontWeight: '800',
    fontSize: 13,
  },
  coinPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFBEB',
    borderWidth: 1.5,
    borderColor: '#FDE68A',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  coinText: {
    ...Typography.caption,
    color: '#92400E',
    fontWeight: '800',
    fontSize: 13,
  },
  glWrap: {
    flex: 1,
    marginHorizontal: Spacing.xs,
    borderRadius: Radii.xl,
    overflow: 'hidden',
    borderWidth: 2.5,
    borderColor: '#38BDF8',
    backgroundColor: '#0F172A',
  },
  glView: {
    flex: 1,
  },
  tapPromptPill: {
    position: 'absolute',
    bottom: 12,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  tapPromptText: {
    ...Typography.caption,
    color: Colors.textPrimary,
    fontSize: 11,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    gap: Spacing.md,
  },
  steerBtn: {
    flex: 1,
    height: 48,
    borderRadius: Radii.lg,
    backgroundColor: Colors.surface,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  steerPressed: {
    transform: [{ scale: 0.96 }],
    backgroundColor: '#EFF6FF',
  },
  steerLabel: {
    ...Typography.badge,
    color: Colors.textPrimary,
    fontSize: 12,
  },
});
