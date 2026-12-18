import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  GestureResponderEvent,
  LayoutChangeEvent,
  Platform,
  StyleSheet,
  Text,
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
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Spacing, Typography } from '@/theme';

const TOP_R = 28;

export const SpinWar2PGame: React.FC = () => {
  const router = useRouter();
  const { recordGameResult, selectedPlayMode, selectedDifficulty } = useBlinzo();
  const isBotMode = selectedPlayMode === 'bot';

  const [size, setSize] = useState({ w: 360, h: 540 });
  const sizeRef = useRef({ w: 360, h: 540 });

  const [hp, setHp] = useState({ p1: 100, p2: 100 });
  const [clashSpark, setClashSpark] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });
  const [renderTops, setRenderTops] = useState({
    p1x: 180,
    p1y: 360,
    p1a: 0,
    p1Scale: 1,
    p2x: 180,
    p2y: 180,
    p2a: 0,
    p2Scale: 1,
  });
  const [showConfetti, setShowConfetti] = useState(false);

  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    title?: string;
    subtitle?: string;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const simRef = useRef({
    playing: false,
    p1x: 180,
    p1y: 360,
    p1vx: 0,
    p1vy: 0,
    p1a: 0,
    p1hp: 100,
    p1TargetX: null as number | null,
    p1TargetY: null as number | null,
    p2x: 180,
    p2y: 180,
    p2vx: 0,
    p2vy: 0,
    p2a: 0,
    p2hp: 100,
    p2TargetX: null as number | null,
    p2TargetY: null as number | null,
    fallingPlayer: null as 1 | 2 | null,
    fallProgress: 0,
    sparkTimer: 0,
    lastTime: 0,
  });

  const keysRef = useRef<Record<string, boolean>>({});
  const pointerDownRef = useRef(false);
  const rafRef = useRef<number | null>(null);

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

  const resetArena = useCallback((showIntro = false) => {
    const { w, h } = sizeRef.current;
    const cx = w / 2;
    const cy = h / 2;
    simRef.current = {
      playing: !showIntro,
      p1x: cx,
      p1y: cy + 85,
      p1vx: 1.8,
      p1vy: -1.5,
      p1a: 0,
      p1hp: 100,
      p1TargetX: null,
      p1TargetY: null,
      p2x: cx,
      p2y: cy - 85,
      p2vx: -1.8,
      p2vy: 1.5,
      p2a: 0,
      p2hp: 100,
      p2TargetX: null,
      p2TargetY: null,
      fallingPlayer: null,
      fallProgress: 0,
      sparkTimer: 0,
      lastTime: 0,
    };
    setHp({ p1: 100, p2: 100 });
    setClashSpark({ x: 0, y: 0, active: false });
    setShowConfetti(false);
    setRenderTops({
      p1x: cx,
      p1y: cy + 85,
      p1a: 0,
      p1Scale: 1,
      p2x: cx,
      p2y: cy - 85,
      p2a: 0,
      p2Scale: 1,
    });
    setOverlay({ visible: showIntro, mode: 'intro' });
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onDown = (e: KeyboardEvent) => {
      keysRef.current[e.key.toLowerCase()] = true;
    };
    const onUp = (e: KeyboardEvent) => {
      keysRef.current[e.key.toLowerCase()] = false;
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    const renderRealisticDisc = (
    x: number,
    y: number,
    deg: number,
    scale: number,
    gradId: string,
    accentHex: string
  ) => {
    const rOuter = (TOP_R - 1) * scale;
    const rMid = (TOP_R - 8) * scale;
    const rCore = 9 * scale;
    const spokeAngles = [0, 120, 240];

    return (
      <G>
        {/* 3D Elevation Drop Shadow */}
        <Circle
          cx={x + 4 * scale}
          cy={y + 7 * scale}
          r={rOuter + 2 * scale}
          fill="rgba(0, 0, 0, 0.42)"
        />
        {/* Rotating Metallic Saw-Tooth Attack Ring */}
        <Polygon
          points={bladeStarPoints(x, y, deg, scale)}
          fill="url(#metalRim)"
          stroke="#475569"
          strokeWidth={1.2 * scale}
        />
        {/* Brushed Steel Outer Bevel */}
        <Circle
          cx={x}
          cy={y}
          r={rOuter}
          fill="url(#metalRim)"
          stroke="#E2E8F0"
          strokeWidth={1.5 * scale}
        />
        {/* Recessed Colored Energy Body */}
        <Circle
          cx={x}
          cy={y}
          r={rMid}
          fill={`url(#${gradId})`}
          stroke="#0F172A"
          strokeWidth={1.8 * scale}
        />
        {/* Rotating Turbine Spokes */}
        {spokeAngles.map((offset) => {
          const rad = ((deg + offset) * Math.PI) / 180;
          return (
            <Line
              key={offset}
              x1={x}
              y1={y}
              x2={x + Math.cos(rad) * (rMid - 1.5 * scale)}
              y2={y + Math.sin(rad) * (rMid - 1.5 * scale)}
              stroke={accentHex}
              strokeWidth={3.2 * scale}
              strokeLinecap="round"
            />
          );
        })}
        {/* Central Chrome Cap */}
        <Circle
          cx={x}
          cy={y}
          r={rCore}
          fill="url(#chromeCap)"
          stroke="#334155"
          strokeWidth={1.4 * scale}
        />
        {/* Specular Glass Glint */}
        <Path
          d={`M ${x - rMid * 0.58} ${y - rMid * 0.36} A ${rMid * 0.7} ${rMid * 0.7} 0 0 1 ${x + rMid * 0.36} ${y - rMid * 0.58}`}
          fill="none"
          stroke="rgba(255, 255, 255, 0.75)"
          strokeWidth={2 * scale}
          strokeLinecap="round"
        />
      </G>
    );
  };

  return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, []);

  useEffect(() => {
    const tick = (now: number) => {
      const s = simRef.current;
      const { w, h } = sizeRef.current;
      const cx = w / 2;
      const cy = h / 2;
      const ringR = Math.min(w, h) * 0.44;

      if (s.playing) {
        if (s.lastTime === 0) s.lastTime = now;
        const dt = Math.min(0.05, (now - s.lastTime) / 1000);
        s.lastTime = now;
        const step = dt * 60;

        // If a player is falling off the table, play the fall animation before ending
        if (s.fallingPlayer !== null) {
          s.fallProgress += dt * 2.6;
          const sc = Math.max(0.1, 1 - s.fallProgress);
          setRenderTops({
            p1x: s.p1x,
            p1y: s.p1y,
            p1a: s.p1a,
            p1Scale: s.fallingPlayer === 1 ? sc : 1,
            p2x: s.p2x,
            p2y: s.p2y,
            p2a: s.p2a,
            p2Scale: s.fallingPlayer === 2 ? sc : 1,
          });
          if (s.fallProgress >= 1) {
            s.playing = false;
            const winner = s.fallingPlayer === 2 ? 1 : 2;
            const winnerLabel =
              winner === 1 ? 'Player 1' : isBotMode ? 'Blinzo Bot' : 'Player 2';
            if (winner === 1 || !isBotMode) {
              setShowConfetti(true);
              AudioService.playEffect('victory');
            } else {
              AudioService.playEffect('gameover');
            }
            recordGameResult({
              gameId: 'spinWar2p',
              score: winner === 1 ? 150 : 40,
              coinsEarned: winner === 1 ? 30 : 8,
              won: winner === 1 || !isBotMode,
            });
            setOverlay({
              visible: true,
              mode: winner === 1 || !isBotMode ? 'victory' : 'gameover',
              title: `${winnerLabel} Wins!`,
              subtitle: `Ring-Out Knockout! ${winnerLabel} knocked the rival off the table!`,
              coinsEarned: winner === 1 ? 30 : 8,
            });
          }
          rafRef.current = requestAnimationFrame(tick);
          return;
        }

        // Keyboard steering
        const keyAccel = 0.85 * step;
        if (keysRef.current['a']) s.p1vx -= keyAccel;
        if (keysRef.current['d']) s.p1vx += keyAccel;
        if (keysRef.current['w'] && isBotMode) s.p1vy -= keyAccel;
        if (keysRef.current['s']) s.p1vy += keyAccel;
        if (!isBotMode) {
          if (keysRef.current['arrowleft']) s.p2vx -= keyAccel;
          if (keysRef.current['arrowright']) s.p2vx += keyAccel;
          if (keysRef.current['arrowup']) s.p2vy -= keyAccel;
          if (keysRef.current['arrowdown']) s.p2vy += keyAccel;
        }

        // Direct, ultra-responsive finger tracking for P1
        if (s.p1TargetX !== null && s.p1TargetY !== null) {
          const dx1 = s.p1TargetX - s.p1x;
          const dy1 = s.p1TargetY - s.p1y;
          const d1 = Math.hypot(dx1, dy1);
          if (d1 > 4) {
            const pull = Math.min(1.65, d1 * 0.045) * step;
            s.p1vx += (dx1 / d1) * pull;
            s.p1vy += (dy1 / d1) * pull;
          }
        }

        // P2 finger tracking or smart Bot AI
        if (isBotMode) {
          const dxB = s.p1x - s.p2x;
          const dyB = s.p1y - s.p2y;
          const dB = Math.max(1, Math.hypot(dxB, dyB));
          const botDistFromCenter = Math.hypot(s.p2x - cx, s.p2y - cy);
          if (botDistFromCenter > ringR * 0.72) {
            // Recover toward center if near edge
            s.p2vx += ((cx - s.p2x) / Math.max(1, botDistFromCenter)) * 0.85 * step;
            s.p2vy += ((cy - s.p2y) / Math.max(1, botDistFromCenter)) * 0.85 * step;
          } else {
            const botAggro =
              selectedDifficulty === 'easy' ? 0.24 : selectedDifficulty === 'hard' ? 0.65 : 0.42;
            s.p2vx += (dxB / dB) * botAggro * step;
            s.p2vy += (dyB / dB) * botAggro * step;
          }
        } else if (s.p2TargetX !== null && s.p2TargetY !== null) {
          const dx2 = s.p2TargetX - s.p2x;
          const dy2 = s.p2TargetY - s.p2y;
          const d2 = Math.hypot(dx2, dy2);
          if (d2 > 4) {
            const pull = Math.min(1.65, d2 * 0.045) * step;
            s.p2vx += (dx2 / d2) * pull;
            s.p2vy += (dy2 / d2) * pull;
          }
        }

        // Gentle bowl center pull & crisp velocity damping
        s.p1vx += (cx - s.p1x) * 0.0028 * step;
        s.p1vy += (cy - s.p1y) * 0.0028 * step;
        s.p2vx += (cx - s.p2x) * 0.0028 * step;
        s.p2vy += (cy - s.p2y) * 0.0028 * step;

        const damp = Math.pow(0.955, step);
        s.p1vx *= damp;
        s.p1vy *= damp;
        s.p2vx *= damp;
        s.p2vy *= damp;

        // Clamp max velocity
        const clampVel = (vx: number, vy: number, maxV: number) => {
          const mag = Math.hypot(vx, vy);
          if (mag > maxV) return [(vx / mag) * maxV, (vy / mag) * maxV];
          return [vx, vy];
        };
        [s.p1vx, s.p1vy] = clampVel(s.p1vx, s.p1vy, 11.5);
        [s.p2vx, s.p2vy] = clampVel(s.p2vx, s.p2vy, 11.5);

        s.p1x += s.p1vx * step;
        s.p1y += s.p1vy * step;
        s.p2x += s.p2vx * step;
        s.p2y += s.p2vy * step;

        s.p1a = (s.p1a + 18 * step) % 360;
        s.p2a = (s.p2a - 18 * step) % 360;

        if (s.sparkTimer > 0) {
          s.sparkTimer -= dt;
          if (s.sparkTimer <= 0) setClashSpark((p) => ({ ...p, active: false }));
        }

        // Top-to-top clash!
        const dx = s.p2x - s.p1x;
        const dy = s.p2y - s.p1y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0 && dist < TOP_R * 2) {
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = TOP_R * 2 - dist;
          s.p1x -= nx * (overlap / 2);
          s.p1y -= ny * (overlap / 2);
          s.p2x += nx * (overlap / 2);
          s.p2y += ny * (overlap / 2);

          const p1Spd = Math.hypot(s.p1vx, s.p1vy);
          const p2Spd = Math.hypot(s.p2vx, s.p2vy);
          // Lower grip means stronger knockback toward the edge!
          const p1Knock = 5.2 + (100 - s.p1hp) * 0.045;
          const p2Knock = 5.2 + (100 - s.p2hp) * 0.045;

          s.p1vx -= nx * (p1Knock + p2Spd * 0.45);
          s.p1vy -= ny * (p1Knock + p2Spd * 0.45);
          s.p2vx += nx * (p2Knock + p1Spd * 0.45);
          s.p2vy += ny * (p2Knock + p1Spd * 0.45);

          s.p2hp = Math.max(10, s.p2hp - Math.round(5 + p1Spd * 1.1));
          s.p1hp = Math.max(10, s.p1hp - Math.round(5 + p2Spd * 1.1));
          setHp({ p1: s.p1hp, p2: s.p2hp });
          s.sparkTimer = 0.16;
          setClashSpark({
            x: (s.p1x + s.p2x) / 2,
            y: (s.p1y + s.p2y) / 2,
            active: true,
          });
          AudioService.playEffect('pop');
        }

        // Only end the match when a player actually falls off the circular table!
        const p1Out = Math.hypot(s.p1x - cx, s.p1y - cy) > ringR + 4;
        const p2Out = Math.hypot(s.p2x - cx, s.p2y - cy) > ringR + 4;

        if (p1Out || p2Out) {
          s.fallingPlayer = p2Out ? 2 : 1;
          s.fallProgress = 0;
          AudioService.playEffect('whoosh');
        }

        setRenderTops({
          p1x: s.p1x,
          p1y: s.p1y,
          p1a: s.p1a,
          p1Scale: 1,
          p2x: s.p2x,
          p2y: s.p2y,
          p2a: s.p2a,
          p2Scale: 1,
        });
      } else {
        s.lastTime = 0;
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return stopLoop;
  }, [isBotMode, recordGameResult, stopLoop]);

  const applyTouchTarget = (x: number, y: number, isInitialTap: boolean) => {
    const s = simRef.current;
    if (!s.playing) return;
    const { h } = sizeRef.current;

    if (isBotMode || y >= h / 2) {
      s.p1TargetX = x;
      s.p1TargetY = y;
      if (isInitialTap) {
        const dx = x - s.p1x;
        const dy = y - s.p1y;
        const d = Math.max(1, Math.hypot(dx, dy));
        s.p1vx += (dx / d) * 4.5;
        s.p1vy += (dy / d) * 4.5;
        AudioService.playEffect('whoosh');
      }
    } else {
      s.p2TargetX = x;
      s.p2TargetY = y;
      if (isInitialTap) {
        const dx = x - s.p2x;
        const dy = y - s.p2y;
        const d = Math.max(1, Math.hypot(dx, dy));
        s.p2vx += (dx / d) * 4.5;
        s.p2vy += (dy / d) * 4.5;
        AudioService.playEffect('whoosh');
      }
    }
  };

  const handleTouch = (e: GestureResponderEvent, isInitial: boolean) => {
    const touches = e.nativeEvent.touches?.length
      ? e.nativeEvent.touches
      : [e.nativeEvent];
    for (const t of touches) {
      applyTouchTarget(t.locationX, t.locationY, isInitial);
    }
  };

  const clearTargets = () => {
    simRef.current.p1TargetX = null;
    simRef.current.p1TargetY = null;
    simRef.current.p2TargetX = null;
    simRef.current.p2TargetY = null;
  };

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 120 && height > 240) {
      sizeRef.current = { w: width, h: height };
      setSize({ w: width, h: height });
      if (!simRef.current.playing && simRef.current.p1hp === 100 && simRef.current.p2hp === 100) {
        const cx = width / 2;
        const cy = height / 2;
        simRef.current.p1x = cx;
        simRef.current.p1y = cy + 85;
        simRef.current.p2x = cx;
        simRef.current.p2y = cy - 85;
        setRenderTops({
          p1x: cx,
          p1y: cy + 85,
          p1a: 0,
          p1Scale: 1,
          p2x: cx,
          p2y: cy - 85,
          p2a: 0,
          p2Scale: 1,
        });
      }
    }
  };

  const cx = size.w / 2;
  const cy = size.h / 2;
  const ringR = Math.min(size.w, size.h) * 0.44;

  const bladeStarPoints = (x: number, y: number, deg: number, scale: number) => {
    const pts: string[] = [];
    for (let i = 0; i < 8; i++) {
      const r = (i % 2 === 0 ? TOP_R + 4 : TOP_R - 6) * scale;
      const rad = ((deg + i * 45) * Math.PI) / 180;
      pts.push(`${x + Math.cos(rad) * r},${y + Math.sin(rad) * r}`);
    }
    return pts.join(' ');
  };

  const renderRealisticDisc = (
    x: number,
    y: number,
    deg: number,
    scale: number,
    gradId: string,
    accentHex: string
  ) => {
    const rOuter = (TOP_R - 1) * scale;
    const rMid = (TOP_R - 8) * scale;
    const rCore = 9 * scale;
    const spokeAngles = [0, 120, 240];

    return (
      <G>
        {/* 3D Elevation Drop Shadow */}
        <Circle
          cx={x + 4 * scale}
          cy={y + 7 * scale}
          r={rOuter + 2 * scale}
          fill="rgba(0, 0, 0, 0.42)"
        />
        {/* Rotating Metallic Saw-Tooth Attack Ring */}
        <Polygon
          points={bladeStarPoints(x, y, deg, scale)}
          fill="url(#metalRim)"
          stroke="#475569"
          strokeWidth={1.2 * scale}
        />
        {/* Brushed Steel Outer Bevel */}
        <Circle
          cx={x}
          cy={y}
          r={rOuter}
          fill="url(#metalRim)"
          stroke="#E2E8F0"
          strokeWidth={1.5 * scale}
        />
        {/* Recessed Colored Energy Body */}
        <Circle
          cx={x}
          cy={y}
          r={rMid}
          fill={`url(#${gradId})`}
          stroke="#0F172A"
          strokeWidth={1.8 * scale}
        />
        {/* Rotating Turbine Spokes */}
        {spokeAngles.map((offset) => {
          const rad = ((deg + offset) * Math.PI) / 180;
          return (
            <Line
              key={offset}
              x1={x}
              y1={y}
              x2={x + Math.cos(rad) * (rMid - 1.5 * scale)}
              y2={y + Math.sin(rad) * (rMid - 1.5 * scale)}
              stroke={accentHex}
              strokeWidth={3.2 * scale}
              strokeLinecap="round"
            />
          );
        })}
        {/* Central Chrome Cap */}
        <Circle
          cx={x}
          cy={y}
          r={rCore}
          fill="url(#chromeCap)"
          stroke="#334155"
          strokeWidth={1.4 * scale}
        />
        {/* Specular Glass Glint */}
        <Path
          d={`M ${x - rMid * 0.58} ${y - rMid * 0.36} A ${rMid * 0.7} ${rMid * 0.7} 0 0 1 ${x + rMid * 0.36} ${y - rMid * 0.58}`}
          fill="none"
          stroke="rgba(255, 255, 255, 0.75)"
          strokeWidth={2 * scale}
          strokeLinecap="round"
        />
      </G>
    );
  };

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Spin War"
          levelLabel={`${isBotMode ? 'BOT' : 'P2'} ${hp.p2}% • ${hp.p1}% P1`}
          score={200 - hp.p1 - hp.p2}
          accentColor={Colors.cyan}
          onPause={() => {
            simRef.current.playing = false;
            setOverlay({ visible: true, mode: 'paused' });
          }}
          onRestart={() => resetArena(false)}
        />

        <View
          style={styles.fullArena}
          onLayout={onLayout}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={(e) => handleTouch(e, true)}
          onResponderMove={(e) => handleTouch(e, false)}
          onResponderRelease={clearTargets}
          {...(Platform.OS === 'web'
            ? ({
                onPointerDown: (e: { nativeEvent: { offsetX: number; offsetY: number } }) => {
                  pointerDownRef.current = true;
                  applyTouchTarget(e.nativeEvent.offsetX, e.nativeEvent.offsetY, true);
                },
                onPointerMove: (e: { nativeEvent: { offsetX: number; offsetY: number } }) => {
                  if (!pointerDownRef.current) return;
                  applyTouchTarget(e.nativeEvent.offsetX, e.nativeEvent.offsetY, false);
                },
                onPointerUp: () => {
                  pointerDownRef.current = false;
                  clearTargets();
                },
              } as Record<string, unknown>)
            : {})}
        >
          <ConfettiBurst active={showConfetti} />

          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Svg width={size.w} height={size.h}>
              <Defs>
                <RadialGradient id="stadiumGrad" cx="50%" cy="50%" r="60%">
                  <Stop offset="0%" stopColor="#1E293B" />
                  <Stop offset="75%" stopColor="#0F172A" />
                  <Stop offset="100%" stopColor="#020617" />
                </RadialGradient>
                <RadialGradient id="topBlue" cx="35%" cy="30%" r="70%">
                  <Stop offset="0%" stopColor="#BAE6FD" />
                  <Stop offset="60%" stopColor="#2563EB" />
                  <Stop offset="100%" stopColor="#1E3A8A" />
                </RadialGradient>
                <RadialGradient id="topCoral" cx="35%" cy="30%" r="70%">
                  <Stop offset="0%" stopColor="#FECDD3" />
                  <Stop offset="60%" stopColor="#F43F5E" />
                  <Stop offset="100%" stopColor="#881337" />
                </RadialGradient>
                <SvgLinearGradient id="metalRim" x1="0%" y1="0%" x2="100%" y2="100%">
                  <Stop offset="0%" stopColor="#F8FAFC" />
                  <Stop offset="45%" stopColor="#94A3B8" />
                  <Stop offset="100%" stopColor="#334155" />
                </SvgLinearGradient>
                <RadialGradient id="chromeCap" cx="35%" cy="30%" r="70%">
                  <Stop offset="0%" stopColor="#FFFFFF" />
                  <Stop offset="60%" stopColor="#CBD5E1" />
                  <Stop offset="100%" stopColor="#475569" />
                </RadialGradient>
              </Defs>

              <Rect x={0} y={0} width={size.w} height={size.h} fill="#020617" />

              <Circle
                cx={cx}
                cy={cy}
                r={ringR}
                fill="url(#stadiumGrad)"
                stroke="#38BDF8"
                strokeWidth={5}
              />
              <Circle
                cx={cx}
                cy={cy}
                r={ringR * 0.85}
                fill="none"
                stroke="rgba(239, 68, 68, 0.35)"
                strokeWidth={2}
                strokeDasharray="8 6"
              />
              <Circle
                cx={cx}
                cy={cy}
                r={ringR * 0.55}
                fill="none"
                stroke="rgba(148, 163, 184, 0.2)"
                strokeWidth={2}
              />

              {/* P2 / Bot Realistic Metallic Disc */}
              {renderRealisticDisc(
                renderTops.p2x,
                renderTops.p2y,
                renderTops.p2a,
                renderTops.p2Scale,
                'topCoral',
                '#FDE047'
              )}

              {/* P1 Realistic Metallic Disc */}
              {renderRealisticDisc(
                renderTops.p1x,
                renderTops.p1y,
                renderTops.p1a,
                renderTops.p1Scale,
                'topBlue',
                '#7DD3FC'
              )}

              {/* Clash Spark */}
              {clashSpark.active ? (
                <Circle
                  cx={clashSpark.x}
                  cy={clashSpark.y}
                  r={22}
                  fill="rgba(250, 204, 21, 0.55)"
                  stroke="#FFFFFF"
                  strokeWidth={3}
                />
              ) : null}
            </Svg>

            <View style={[styles.badge, styles.topBadge, { backgroundColor: 'rgba(244, 63, 94, 0.85)' }]}>
              <Text style={styles.badgeText}>
                {isBotMode ? `BOT STAMINA: ${hp.p2}%` : `P2 (${hp.p2}%) — DRAG TOP HALF`}
              </Text>
            </View>
            <View style={[styles.badge, styles.botBadge, { backgroundColor: 'rgba(37, 99, 235, 0.85)' }]}>
              <Text style={styles.badgeText}>
                {isBotMode ? `YOU (${hp.p1}%) — DRAG ANYWHERE!` : `P1 (${hp.p1}%) — DRAG BOTTOM HALF`}
              </Text>
            </View>
          </View>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={overlay.title ?? (overlay.mode === 'intro' ? 'Spin War' : 'Match Paused')}
          subtitle={
            overlay.subtitle ??
            (overlay.mode === 'intro'
              ? isBotMode
                ? 'Drag or tap anywhere on the stadium to steer & dash your spinning blade! Knock Blinzo Bot out of the ring!'
                : '2-Player Blade Clash! Top player drags the top half, bottom player drags the bottom half to smash & knock out!'
              : 'Ready to resume the blade battle?')
          }
          coinsEarned={overlay.coinsEarned}
          stars={overlay.mode === 'victory' ? 3 : undefined}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Let It Spin!'
              : overlay.mode === 'paused'
                ? 'Resume'
                : 'Rematch'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro' || overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
              simRef.current.playing = true;
            } else {
              resetArena(false);
            }
          }}
          secondaryLabel={overlay.mode === 'paused' ? 'Restart' : undefined}
          onSecondary={overlay.mode === 'paused' ? () => resetArena(false) : undefined}
          tertiaryLabel={overlay.mode !== 'intro' ? 'Back to Hub' : undefined}
          onTertiary={overlay.mode !== 'intro' ? () => router.back() : undefined}
        />
      </SafeAreaView>
    </UniverseBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  fullArena: {
    flex: 1,
    width: '100%',
  },
  badge: {
    position: 'absolute',
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  topBadge: { top: 12 },
  botBadge: { bottom: 12 },
  badgeText: {
    ...Typography.badge,
    color: '#FFFFFF',
    fontSize: 11,
  },
});
