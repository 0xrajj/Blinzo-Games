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
import * as THREE from 'three';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { AudioService } from '@/services/audio/audioService';
import { disposeThreeResources, safeEndFrame } from '@/utils/webglCleanup';
import { Radii, Spacing, Typography } from '@/theme';
import { createSkyTrackTextures, createSunlitSkyDome } from './textures';
import { buildSportsCar, buildStuntBike, VehicleRig, VehicleType } from './vehicles';

const TRACK_W = 10.6;
const TRACK_HALF_W = TRACK_W / 2;
const SEG_LEN = 32;
const SEG_COUNT = 8;
const LANE_X = [-3.05, 0, 3.05] as const;
const STAGE_DIST = 1000;
const CHECKPOINT_STEP = 250;
const GRAVITY = 28;
const BASE_SPEED = 29;
const MAX_SPEED = 66;
const BOOST_BONUS = 24;

type ObstacleKind = 'barrier' | 'movingBarrier';

interface StuntRamp {
  group: THREE.Group;
  x: number;
  z: number;
  w: number;
  len: number;
  h: number;
  launched: boolean;
  inUse: boolean;
}

interface BoostPad {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  w: number;
  len: number;
  hit: boolean;
  inUse: boolean;
}

interface TrackObstacle {
  group: THREE.Group;
  kind: ObstacleKind;
  baseX: number;
  x: number;
  z: number;
  w: number;
  h: number;
  phase: number;
  inUse: boolean;
}

interface SkyCoin {
  group: THREE.Group;
  x: number;
  baseY: number;
  z: number;
  phase: number;
  collected: boolean;
  pop: number;
  inUse: boolean;
}

interface SparkParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  active: boolean;
}

interface TrackArch {
  group: THREE.Group;
  z: number;
  isFinish: boolean;
  passed: boolean;
  inUse: boolean;
}

function playSynthCue(kind: 'boost' | 'launch' | 'land' | 'crash' | 'checkpoint') {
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
        if (kind === 'boost') {
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(160, now);
          osc.frequency.exponentialRampToValueAtTime(520, now + 0.24);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.11, now + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
        } else if (kind === 'launch') {
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(220, now);
          osc.frequency.exponentialRampToValueAtTime(660, now + 0.22);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.14, now + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
        } else if (kind === 'land') {
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(115, now);
          osc.frequency.exponentialRampToValueAtTime(36, now + 0.14);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.22, now + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        } else if (kind === 'checkpoint') {
          osc.type = 'sine';
          osc.frequency.setValueAtTime(523.25, now);
          osc.frequency.setValueAtTime(659.25, now + 0.07);
          osc.frequency.setValueAtTime(783.99, now + 0.14);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.16, now + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
        } else {
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(140, now);
          osc.frequency.exponentialRampToValueAtTime(32, now + 0.28);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.2, now + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
        }
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.36);
        return;
      }
    } catch {
      // Fallback to native AudioService
    }
  }
  if (kind === 'crash') {
    AudioService.playEffect('gameover');
    void AudioService.playHaptic('heavy');
  } else if (kind === 'checkpoint') {
    AudioService.playEffect('coin');
    void AudioService.playHaptic('success');
  } else if (kind === 'launch' || kind === 'boost') {
    AudioService.playEffect('jump');
    void AudioService.playHaptic('medium');
  } else {
    AudioService.playEffect('pop');
    void AudioService.playHaptic('light');
  }
}

