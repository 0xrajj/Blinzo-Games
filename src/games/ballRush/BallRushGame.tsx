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
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

const BALL_R = 0.45;
const TRACK_HALF_W = 2.65;
const LANE_X = [-1.8, 0, 1.8] as const;
const SEG_LEN = 30;
const SEG_COUNT = 6;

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
        antialias: gq === 'ultra_hd',
        powerPreference: 'high-performance',
        precision: 'mediump',
      });
      renderer.setPixelRatio(gq === 'hd' ? 0.72 : gq === 'ultra_hd' ? 1.1 : 0.92);
      renderer.setSize(gl.drawingBufferWidth, gl.drawingBufferHeight);
      renderer.setClearColor(0x0f172a, 1);

      const scene = new THREE.Scene();
      scene.fog = new THREE.Fog(0x0f172a, 35, 110);

      const camera = new THREE.PerspectiveCamera(
        64,
        gl.drawingBufferWidth / Math.max(1, gl.drawingBufferHeight),
        0.1,
        140
      );

      const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x0f172a, 1.0);
      scene.add(hemi);
      const dir = new THREE.DirectionalLight(0xffffff, 1.05);
      dir.position.set(8, 16, 12);
      scene.add(dir);
      const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.55);
      rimLight.position.set(-8, 10, -10);
      scene.add(rimLight);

      // Infinite Recycled Track Segments
      const trackSegments: THREE.Group[] = [];
      const deckGeo = new THREE.BoxGeometry(TRACK_HALF_W * 2, 0.4, SEG_LEN);
      const deckMat = new THREE.MeshPhongMaterial({ color: 0x1e293b, shininess: 40 });
      const railGeo = new THREE.BoxGeometry(0.18, 0.28, SEG_LEN);
      const railMat = new THREE.MeshPhongMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        shininess: 110,
      });
      const stripeGeo = new THREE.BoxGeometry(0.08, 0.02, SEG_LEN * 0.65);
      const stripeMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc });

      for (let i = 0; i < SEG_COUNT; i++) {
        const seg = new THREE.Group();
        const deck = new THREE.Mesh(deckGeo, deckMat);
        deck.position.y = -0.2;
        const rL = new THREE.Mesh(railGeo, railMat);
        rL.position.set(-TRACK_HALF_W - 0.09, 0.14, 0);
        const rR = new THREE.Mesh(railGeo, railMat);
        rR.position.set(TRACK_HALF_W + 0.09, 0.14, 0);
        const sL = new THREE.Mesh(stripeGeo, stripeMat);
        sL.position.set(-0.9, 0.015, 0);
        const sR = new THREE.Mesh(stripeGeo, stripeMat);
        sR.position.set(0.9, 0.015, 0);
        seg.add(deck, rL, rR, sL, sR);
        seg.position.set(0, 0, -i * SEG_LEN + 10);
        scene.add(seg);
        trackSegments.push(seg);
      }

      // Scenic 3D Side Pillars (UHD Depth & Speed Feel)
      const pillars: THREE.Group[] = [];
      const pilGeo = new THREE.BoxGeometry(0.42, 4.8, 0.42);
      const pilMat = new THREE.MeshPhongMaterial({
        color: 0x1e3a8a,
        emissive: 0x0f172a,
        shininess: 70,
      });
      const capGeo = new THREE.BoxGeometry(0.54, 0.28, 0.54);
      const capMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

      for (let i = 0; i < 8; i++) {
        const pair = new THREE.Group();
        const leftP = new THREE.Mesh(pilGeo, pilMat);
        leftP.position.set(-4.2, 2.0, 0);
        const leftC = new THREE.Mesh(capGeo, capMat);
        leftC.position.set(-4.2, 4.4, 0);
        const rightP = new THREE.Mesh(pilGeo, pilMat);
        rightP.position.set(4.2, 2.0, 0);
        const rightC = new THREE.Mesh(capGeo, capMat);
        rightC.position.set(4.2, 4.4, 0);
        pair.add(leftP, leftC, rightP, rightC);
        pair.position.set(0, 0, -i * 22);
        scene.add(pair);
        pillars.push(pair);
      }

      // Optimized Low-Poly 3D Ball
      const ballGroup = new THREE.Group();
      const ballMesh = new THREE.Mesh(
        new THREE.SphereGeometry(BALL_R, 20, 16),
        new THREE.MeshPhongMaterial({
          color: 0xff4757,
          specular: 0xffffff,
          shininess: 110,
        })
      );
      const stripeGeo3D = new THREE.TorusGeometry(BALL_R * 0.99, 0.055, 8, 20);
      const stripeMat3D = new THREE.MeshPhongMaterial({
        color: 0xfacc15,
        specular: 0xffffff,
        shininess: 100,
      });
      const ring1 = new THREE.Mesh(stripeGeo3D, stripeMat3D);
      ring1.rotation.y = Math.PI / 2;
      const ring2 = new THREE.Mesh(stripeGeo3D, stripeMat3D);
      ballGroup.add(ballMesh, ring1, ring2);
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

      // Shared Obstacle & Coin Geometries/Materials (Zero GC leak on infinite run)
      const obsLowGeo = new THREE.BoxGeometry(1.42, 0.95, 0.85);
      const obsHighGeo = new THREE.BoxGeometry(1.42, 1.85, 0.85);
      const obsCapGeo = new THREE.BoxGeometry(1.48, 0.14, 0.9);
      const obsMat = new THREE.MeshPhongMaterial({
        color: 0xef4444,
        specular: 0xffcccc,
        shininess: 85,
      });
      const obsCapMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });

      const coinRimGeo = new THREE.TorusGeometry(0.32, 0.055, 8, 16);
      const coinRimMat = new THREE.MeshPhongMaterial({
        color: 0xfde047,
        emissive: 0x422006,
        specular: 0xffffff,
        shininess: 130,
      });
      const coinFaceGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.065, 16);
      const coinFaceMat = new THREE.MeshPhongMaterial({
        color: 0xf59e0b,
        emissive: 0x3b1d04,
        specular: 0xfef08a,
        shininess: 100,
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

      for (let i = 0; i < 16; i++) {
        const g = new THREE.Group();
        const body = new THREE.Mesh(obsLowGeo, obsMat);
        body.position.y = 0.95 / 2;
        const cap = new THREE.Mesh(obsCapGeo, obsCapMat);
        cap.position.y = 0.95 - 0.05;
        g.add(body, cap);
        g.visible = false;
        scene.add(g);
        obsLowPool.push({ group: g, w: 1.42, h: 0.95, inUse: false });
      }
      for (let i = 0; i < 10; i++) {
        const g = new THREE.Group();
        const body = new THREE.Mesh(obsHighGeo, obsMat);
        body.position.y = 1.85 / 2;
        const cap = new THREE.Mesh(obsCapGeo, obsCapMat);
        cap.position.y = 1.85 - 0.05;
        g.add(body, cap);
        g.visible = false;
        scene.add(g);
        obsHighPool.push({ group: g, w: 1.42, h: 1.85, inUse: false });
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
      const allObsPools = [obsLowPool, obsHighPool];

      const animate = (now: number) => {
        const dt =
          lastFrameNow === 0
            ? 1
            : Math.min(2.0, Math.max(0.4, (now - lastFrameNow) / 16.667));
        lastFrameNow = now;
        elapsed += 0.016 * dt;
        const t = elapsed;
        const s = simRef.current;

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
                const finalScore = s.score + Math.floor(dist);
                const earnedCoins = Math.max(2, s.coinsCollected * 2 + Math.floor(dist / 60));
                setScore(finalScore);
                recordGameResult({
                  gameId: 'ballRush',
                  score: finalScore,
                  coinsEarned: earnedCoins,
                  won: dist >= 180,
                });
                setOverlay({
                  visible: true,
                  mode: 'gameover',
                  coinsEarned: earnedCoins,
                });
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

        camera.position.set(s.x * 0.45, 3.25, s.z + 6.4);
        camera.lookAt(s.x * 0.3, 0.55, s.z - 9);

        renderer.render(scene, camera);
        gl.endFrameEXP();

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
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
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

        {/* Telemetry Card: Distance, Speed & Realistic Coins */}
        <View style={[styles.telemetryCard, Shadows.card]}>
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
            <RealisticCoinIcon size={20} />
            <Text style={styles.coinText}>{coinsRun}</Text>
          </Animated.View>
        </View>

        {/* Full-Screen 3D Viewport */}
        <View
          style={[styles.glWrap, Shadows.floating]}
          {...(viewportGestureProps as Record<string, unknown>)}
        >
          <GLView key={glKey} style={styles.glView} onContextCreate={onContextCreate} />
          <View pointerEvents="none" style={styles.tapPromptPill}>
            <Ionicons name="swap-vertical" size={14} color={Colors.electricBlue} />
            <Text style={styles.tapPromptText}>
              Swipe ◀ ▶ Lanes • Swipe ▲ Jump • Swipe ▼ Drop!
            </Text>
          </View>
        </View>

        {/* Lane Shift Buttons */}
        <View style={styles.controlsRow}>
          <Pressable
            onPress={() => shiftLane(-1)}
            style={({ pressed }) => [
              styles.steerBtn,
              pressed && styles.steerPressed,
              Shadows.button,
            ]}
          >
            <Ionicons name="chevron-back" size={24} color={Colors.textPrimary} />
            <Text style={styles.steerLabel}>LEFT</Text>
          </Pressable>

          <Pressable
            onPress={() => shiftLane(1)}
            style={({ pressed }) => [
              styles.steerBtn,
              pressed && styles.steerPressed,
              Shadows.button,
            ]}
          >
            <Text style={styles.steerLabel}>RIGHT</Text>
            <Ionicons name="chevron-forward" size={24} color={Colors.textPrimary} />
          </Pressable>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          showDifficulty
          title={
            overlay.mode === 'intro'
              ? 'Ball Rush 3D — Infinite'
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : 'Crashed!'
          }
          subtitle={
            overlay.mode === 'intro'
              ? 'Endless high-speed 3D rush! Swipe LEFT/RIGHT to switch lanes, swipe UP to jump, and swipe DOWN to drop straight back onto the track!'
              : overlay.mode === 'paused'
                ? 'Ready to roll back onto the endless track?'
                : `You rushed ${distanceM}m at ${speedMult.toFixed(1)}x speed!`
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
      </SafeAreaView>
    </UniverseBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  telemetryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.surface,
    marginHorizontal: Spacing.lg,
    marginBottom: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderRadius: Radii.lg,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
  },
  metricChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metricLabel: {
    ...Typography.badge,
    color: Colors.textSecondary,
    fontSize: 10,
  },
  metricVal: {
    ...Typography.caption,
    color: Colors.electricBlue,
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