export function SkyTrackGame() {
  const router = useRouter();
  const { recordGameResult, highScores, settings } = useBlinzo();
  const bestScore = highScores.skyTrack ?? 0;

  const [vehicleType, setVehicleType] = useState<VehicleType>('car');
  const [glKey, setGlKey] = useState(0);
  const [score, setScore] = useState(0);
  const [speedKmh, setSpeedKmh] = useState(0);
  const [distanceM, setDistanceM] = useState(0);
  const [stage, setStage] = useState(1);
  const [coinsRun, setCoinsRun] = useState(0);
  const [nitroPct, setNitroPct] = useState(100);
  const [stuntBanner, setStuntBanner] = useState<string | null>(null);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    isNewBest?: boolean;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const rafRef = useRef<number | null>(null);
  const cleanupGlRef = useRef<(() => void) | null>(null);
  const mountedRef = useRef(true);
  const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const vehicleTypeRef = useRef<VehicleType>('car');
  const steerInputRef = useRef<{ left: boolean; right: boolean; brake: boolean }>({
    left: false,
    right: false,
    brake: false,
  });

  const simRef = useRef({
    playing: false,
    crashed: false,
    wonStage: false,
    x: 0,
    vx: 0,
    y: 0,
    vy: 0,
    z: 0,
    speed: BASE_SPEED,
    score: 0,
    coins: 0,
    stage: 1,
    nextCheckpoint: CHECKPOINT_STEP,
    nitro: 100,
    boostTimer: 0,
    airTime: 0,
    flipAngle: 0,
    doingFlip: false,
    steerVisual: 0,
    camShake: 0,
    landingSquash: 0,
    lastUiScore: -1,
    lastUiDist: -1,
    lastUiSpeed: -1,
    lastUiNitro: -1,
    dragActive: false,
    dragLastX: 0,
    dragStartY: 0,
    dragJumpUsed: false,
  });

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

  const flashBanner = useCallback((text: string) => {
    setStuntBanner(text);
    if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = setTimeout(() => setStuntBanner(null), 1250);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopLoop();
      if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
    };
  }, [stopLoop]);

  const handleSelectVehicle = useCallback((v: VehicleType) => {
    vehicleTypeRef.current = v;
    setVehicleType(v);
    AudioService.playEffect('tap');
  }, []);

  const triggerNitroOrJump = useCallback(() => {
    const s = simRef.current;
    if (!s.playing || s.crashed) return;
    if (s.y > 0.2 && !s.doingFlip) {
      s.doingFlip = true;
      s.flipAngle = 0;
      playSynthCue('launch');
      flashBanner('STUNT FLIP!');
      return;
    }
    if (s.nitro >= 22 && s.boostTimer <= 0.15) {
      s.boostTimer = 1.65;
      s.nitro = Math.max(0, s.nitro - 28);
      playSynthCue('boost');
      flashBanner('NITRO BOOST!');
    } else if (s.y <= 0.08) {
      // Quick bunny-hop stunt jump on flat road
      s.vy = 11.2;
      playSynthCue('launch');
    }
  }, [flashBanner]);

  const startRace = useCallback(
    (nextStage?: number) => {
      const targetStage = nextStage ?? 1;
      simRef.current.playing = false;
      stopLoop();
      setScore(nextStage ? simRef.current.score : 0);
      setDistanceM(0);
      setSpeedKmh(0);
      setStage(targetStage);
      setCoinsRun(nextStage ? simRef.current.coins : 0);
      setNitroPct(100);
      setStuntBanner(null);
      simRef.current = {
        ...simRef.current,
        playing: true,
        crashed: false,
        wonStage: false,
        x: 0,
        vx: 0,
        y: 0,
        vy: 0,
        z: 0,
        speed: BASE_SPEED + (targetStage - 1) * 3.5,
        score: nextStage ? simRef.current.score : 0,
        coins: nextStage ? simRef.current.coins : 0,
        stage: targetStage,
        nextCheckpoint: CHECKPOINT_STEP,
        nitro: 100,
        boostTimer: 0,
        airTime: 0,
        flipAngle: 0,
        doingFlip: false,
        steerVisual: 0,
        camShake: 0,
        landingSquash: 0,
        lastUiScore: -1,
        lastUiDist: -1,
        lastUiSpeed: -1,
        lastUiNitro: -1,
      };
      setOverlay({ visible: false, mode: 'intro' });
      setGlKey((k) => k + 1);
      AudioService.playEffect('tap');
    },
    [stopLoop]
  );

  const handlePause = useCallback(() => {
    const s = simRef.current;
    if (!s.playing) return;
    s.playing = false;
    setOverlay({ visible: true, mode: 'paused' });
    AudioService.playEffect('tap');
  }, []);

  const handleResume = useCallback(() => {
    if (simRef.current.crashed || simRef.current.wonStage) return;
    simRef.current.playing = true;
    setOverlay({ visible: false, mode: 'paused' });
    AudioService.playEffect('tap');
  }, []);

  const handleBackgroundPause = useCallback(() => {
    if (simRef.current.playing) {
      simRef.current.playing = false;
      setOverlay({ visible: true, mode: 'paused' });
    }
  }, []);
  useAppStatePause(handleBackgroundPause, !overlay.visible);

  // Web keyboard controls (A/D, ArrowLeft/ArrowRight, W/ArrowUp/Space, S/ArrowDown)
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') steerInputRef.current.left = true;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') steerInputRef.current.right = true;
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') steerInputRef.current.brake = true;
      if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        triggerNitroOrJump();
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') steerInputRef.current.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') steerInputRef.current.right = false;
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') steerInputRef.current.brake = false;
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, [triggerNitroOrJump]);

  // Direct touch drag steering + swipe-up jump/nitro
  const onTouchStart = useCallback((e: GestureResponderEvent) => {
    simRef.current.dragActive = true;
    simRef.current.dragLastX = e.nativeEvent.pageX;
    simRef.current.dragStartY = e.nativeEvent.pageY;
    simRef.current.dragJumpUsed = false;
  }, []);

  const onTouchMove = useCallback(
    (e: GestureResponderEvent) => {
      const s = simRef.current;
      if (!s.dragActive || !s.playing) return;
      const dx = e.nativeEvent.pageX - s.dragLastX;
      s.dragLastX = e.nativeEvent.pageX;
      s.x = Math.max(-TRACK_HALF_W + 1.05, Math.min(TRACK_HALF_W - 1.05, s.x + dx * 0.036));
      s.steerVisual = THREE.MathUtils.clamp(dx * 0.14, -1, 1);

      const dy = s.dragStartY - e.nativeEvent.pageY;
      if (dy > 48 && !s.dragJumpUsed) {
        s.dragJumpUsed = true;
        triggerNitroOrJump();
      }
    },
    [triggerNitroOrJump]
  );

  const onTouchEnd = useCallback(() => {
    simRef.current.dragActive = false;
  }, []);

  const onContextCreate = useCallback(
    async (gl: ExpoWebGLRenderingContext) => {
      stopLoop();
      const gq = settings.graphicsQuality ?? 'balanced';
      const canvasStub = {
        width: gl.drawingBufferWidth,
        height: gl.drawingBufferHeight,
        style: {},
        addEventListener: () => {},
        removeEventListener: () => {},
        clientHeight: gl.drawingBufferHeight,
      } as unknown as HTMLCanvasElement;

      const renderer = new THREE.WebGLRenderer({
        context: gl as unknown as WebGLRenderingContext,
        canvas: canvasStub,
        antialias: Platform.OS === 'web' && gq === 'ultra_hd',
        powerPreference: 'high-performance',
        precision: 'mediump',
      });
      renderer.setPixelRatio(
        Platform.OS === 'android'
          ? gq === 'hd' ? 0.78 : 1.0
          : gq === 'hd' ? 0.78 : gq === 'ultra_hd' ? 1.1 : 0.96
      );
      renderer.setSize(gl.drawingBufferWidth, gl.drawingBufferHeight);
      renderer.setClearColor(0x6ec5ff, 1);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      // Enable real-time directional sunlight shadows!
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      const scene = new THREE.Scene();
      // Warm sunlit aerial perspective fog matching the horizon
      scene.fog = new THREE.FogExp2(0xc7e6fb, 0.0068);

      const camera = new THREE.PerspectiveCamera(
        64,
        gl.drawingBufferWidth / Math.max(1, gl.drawingBufferHeight),
        0.15,
        360
      );

      const textures = createSkyTrackTextures();

      // Generate real-time sky/sun/cloud reflections via PMREMGenerator so clearcoat paint,
      // carbon fiber, chrome forks, glass, and helmet visor gleam realistically!
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envRT = pmrem.fromEquirectangular(textures.envMapEquirect);
      scene.environment = envRT.texture;
      pmrem.dispose();

      // Sun direction (high forward-right so dramatic diagonal shadows stretch across the track!)
      const sunOffset = new THREE.Vector3(46, 52, -78);
      const sunDir = sunOffset.clone().normalize();

      // Atmospheric sunlit sky dome with Rayleigh gradient & Mie solar halo
      const skyDome = createSunlitSkyDome(sunDir);
      scene.add(skyDome);

      // Visible glowing Sun Disc + volumetric Corona Halo floating in the sky
      const sunGroup = new THREE.Group();
      const sunDisc = new THREE.Mesh(
        new THREE.SphereGeometry(7.2, 20, 14),
        new THREE.MeshBasicMaterial({ color: 0xfffde7, fog: false })
      );
      const sunHalo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: textures.sunGlow,
          color: 0xfff3c4,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
        })
      );
      sunHalo.scale.set(56, 56, 1);
      sunGroup.add(sunDisc, sunHalo);
      scene.add(sunGroup);

      // Sunlit Three-Point Atmospheric Lighting
      const hemi = new THREE.HemisphereLight(0x93d5ff, 0xf5d0a9, 0.92);
      scene.add(hemi);

      const sunLight = new THREE.DirectionalLight(0xfff4d6, 2.2);
      sunLight.castShadow = true;
      const shRes = gq === 'hd' ? 512 : 1024;
      sunLight.shadow.mapSize.set(shRes, shRes);
      sunLight.shadow.camera.near = 10;
      sunLight.shadow.camera.far = 170;
      sunLight.shadow.camera.left = -22;
      sunLight.shadow.camera.right = 22;
      sunLight.shadow.camera.top = 34;
      sunLight.shadow.camera.bottom = -28;
      sunLight.shadow.bias = -0.0005;
      sunLight.shadow.normalBias = 0.03;
      scene.add(sunLight);
      scene.add(sunLight.target);

      // Cool sky bounce fill from opposite rear corner so shadow sides stay rich, never flat black
      const skyFill = new THREE.DirectionalLight(0x7dd3fc, 0.55);
      skyFill.position.set(-20, 18, 22);
      scene.add(skyFill);

      // Build both hyper-real PBR vehicles and mount active selection
      const carRig = buildSportsCar(textures.vehiclePBR);
      const bikeRig = buildStuntBike(textures.vehiclePBR);
      let activeRig: VehicleRig = vehicleTypeRef.current === 'bike' ? bikeRig : carRig;
      scene.add(carRig.root);
      scene.add(bikeRig.root);
      carRig.root.visible = vehicleTypeRef.current === 'car';
      bikeRig.root.visible = vehicleTypeRef.current === 'bike';

      // Soft contact shadow directly underneath vehicle (enhances height perception during jumps!)
      const contactShadow = new THREE.Mesh(
        new THREE.PlaneGeometry(2.6, 4.4),
        new THREE.MeshBasicMaterial({
          map: textures.contactShadow,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
        })
      );
      contactShadow.rotation.x = -Math.PI / 2;
      contactShadow.position.y = 0.025;
      scene.add(contactShadow);

      // Modular Floating Sky Highway Track Segments
      const deckGeo = new THREE.BoxGeometry(TRACK_W, 0.75, SEG_LEN);
      const deckMat = new THREE.MeshStandardMaterial({
        map: textures.asphaltAlbedo,
        normalMap: textures.asphaltNormal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: textures.asphaltRoughness,
        roughness: 0.82,
        metalness: 0.08,
      });
      const steelMat = new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.32,
        metalness: 0.72,
      });
      const darkSteelMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.45,
        metalness: 0.65,
      });
      const goldAccentMat = new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        roughness: 0.25,
        metalness: 0.78,
      });

      const railGeo = new THREE.BoxGeometry(0.26, 0.62, SEG_LEN);
      const postGeo = new THREE.BoxGeometry(0.28, 0.95, 0.28);
      const beamGeo = new THREE.BoxGeometry(TRACK_W + 0.8, 0.6, 0.9);
      const pylonGeo = new THREE.BoxGeometry(0.85, 36, 0.85);

      const segments: THREE.Group[] = [];
      for (let i = 0; i < SEG_COUNT; i++) {
        const seg = new THREE.Group();
        const deck = new THREE.Mesh(deckGeo, deckMat);
        deck.position.y = -0.375;
        deck.receiveShadow = true;
        deck.castShadow = false;
        seg.add(deck);

        // Guardrails on both sides
        const lRail = new THREE.Mesh(railGeo, steelMat);
        lRail.position.set(-TRACK_HALF_W + 0.13, 0.56, 0);
        lRail.castShadow = true;
        lRail.receiveShadow = true;
        const rRail = new THREE.Mesh(railGeo, steelMat);
        rRail.position.set(TRACK_HALF_W - 0.13, 0.56, 0);
        rRail.castShadow = true;
        rRail.receiveShadow = true;
        seg.add(lRail, rRail);

        // Support posts every 8m
        for (let pz = -SEG_LEN / 2 + 4; pz < SEG_LEN / 2; pz += 8) {
          const lp = new THREE.Mesh(postGeo, darkSteelMat);
          lp.position.set(-TRACK_HALF_W + 0.12, 0.42, pz);
          lp.castShadow = true;
          const rp = new THREE.Mesh(postGeo, darkSteelMat);
          rp.position.set(TRACK_HALF_W - 0.12, 0.42, pz);
          rp.castShadow = true;
          seg.add(lp, rp);
        }

        // Cross-beam & sky support pylons descending into clouds
        const beam = new THREE.Mesh(beamGeo, darkSteelMat);
        beam.position.set(0, -1.02, 0);
        seg.add(beam);
        const lPylon = new THREE.Mesh(pylonGeo, steelMat);
        lPylon.position.set(-TRACK_HALF_W + 0.9, -19.1, 0);
        const rPylon = new THREE.Mesh(pylonGeo, steelMat);
        rPylon.position.set(TRACK_HALF_W - 0.9, -19.1, 0);
        seg.add(lPylon, rPylon);

        seg.position.z = -i * SEG_LEN;
        scene.add(seg);
        segments.push(seg);
      }

      // Sculptural Sunlit 3D Cloud Clusters below & beside the sky track
      const cloudMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.95,
        metalness: 0.0,
        emissive: 0xe0f2fe,
        emissiveIntensity: 0.18,
      });
      const puffGeo = new THREE.SphereGeometry(1, 9, 7);
      const clouds: THREE.Group[] = [];
      for (let i = 0; i < 20; i++) {
        const cg = new THREE.Group();
        const puffs = 3 + (i % 3);
        for (let p = 0; p < puffs; p++) {
          const pm = new THREE.Mesh(puffGeo, cloudMat);
          const sx = 5.5 + (p === 1 ? 3.5 : Math.random() * 2.5);
          const sy = 2.2 + Math.random() * 1.6;
          const sz = 4.2 + Math.random() * 2.4;
          pm.scale.set(sx, sy, sz);
          pm.position.set((p - puffs / 2) * 5.2, Math.random() * 1.2, (Math.random() - 0.5) * 3.2);
          cg.add(pm);
        }
        const side = i % 2 === 0 ? -1 : 1;
        cg.position.set(
          side * (16 + Math.random() * 34),
          -14 - Math.random() * 14 + (i % 5 === 0 ? 28 : 0),
          -i * 15
        );
        scene.add(cg);
        clouds.push(cg);
      }

      // Distant floating Sky Towers / Islands for dramatic sense of altitude & speed
      const towerMat = new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        roughness: 0.65,
        metalness: 0.25,
      });
      const skyTowers: THREE.Group[] = [];
      for (let i = 0; i < 10; i++) {
        const tg = new THREE.Group();
        const h = 28 + Math.random() * 44;
        const body = new THREE.Mesh(new THREE.BoxGeometry(5.5, h, 5.5), towerMat);
        body.position.y = -h / 2 + 12;
        const cap = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.9, 6.4), goldAccentMat);
        cap.position.y = 12.4;
        tg.add(body, cap);
        const side = i % 2 === 0 ? -1 : 1;
        tg.position.set(side * (24 + Math.random() * 22), -6 + Math.random() * 10, -i * 28 - 20);
        scene.add(tg);
        skyTowers.push(tg);
      }

      // Pooled Stunt Jump Ramps
      const rampMat = new THREE.MeshStandardMaterial({
        map: textures.rampChevron,
        roughness: 0.45,
        metalness: 0.25,
        emissive: 0x431407,
        emissiveIntensity: 0.22,
      });
      const rampPool: StuntRamp[] = [];
      for (let i = 0; i < 8; i++) {
        const rg = new THREE.Group();
        const w = 3.1;
        const len = 8.4;
        const h = 1.9;
        // Wedge profile using extruded triangle
        const shape = new THREE.Shape();
        shape.moveTo(0, 0);
        shape.lineTo(len, 0);
        shape.lineTo(len, h);
        shape.closePath();
        const geo = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
        geo.rotateY(Math.PI / 2);
        geo.translate(-w / 2, 0, len / 2);
        const mesh = new THREE.Mesh(geo, rampMat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        rg.add(mesh);

        // Glowing side trim rails so ramps pop unmistakably from afar
        const trimGeo = new THREE.BoxGeometry(0.14, 0.16, Math.hypot(len, h));
        const trimMat = new THREE.MeshStandardMaterial({
          color: 0xfb923c,
          emissive: 0xf97316,
          emissiveIntensity: 0.9,
          roughness: 0.25,
        });
        const lTrim = new THREE.Mesh(trimGeo, trimMat);
        lTrim.position.set(-w / 2, h / 2 + 0.08, 0);
        lTrim.rotation.x = Math.atan2(h, len);
        const rTrim = new THREE.Mesh(trimGeo, trimMat);
        rTrim.position.set(w / 2, h / 2 + 0.08, 0);
        rTrim.rotation.x = Math.atan2(h, len);
        rg.add(lTrim, rTrim);

        rg.visible = false;
        scene.add(rg);
        rampPool.push({ group: rg, x: 0, z: 0, w, len, h, launched: false, inUse: false });
      }

      // Pooled Glowing Speed Boost Pads
      const boostMat = new THREE.MeshStandardMaterial({
        map: textures.boostPad,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.85,
        roughness: 0.22,
        metalness: 0.35,
      });
      const boostGeo = new THREE.PlaneGeometry(2.6, 5.8);
      boostGeo.rotateX(-Math.PI / 2);
      const boostPool: BoostPad[] = [];
      for (let i = 0; i < 8; i++) {
        const bm = new THREE.Mesh(boostGeo, boostMat);
        bm.position.y = 0.04;
        bm.visible = false;
        scene.add(bm);
        boostPool.push({ mesh: bm, x: 0, z: 0, w: 2.6, len: 5.8, hit: false, inUse: false });
      }

      // Pooled Striped Concrete Barriers
      const barrierMat = new THREE.MeshStandardMaterial({
        map: textures.concreteBarrier,
        roughness: 0.72,
        metalness: 0.1,
      });
      const obsPool: TrackObstacle[] = [];
      for (let i = 0; i < 16; i++) {
        const og = new THREE.Group();
        const w = 2.55;
        const h = 1.25;
        const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.82), barrierMat);
        body.position.y = h / 2;
        body.castShadow = true;
        body.receiveShadow = true;
        const topRail = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 0.14, 0.28), goldAccentMat);
        topRail.position.y = h + 0.07;
        topRail.castShadow = true;
        og.add(body, topRail);
        og.visible = false;
        scene.add(og);
        obsPool.push({
          group: og,
          kind: 'barrier',
          baseX: 0,
          x: 0,
          z: 0,
          w,
          h,
          phase: 0,
          inUse: false,
        });
      }

      // Pooled Spinning Gold Sky Coins / Rings
      const coinMat = new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xd97706,
        emissiveIntensity: 0.38,
        roughness: 0.16,
        metalness: 0.9,
      });
      const coinGeo = new THREE.TorusGeometry(0.46, 0.13, 8, 16);
      const coinPool: SkyCoin[] = [];
      for (let i = 0; i < 42; i++) {
        const cg = new THREE.Group();
        const ring = new THREE.Mesh(coinGeo, coinMat);
        ring.castShadow = true;
        cg.add(ring);
        cg.visible = false;
        scene.add(cg);
        coinPool.push({
          group: cg,
          x: 0,
          baseY: 1,
          z: 0,
          phase: Math.random() * Math.PI * 2,
          collected: false,
          pop: 0,
          inUse: false,
        });
      }

      // Pooled Checkpoint & Checkered Finish Arches
      const checkerMat = new THREE.MeshStandardMaterial({
        map: textures.finishChecker,
        roughness: 0.35,
        metalness: 0.15,
      });
      const archPool: TrackArch[] = [];
      for (let i = 0; i < 5; i++) {
        const ag = new THREE.Group();
        const pillarGeo = new THREE.BoxGeometry(0.65, 8.2, 0.65);
        const lp = new THREE.Mesh(pillarGeo, steelMat);
        lp.position.set(-TRACK_HALF_W + 0.1, 4.1, 0);
        lp.castShadow = true;
        const rp = new THREE.Mesh(pillarGeo, steelMat);
        rp.position.set(TRACK_HALF_W - 0.1, 4.1, 0);
        rp.castShadow = true;
        const banner = new THREE.Mesh(new THREE.BoxGeometry(TRACK_W + 0.6, 1.5, 0.45), checkerMat);
        banner.position.set(0, 7.6, 0);
        banner.castShadow = true;
        ag.add(lp, rp, banner);
        ag.visible = false;
        scene.add(ag);
        archPool.push({ group: ag, z: 0, isFinish: false, passed: false, inUse: false });
      }

      // Pooled Landing / Boost / Spark Particles
      const sparkGeo = new THREE.BoxGeometry(0.2, 0.2, 0.2);
      const sparkPool: SparkParticle[] = [];
      for (let i = 0; i < 28; i++) {
        const mat = new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0xfef08a : 0x38bdf8,
          transparent: true,
          opacity: 0.9,
        });
        const m = new THREE.Mesh(sparkGeo, mat);
        m.visible = false;
        scene.add(m);
        sparkPool.push({ mesh: m, vx: 0, vy: 0, vz: 0, life: 0, active: false });
      }

      const emitSparks = (x: number, y: number, z: number, count: number, colorHex: number) => {
        let emitted = 0;
        for (const p of sparkPool) {
          if (p.active) continue;
          p.active = true;
          p.life = 0.48 + Math.random() * 0.28;
          p.mesh.visible = true;
          p.mesh.position.set(x + (Math.random() - 0.5) * 0.8, y + Math.random() * 0.3, z);
          (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
          p.vx = (Math.random() - 0.5) * 8;
          p.vy = 2.5 + Math.random() * 6.5;
          p.vz = (Math.random() - 0.5) * 6 + 4;
          emitted++;
          if (emitted >= count) break;
        }
      };

      const spawnCoinArc = (x: number, startZ: number, peakH: number, count: number, spacing: number) => {
        let placed = 0;
        for (const c of coinPool) {
          if (c.inUse) continue;
          const t = count > 1 ? placed / (count - 1) : 0.5;
          c.inUse = true;
          c.collected = false;
          c.pop = 0;
          c.x = x;
          c.z = startZ - placed * spacing;
          c.baseY = 1.15 + Math.sin(t * Math.PI) * peakH;
          c.group.position.set(c.x, c.baseY, c.z);
          c.group.scale.set(1, 1, 1);
          c.group.visible = true;
          placed++;
          if (placed >= count) break;
        }
      };

      const spawnArch = (z: number, isFinish: boolean) => {
        const a = archPool.find((it) => !it.inUse);
        if (!a) return;
        a.inUse = true;
        a.z = z;
        a.isFinish = isFinish;
        a.passed = false;
        a.group.position.set(0, 0, z);
        a.group.visible = true;
      };

      // Procedural Stunt Pattern Generator
      let nextPatternZ = -42;
      let nextArchDist = CHECKPOINT_STEP;
      const spawnPattern = (z: number) => {
        const absDist = Math.abs(z);
        // Spawn Checkpoint & Finish Arches
        if (absDist >= nextArchDist && nextArchDist <= STAGE_DIST) {
          spawnArch(-nextArchDist, nextArchDist === STAGE_DIST);
          nextArchDist += CHECKPOINT_STEP;
        }
        if (absDist > STAGE_DIST - 12 && absDist < STAGE_DIST + 40) return;

        const r = Math.random();
        if (r < 0.36) {
          // Stunt Jump Ramp + Reward Coin Arc + Optional barrier behind it!
          const lane = Math.floor(Math.random() * 3);
          const ramp = rampPool.find((it) => !it.inUse);
          if (ramp) {
            ramp.inUse = true;
            ramp.launched = false;
            ramp.x = LANE_X[lane];
            ramp.z = z;
            ramp.group.position.set(ramp.x, 0, z);
            ramp.group.visible = true;
            spawnCoinArc(ramp.x, z - 8, 4.4, 5, 3.6);
          }
          // Barrier in another lane
          const other = (lane + 1 + Math.floor(Math.random() * 2)) % 3;
          const obs = obsPool.find((it) => !it.inUse);
          if (obs) {
            obs.inUse = true;
            obs.kind = 'barrier';
            obs.baseX = LANE_X[other];
            obs.x = obs.baseX;
            obs.z = z - 2;
            obs.phase = 0;
            obs.group.position.set(obs.x, 0, obs.z);
            obs.group.visible = true;
          }
        } else if (r < 0.62) {
          // Speed Boost Pad + Flat coin line
          const lane = Math.floor(Math.random() * 3);
          const pad = boostPool.find((it) => !it.inUse);
          if (pad) {
            pad.inUse = true;
            pad.hit = false;
            pad.x = LANE_X[lane];
            pad.z = z;
            pad.mesh.position.set(pad.x, 0.04, z);
            pad.mesh.visible = true;
          }
          spawnCoinArc(LANE_X[lane], z - 8, 0.15, 4, 3.2);
        } else if (r < 0.84) {
          // Double static barrier weave
          const openLane = Math.floor(Math.random() * 3);
          for (let l = 0; l < 3; l++) {
            if (l === openLane) continue;
            const obs = obsPool.find((it) => !it.inUse);
            if (!obs) break;
            obs.inUse = true;
            obs.kind = 'barrier';
            obs.baseX = LANE_X[l];
            obs.x = obs.baseX;
            obs.z = z;
            obs.phase = 0;
            obs.group.position.set(obs.x, 0, obs.z);
            obs.group.visible = true;
          }
          spawnCoinArc(LANE_X[openLane], z + 4, 0.1, 3, 3.2);
        } else {
          // Moving sweeping barrier (higher challenge!)
          const obs = obsPool.find((it) => !it.inUse);
          if (obs) {
            obs.inUse = true;
            obs.kind = 'movingBarrier';
            obs.baseX = 0;
            obs.x = 0;
            obs.z = z;
            obs.phase = Math.random() * Math.PI * 2;
            obs.group.position.set(0, 0, z);
            obs.group.visible = true;
          }
        }
      };

      // Pre-populate horizon
      while (nextPatternZ > -190) {
        spawnPattern(nextPatternZ);
        nextPatternZ -= 26 + Math.random() * 10;
      }

      let lastTime = performance.now();
      let elapsed = 0;
      let contextAlive = true;

      cleanupGlRef.current = () => {
        contextAlive = false;
        envRT.dispose();
        textures.dispose();
        disposeThreeResources(scene, renderer, gl as unknown as WebGLRenderingContext);
      };

      const tick = (now: number) => {
        if (!contextAlive || !mountedRef.current) return;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;
        elapsed += dt;

        const s = simRef.current;

        // Live swap Car / Bike while on Intro screen
        const wantBike = vehicleTypeRef.current === 'bike';
        if (wantBike && activeRig !== bikeRig) {
          carRig.root.visible = false;
          bikeRig.root.visible = true;
          activeRig = bikeRig;
        } else if (!wantBike && activeRig !== carRig) {
          bikeRig.root.visible = false;
          carRig.root.visible = true;
          activeRig = carRig;
        }

        // Scroll glowing boost chevron texture
        textures.boostPad.offset.y -= dt * 2.2;

        if (!s.playing && !s.crashed && !s.wonStage) {
          // Sunlit showroom 3/4 hero turntable behind the Intro card
          activeRig.root.position.set(0, 0, 0);
          activeRig.root.rotation.set(0, Math.sin(elapsed * 0.55) * 0.85 + 0.35, 0);
          activeRig.body.rotation.set(0, 0, 0);
          camera.position.set(Math.sin(elapsed * 0.35) * 1.4, 2.35, 6.2);
          camera.lookAt(0, 0.92, -0.5);
          sunGroup.position.copy(sunOffset);
          skyDome.position.set(0, 0, 0);
          sunLight.position.copy(sunOffset);
          sunLight.target.position.set(0, 0, -4);
        } else if (s.playing) {
          // Speed & Nitro Boost
          const stageBoost = (s.stage - 1) * 3.5;
          const targetBase = Math.min(MAX_SPEED, BASE_SPEED + stageBoost + Math.abs(s.z) * 0.018);
          const braking = steerInputRef.current.brake;
          if (s.boostTimer > 0) {
            s.boostTimer = Math.max(0, s.boostTimer - dt);
            s.speed = THREE.MathUtils.lerp(s.speed, targetBase + BOOST_BONUS, dt * 6);
          } else if (braking) {
            s.speed = THREE.MathUtils.lerp(s.speed, targetBase * 0.56, dt * 5);
          } else {
            s.speed = THREE.MathUtils.lerp(s.speed, targetBase, dt * 2.5);
          }
          s.nitro = Math.min(100, s.nitro + dt * 5.2);

          // Advance forward along -Z
          s.z -= s.speed * dt;
          const dist = Math.abs(s.z);

          // Lateral steering (button / keyboard input)
          let steerAxis = 0;
          if (steerInputRef.current.left) steerAxis -= 1;
          if (steerInputRef.current.right) steerAxis += 1;
          if (steerAxis !== 0) {
            const steerSpeed = vehicleTypeRef.current === 'bike' ? 14.5 : 12.2;
            s.x += steerAxis * steerSpeed * dt;
            s.steerVisual = THREE.MathUtils.lerp(s.steerVisual, steerAxis, dt * 11);
          } else if (!s.dragActive) {
            s.steerVisual = THREE.MathUtils.lerp(s.steerVisual, 0, dt * 9);
          }
          s.x = THREE.MathUtils.clamp(s.x, -TRACK_HALF_W + 1.05, TRACK_HALF_W - 1.05);

          // Check Stunt Ramps
          let onRampH = 0;
          for (const ramp of rampPool) {
            if (!ramp.inUse) continue;
            if (ramp.z > s.z + 18) {
              ramp.inUse = false;
              ramp.group.visible = false;
              continue;
            }
            const halfW = ramp.w / 2 + activeRig.halfWidth * 0.55;
            if (Math.abs(s.x - ramp.x) < halfW && s.z <= ramp.z + ramp.len / 2 && s.z >= ramp.z - ramp.len / 2) {
              const progress = THREE.MathUtils.clamp(
                (ramp.z + ramp.len / 2 - s.z) / ramp.len,
                0,
                1
              );
              const rampSurface = progress * ramp.h;
              onRampH = Math.max(onRampH, rampSurface);
              if (s.y <= rampSurface + 0.35 && progress > 0.84 && !ramp.launched) {
                ramp.launched = true;
                s.vy = 13.8 + Math.min(4.2, s.speed * 0.08);
                s.y = rampSurface + 0.05;
                s.nitro = Math.min(100, s.nitro + 12);
                emitSparks(s.x, s.y + 0.3, s.z, 10, 0xfb923c);
                playSynthCue('launch');
              }
            }
          }

          // Vertical jump & gravity physics
          const prevAir = s.y > onRampH + 0.12;
          s.vy -= GRAVITY * dt;
          s.y += s.vy * dt;
          if (s.y <= onRampH) {
            if (prevAir && s.airTime > 0.35) {
              const airPts = Math.round(s.airTime * 160);
              s.score += airPts;
              if (s.doingFlip) {
                s.score += 250;
                flashBanner(`STUNT FLIP! +${airPts + 250}`);
              } else {
                flashBanner(`AIR TIME! +${airPts}`);
              }
              s.camShake = 0.24;
              s.landingSquash = 0.16;
              emitSparks(s.x, onRampH + 0.15, s.z, 10, 0xfef08a);
              playSynthCue('land');
            }
            s.y = onRampH;
            s.vy = 0;
            s.airTime = 0;
            s.doingFlip = false;
            s.flipAngle = 0;
          } else {
            s.airTime += dt;
            if (s.doingFlip) {
              s.flipAngle += dt * 7.8;
              if (s.flipAngle >= Math.PI * 2) {
                s.flipAngle = 0;
                s.doingFlip = false;
              }
            }
          }

          // Boost Pads
          for (const pad of boostPool) {
            if (!pad.inUse) continue;
            if (pad.z > s.z + 16) {
              pad.inUse = false;
              pad.mesh.visible = false;
              continue;
            }
            if (
              !pad.hit &&
              s.y < 0.8 &&
              Math.abs(s.x - pad.x) < pad.w / 2 + activeRig.halfWidth * 0.5 &&
              Math.abs(s.z - pad.z) < pad.len / 2
            ) {
              pad.hit = true;
              s.boostTimer = 1.85;
              s.nitro = Math.min(100, s.nitro + 18);
              s.score += 100;
              emitSparks(s.x, 0.35, s.z, 12, 0x38bdf8);
              playSynthCue('boost');
              flashBanner('SPEED BOOST! +100');
            }
          }

          // Moving & Static Obstacles
          for (const obs of obsPool) {
            if (!obs.inUse) continue;
            if (obs.z > s.z + 16) {
              obs.inUse = false;
              obs.group.visible = false;
              continue;
            }
            if (obs.kind === 'movingBarrier') {
              obs.x = Math.sin(elapsed * 2.1 + obs.phase) * (TRACK_HALF_W - obs.w / 2 - 0.55);
              obs.group.position.x = obs.x;
            }
            const hitX = Math.abs(s.x - obs.x) < obs.w / 2 + activeRig.halfWidth * 0.62;
            const hitZ = Math.abs(s.z - obs.z) < 0.45 + activeRig.halfLength * 0.66;
            const hitY = s.y < obs.h - 0.14;
            if (hitX && hitZ && hitY) {
              s.playing = false;
              s.crashed = true;
              s.camShake = 0.5;
              emitSparks(s.x, s.y + 0.6, s.z, 22, 0xf97316);
              playSynthCue('crash');
              const finalScore = s.score + Math.floor(dist);
              const earnedCoins = Math.max(4, s.coins * 2 + Math.floor(dist / 50));
              const isBest = finalScore > bestScore;
              void recordGameResult({
                gameId: 'skyTrack',
                score: finalScore,
                coinsEarned: earnedCoins,
                won: false,
              });
              setScore(finalScore);
              setOverlay({
                visible: true,
                mode: 'gameover',
                isNewBest: isBest,
                coinsEarned: earnedCoins,
              });
              break;
            }
          }

          // Collectible Coins / Rings
          for (const c of coinPool) {
            if (!c.inUse) continue;
            if (c.z > s.z + 14) {
              c.inUse = false;
              c.group.visible = false;
              continue;
            }
            if (c.collected) {
              c.pop -= dt * 4.2;
              c.group.position.y += dt * 4;
              const sc = Math.max(0.01, c.pop);
              c.group.scale.set(sc, sc, sc);
              if (c.pop <= 0) {
                c.inUse = false;
                c.group.visible = false;
              }
              continue;
            }
            c.group.rotation.y += dt * 3.1;
            c.group.position.y = c.baseY + Math.sin(elapsed * 4 + c.phase) * 0.14;
            const dx = s.x - c.x;
            const dy = s.y + 0.85 - c.group.position.y;
            const dz = s.z - c.z;
            if (dx * dx + dy * dy + dz * dz < 2.95) {
              c.collected = true;
              c.pop = 1;
              s.coins += 1;
              s.score += 30;
              s.nitro = Math.min(100, s.nitro + 6);
              AudioService.playEffect('coin');
            }
          }

          // Checkpoint / Finish Arches
          for (const arch of archPool) {
            if (!arch.inUse) continue;
            if (!arch.passed && s.z <= arch.z) {
              arch.passed = true;
              if (arch.isFinish) {
                s.playing = false;
                s.wonStage = true;
                s.score += 1000;
                const finalScore = s.score + Math.floor(dist);
                const bonusCoins = 40 + s.stage * 10;
                const totalCoins = bonusCoins + s.coins * 2;
                const isBest = finalScore > bestScore;
                void recordGameResult({
                  gameId: 'skyTrack',
                  score: finalScore,
                  coinsEarned: totalCoins,
                  levelCompleted: s.stage,
                  won: true,
                });
                playSynthCue('checkpoint');
                flashBanner(`STAGE ${s.stage} COMPLETE!`);
                setScore(finalScore);
                setOverlay({
                  visible: true,
                  mode: 'victory',
                  isNewBest: isBest,
                  coinsEarned: totalCoins,
                });
              } else {
                s.score += 300;
                s.nitro = 100;
                s.nextCheckpoint += CHECKPOINT_STEP;
                playSynthCue('checkpoint');
                emitSparks(s.x, s.y + 1.5, s.z, 16, 0xfacc15);
                flashBanner('CHECKPOINT! +300');
              }
            }
            if (arch.z > s.z + 25) {
              arch.inUse = false;
              arch.group.visible = false;
            }
          }

          // Recycle floating track segments, clouds & towers endlessly
          for (const seg of segments) {
            if (seg.position.z > s.z + SEG_LEN) {
              seg.position.z -= SEG_LEN * SEG_COUNT;
            }
          }
          for (const cg of clouds) {
            cg.position.x += Math.sin(elapsed * 0.25 + cg.position.y) * dt * 0.4;
            if (cg.position.z > s.z + 40) {
              cg.position.z -= 300;
            }
          }
          for (const tg of skyTowers) {
            if (tg.position.z > s.z + 40) {
              tg.position.z -= 280;
            }
          }

          // Spawn upcoming patterns
          while (nextPatternZ > s.z - 190) {
            spawnPattern(nextPatternZ);
            nextPatternZ -= Math.max(21, 29 - (s.stage - 1) * 1.5 - dist * 0.004) + Math.random() * 8;
          }

          // Update Vehicle Transform, Lean, Spin & Nitro Flames
          s.landingSquash = THREE.MathUtils.lerp(s.landingSquash, 0, dt * 10);
          activeRig.root.position.set(s.x, s.y, s.z);
          activeRig.root.rotation.set(0, 0, 0);

          const isBike = vehicleTypeRef.current === 'bike';
          const leanAngle = -s.steerVisual * (isBike ? 0.48 : 0.12);
          const pitchAngle = s.doingFlip
            ? s.flipAngle
            : THREE.MathUtils.clamp(s.vy * 0.032, -0.3, 0.36);
          activeRig.body.rotation.set(pitchAngle, -s.steerVisual * 0.08, leanAngle);
          activeRig.body.position.y = -s.landingSquash;

          for (const w of activeRig.wheels) {
            w.rotation.x -= (s.speed * dt) / 0.4;
          }
          for (const p of activeRig.frontSteerPivots) {
            p.rotation.y = -s.steerVisual * 0.34;
          }
          const boostOn = s.boostTimer > 0;
          for (const f of activeRig.flames) {
            f.visible = boostOn;
            if (boostOn) {
              const pulse = 0.8 + Math.random() * 0.55;
              f.scale.set(1, 1, pulse);
            }
          }

          // Grounded contact shadow tracks height cleanly
          contactShadow.position.set(s.x, onRampH + 0.03, s.z);
          const hScale = THREE.MathUtils.clamp(1 - (s.y - onRampH) * 0.075, 0.35, 1);
          contactShadow.scale.set(isBike ? 0.62 * hScale : hScale, hScale, 1);
          (contactShadow.material as THREE.MeshBasicMaterial).opacity = 0.7 * hScale;

          // Keep Sun, Sky Dome & Shadow Camera locked relative to player
          skyDome.position.set(s.x, 0, s.z);
          sunGroup.position.set(s.x + sunOffset.x, sunOffset.y, s.z + sunOffset.z);
          sunLight.position.set(s.x + sunOffset.x, sunOffset.y, s.z + sunOffset.z);
          sunLight.target.position.set(s.x, 0, s.z - 10);

          // Dynamic Chase Camera with FOV kick on Nitro Boost
          const targetFov = boostOn ? 78 : 64 + Math.min(7, (s.speed - BASE_SPEED) * 0.16);
          if (Math.abs(camera.fov - targetFov) > 0.1) {
            camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, dt * 6);
            camera.updateProjectionMatrix();
          }
          s.camShake = Math.max(0, s.camShake - dt * 1.4);
          const shakeX = (Math.random() - 0.5) * s.camShake;
          const shakeY = (Math.random() - 0.5) * s.camShake;
          const camX = THREE.MathUtils.lerp(camera.position.x, s.x * 0.72, dt * 7);
          const camY = THREE.MathUtils.lerp(camera.position.y, 4.15 + s.y * 0.45, dt * 6);
          camera.position.set(camX + shakeX, camY + shakeY, s.z + 9.2);
          camera.lookAt(s.x * 0.85, 1.35 + s.y * 0.3, s.z - 14);

          // Throttled HUD updates
          const uiDist = Math.min(STAGE_DIST, Math.floor(dist));
          const uiSpeed = Math.round(s.speed * 4.1);
          const uiScore = s.score + uiDist;
          const uiNitro = Math.round(s.nitro);
          if (uiDist !== s.lastUiDist) {
            s.lastUiDist = uiDist;
            setDistanceM(uiDist);
          }
          if (uiSpeed !== s.lastUiSpeed) {
            s.lastUiSpeed = uiSpeed;
            setSpeedKmh(uiSpeed);
          }
          if (uiScore !== s.lastUiScore) {
            s.lastUiScore = uiScore;
            setScore(uiScore);
          }
          if (uiNitro !== s.lastUiNitro) {
            s.lastUiNitro = uiNitro;
            setNitroPct(uiNitro);
          }
          setCoinsRun(s.coins);
        }

        // Update particles
        for (const p of sparkPool) {
          if (!p.active) continue;
          p.life -= dt;
          if (p.life <= 0) {
            p.active = false;
            p.mesh.visible = false;
            continue;
          }
          p.vy -= 18 * dt;
          p.mesh.position.x += p.vx * dt;
          p.mesh.position.y += p.vy * dt;
          p.mesh.position.z += p.vz * dt;
          p.mesh.rotation.x += dt * 8;
          p.mesh.rotation.y += dt * 8;
          const sc = Math.max(0.01, p.life * 1.4);
          p.mesh.scale.set(sc, sc, sc);
        }

        try {
          renderer.render(scene, camera);
        } catch {
          contextAlive = false;
          return;
        }
        if (!safeEndFrame(gl)) {
          contextAlive = false;
          return;
        }
        if (contextAlive && mountedRef.current) {
          rafRef.current = requestAnimationFrame(tick);
        }
      };

      rafRef.current = requestAnimationFrame(tick);
    },
    [bestScore, flashBanner, recordGameResult, settings.graphicsQuality, stopLoop]
  );

  const progressPct = Math.min(100, (distanceM / STAGE_DIST) * 100);

  return (
    <View style={styles.root}>
      <View
        style={styles.glWrap}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
      >
        <GLView key={glKey} style={styles.glView} onContextCreate={onContextCreate} />
      </View>

      <SafeAreaView style={styles.hudOverlay} pointerEvents="box-none">
        {/* Top Sunlit Telemetry Bar */}
        <View style={styles.topRow}>
          <Pressable
            onPress={() => {
              stopLoop();
              router.back();
            }}
            style={styles.iconBtn}
          >
            <Ionicons name="chevron-back" size={22} color="#0F172A" />
          </Pressable>

          <View style={styles.statsCluster}>
            <View style={styles.statChip}>
              <Text style={styles.statLabel}>STG {stage}</Text>
              <Text style={styles.statValue}>{score}</Text>
            </View>
            <View style={styles.statChip}>
              <Ionicons name="speedometer" size={13} color="#0284C7" />
              <Text style={styles.speedValue}>{speedKmh} km/h</Text>
            </View>
            <View style={styles.coinChip}>
              <Ionicons name="star" size={13} color="#D97706" />
              <Text style={styles.coinText}>{coinsRun}</Text>
            </View>
          </View>

          <Pressable onPress={handlePause} style={styles.iconBtn}>
            <Ionicons name="pause" size={20} color="#0F172A" />
          </Pressable>
        </View>

        {/* Stage Distance Progress Bar */}
        {!overlay.visible && (
          <View style={styles.progressWrap}>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
            </View>
            <Text style={styles.progressLabel}>
              {distanceM}m / {STAGE_DIST}m
            </Text>
          </View>
        )}

        {/* Floating Stunt / Boost Banner */}
        {stuntBanner && !overlay.visible && (
          <View style={styles.bannerWrap} pointerEvents="none">
            <Text style={styles.bannerText}>{stuntBanner}</Text>
          </View>
        )}

        {/* Spacer */}
        <View style={{ flex: 1 }} pointerEvents="none" />

        {/* Live 3D Intro Overlay — keeps sunlit sky, sun, shadows & vehicle fully visible */}
        {overlay.visible && overlay.mode === 'intro' && (
          <View style={styles.introCard}>
            <Text style={styles.introTitle}>SKY TRACK 3D</Text>
            <Text style={styles.introSub}>
              Launch off sunlit sky ramps, pull mid-air flips & hit nitro pads!
            </Text>
            <View style={styles.pickerWrap}>
              <Pressable
                onPress={() => handleSelectVehicle('car')}
                style={[styles.vehicleBtn, vehicleType === 'car' && styles.vehicleBtnActive]}
              >
                <Ionicons
                  name="car-sport"
                  size={18}
                  color={vehicleType === 'car' ? '#FFFFFF' : '#0F172A'}
                />
                <Text
                  style={[styles.vehicleLabel, vehicleType === 'car' && styles.vehicleLabelActive]}
                >
                  GT CAR
                </Text>
              </Pressable>
              <Pressable
                onPress={() => handleSelectVehicle('bike')}
                style={[styles.vehicleBtn, vehicleType === 'bike' && styles.vehicleBtnActive]}
              >
                <Ionicons
                  name="bicycle"
                  size={18}
                  color={vehicleType === 'bike' ? '#FFFFFF' : '#0F172A'}
                />
                <Text
                  style={[styles.vehicleLabel, vehicleType === 'bike' && styles.vehicleLabelActive]}
                >
                  STUNT BIKE
                </Text>
              </Pressable>
            </View>
            <Pressable
              onPress={() => startRace(1)}
              style={({ pressed }) => [styles.raceBtn, pressed && styles.btnPressed]}
            >
              <Ionicons name="play" size={20} color="#0F172A" />
              <Text style={styles.raceBtnText}>RACE NOW</Text>
            </Pressable>
          </View>
        )}

        {/* Bottom Portrait Touch Controls */}
        {!overlay.visible && (
          <View style={styles.controlsRow}>
            <Pressable
              onPressIn={() => {
                steerInputRef.current.left = true;
              }}
              onPressOut={() => {
                steerInputRef.current.left = false;
              }}
              style={({ pressed }) => [styles.steerBtn, pressed && styles.btnPressed]}
            >
              <Ionicons name="chevron-back" size={28} color="#0F172A" />
            </Pressable>

            <Pressable
              onPress={triggerNitroOrJump}
              style={({ pressed }) => [
                styles.nitroBtn,
                nitroPct < 22 && styles.nitroBtnLow,
                pressed && styles.btnPressed,
              ]}
            >
              <Ionicons name="flame" size={20} color="#FFFFFF" />
              <Text style={styles.nitroLabel}>NITRO / FLIP</Text>
              <View style={styles.nitroBarBg}>
                <View style={[styles.nitroBarFill, { width: `${nitroPct}%` }]} />
              </View>
            </Pressable>

            <Pressable
              onPressIn={() => {
                steerInputRef.current.right = true;
              }}
              onPressOut={() => {
                steerInputRef.current.right = false;
              }}
              style={({ pressed }) => [styles.steerBtn, pressed && styles.btnPressed]}
            >
              <Ionicons name="chevron-forward" size={28} color="#0F172A" />
            </Pressable>
          </View>
        )}
      </SafeAreaView>

      <GameOverlayModal
        visible={overlay.visible && overlay.mode !== 'intro'}
        mode={overlay.mode}
        title={
          overlay.mode === 'victory'
            ? `Stage ${stage} Clear!`
            : overlay.mode === 'gameover'
            ? 'Crash Out!'
            : 'Sky Track 3D'
        }
        subtitle={
          overlay.mode === 'intro'
            ? 'Launch off sunlit sky ramps, pull mid-air flips, hit nitro pads & beat every stage!'
            : overlay.mode === 'victory'
            ? `Crossed ${STAGE_DIST}m on your ${vehicleType === 'bike' ? 'Stunt Bike' : 'GT Car'}!`
            : `Distance: ${distanceM}m • Stage ${stage}${overlay.isNewBest ? ' • NEW BEST!' : ''}`
        }
        score={score}
        coinsEarned={overlay.coinsEarned}
        stars={overlay.mode === 'victory' ? 3 : undefined}
        primaryLabel={
          overlay.mode === 'paused'
            ? 'Resume'
            : overlay.mode === 'victory'
            ? `Stage ${stage + 1}`
            : 'Race Now'
        }
        onPrimary={() => {
          if (overlay.mode === 'paused') {
            handleResume();
          } else if (overlay.mode === 'victory') {
            startRace(stage + 1);
          } else {
            startRace(1);
          }
        }}
        secondaryLabel={overlay.mode === 'intro' ? 'Back' : 'Restart'}
        onSecondary={() => {
          if (overlay.mode === 'intro') {
            stopLoop();
            router.back();
          } else {
            startRace(1);
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#6EC5FF',
  },
  glWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  glView: {
    flex: 1,
  },
  hudOverlay: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.sm,
    paddingBottom: Spacing.sm,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 4,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.88)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.95)',
  },
  statsCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.88)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  statLabel: {
    ...Typography.badge,
    fontSize: 10,
    color: '#475569',
  },
  statValue: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },
  speedValue: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '800',
    color: '#0284C7',
  },
  coinChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,251,235,0.92)',
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  coinText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '800',
    color: '#92400E',
  },
  progressWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
    paddingHorizontal: 8,
  },
  progressTrack: {
    flex: 1,
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(15,23,42,0.22)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: '#FACC15',
  },
  progressLabel: {
    ...Typography.badge,
    fontSize: 11,
    color: '#FFFFFF',
    textShadowColor: 'rgba(15,23,42,0.65)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  bannerWrap: {
    alignSelf: 'center',
    marginTop: 18,
    backgroundColor: 'rgba(245,158,11,0.94)',
    paddingHorizontal: 18,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    borderWidth: 2,
    borderColor: '#FEF08A',
  },
  bannerText: {
    ...Typography.badge,
    fontSize: 15,
    color: '#FFFFFF',
    letterSpacing: 0.6,
  },
  pickerWrap: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
    width: '100%',
    marginVertical: 12,
  },
  introCard: {
    marginHorizontal: 8,
    marginBottom: 8,
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderRadius: Radii.xl,
    backgroundColor: 'rgba(255,255,255,0.82)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.95)',
    alignItems: 'center',
  },
  introTitle: {
    ...Typography.badge,
    fontSize: 22,
    color: '#0F172A',
    letterSpacing: 1,
  },
  introSub: {
    ...Typography.caption,
    fontSize: 12,
    color: '#334155',
    textAlign: 'center',
    marginTop: 4,
  },
  raceBtn: {
    width: '100%',
    height: 50,
    borderRadius: Radii.pill,
    backgroundColor: '#FACC15',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  raceBtnText: {
    ...Typography.badge,
    fontSize: 15,
    color: '#0F172A',
    letterSpacing: 0.8,
  },
  vehicleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.9)',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: Radii.pill,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.95)',
  },
  vehicleBtnActive: {
    backgroundColor: '#0284C7',
    borderColor: '#FEF08A',
  },
  vehicleLabel: {
    ...Typography.badge,
    fontSize: 12,
    color: '#0F172A',
  },
  vehicleLabelActive: {
    color: '#FFFFFF',
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 4,
    paddingBottom: 4,
  },
  steerBtn: {
    width: 72,
    height: 62,
    borderRadius: Radii.xl,
    backgroundColor: 'rgba(255,255,255,0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.95)',
  },
  nitroBtn: {
    flex: 1,
    height: 62,
    borderRadius: Radii.xl,
    backgroundColor: '#F97316',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FEF08A',
    paddingHorizontal: 12,
  },
  nitroBtnLow: {
    backgroundColor: '#64748B',
    borderColor: '#CBD5E1',
  },
  nitroLabel: {
    ...Typography.badge,
    fontSize: 11,
    color: '#FFFFFF',
    marginTop: 1,
  },
  nitroBarBg: {
    width: '100%',
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(15,23,42,0.3)',
    marginTop: 4,
    overflow: 'hidden',
  },
  nitroBarFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: '#FEF08A',
  },
  btnPressed: {
    transform: [{ scale: 0.95 }],
    opacity: 0.92,
  },
});
