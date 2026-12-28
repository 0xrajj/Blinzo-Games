import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GestureResponderEvent, LayoutChangeEvent, Platform, StyleSheet, Text, View } from 'react-native';
import { ExpoWebGLRenderingContext, GLView } from 'expo-gl';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as THREE from 'three';
import { UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { AudioService } from '@/services/audio/audioService';
import { disposeThreeResources, safeEndFrame } from '@/utils/webglCleanup';
import { Colors, Radii, Spacing, Typography } from '@/theme';

const WIN_LIMIT = 3.2;

export const TugOfWar2PGame: React.FC = () => {
  const router = useRouter();
  const { recordGameResult, selectedPlayMode, selectedDifficulty, settings } = useBlinzo();
  const graphicsRef = useRef(settings.graphicsQuality);
  graphicsRef.current = settings.graphicsQuality;
  const isBotMode = selectedPlayMode === 'bot';

  const [ropePct, setRopePct] = useState(0);
  const [taps, setTaps] = useState({ p1: 0, p2: 0 });
  const [glKey, setGlKey] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    title?: string;
    subtitle?: string;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const arenaHeightRef = useRef(540);
  const simRef = useRef({
    playing: false,
    ropeZ: 0,
    vel: 0,
    p1Taps: 0,
    p2Taps: 0,
    bobPhase: 0,
    lastRopePct: 0,
  });

  const rafRef = useRef<number | null>(null);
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

  const resetMatch = useCallback((showIntro = false) => {
    simRef.current = {
      playing: !showIntro,
      ropeZ: 0,
      vel: 0,
      p1Taps: 0,
      p2Taps: 0,
      bobPhase: 0,
      lastRopePct: 0,
    };
    setRopePct(0);
    setTaps({ p1: 0, p2: 0 });
    setShowConfetti(false);
    setGlKey((k) => k + 1);
    setOverlay({ visible: showIntro, mode: 'intro' });
  }, []);

  const pull = useCallback((player: 1 | 2) => {
    const s = simRef.current;
    if (!s.playing) return;
    if (player === 1) {
      s.vel += 0.055;
      s.p1Taps += 1;
    } else {
      s.vel -= 0.055;
      s.p2Taps += 1;
    }
    setTaps({ p1: s.p1Taps, p2: s.p2Taps });
    AudioService.playEffect('tap');
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      if (k === 's' || k === ' ' || k === 'arrowdown') pull(1);
      if (!isBotMode && (k === 'w' || k === 'arrowup')) pull(2);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isBotMode, pull]);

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
        antialias: Platform.OS === 'web' && gq !== 'hd',
      });
      renderer.setPixelRatio(
        Platform.OS === 'android'
          ? gq === 'hd' ? 0.75 : 1.0
          : gq === 'hd' ? 0.75 : gq === 'ultra_hd' ? 1.15 : 1
      );
      renderer.setSize(gl.drawingBufferWidth, gl.drawingBufferHeight);
      renderer.setClearColor(0x0284c7, 1);

      const scene = new THREE.Scene();
      scene.fog = new THREE.Fog(0x0284c7, 16, 38);

      const camera = new THREE.PerspectiveCamera(
        50,
        gl.drawingBufferWidth / Math.max(1, gl.drawingBufferHeight),
        0.1,
        65
      );
      camera.position.set(6.0, 4.4, 0);
      camera.lookAt(0, 0.7, 0);

      const hemi = new THREE.HemisphereLight(0xffffff, 0x15803d, 0.95);
      scene.add(hemi);
      const dir = new THREE.DirectionalLight(0xffffff, 0.95);
      dir.position.set(6, 12, 5);
      scene.add(dir);

      // 3D Stadium Grass Turf
      const turf = new THREE.Mesh(
        new THREE.BoxGeometry(7.2, 0.35, 16),
        new THREE.MeshLambertMaterial({ color: 0x16a34a })
      );
      turf.position.set(0, -0.18, 0);
      scene.add(turf);

      // Side white lines
      const sideGeo = new THREE.BoxGeometry(0.14, 0.04, 15.5);
      const sideMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const sideL = new THREE.Mesh(sideGeo, sideMat);
      sideL.position.set(-3.3, 0.02, 0);
      const sideR = new THREE.Mesh(sideGeo, sideMat);
      sideR.position.set(3.3, 0.02, 0);
      scene.add(sideL, sideR);

      // Center Sand / Mud Pit
      const pit = new THREE.Mesh(
        new THREE.BoxGeometry(3.4, 0.05, 1.4),
        new THREE.MeshLambertMaterial({ color: 0xd97706 })
      );
      pit.position.set(0, 0.02, 0);
      const centerLine = new THREE.Mesh(
        new THREE.BoxGeometry(6.6, 0.07, 0.16),
        new THREE.MeshBasicMaterial({ color: 0xfacc15 })
      );
      centerLine.position.set(0, 0.03, 0);
      scene.add(pit, centerLine);

      // Team Endzones & Victory Pillars
      const p1Zone = new THREE.Mesh(
        new THREE.BoxGeometry(6.6, 0.03, 2.2),
        new THREE.MeshBasicMaterial({ color: 0x2563eb })
      );
      p1Zone.position.set(0, 0.015, 4.6);
      const p2Zone = new THREE.Mesh(
        new THREE.BoxGeometry(6.6, 0.03, 2.2),
        new THREE.MeshBasicMaterial({ color: 0xf43f5e })
      );
      p2Zone.position.set(0, 0.015, -4.6);
      scene.add(p1Zone, p2Zone);

      // 3D Rope Group (moves along Z)
      const ropeGroup = new THREE.Group();
      const ropeGeo = new THREE.CylinderGeometry(0.11, 0.11, 9.6, 14);
      const ropeMat = new THREE.MeshPhongMaterial({
        color: 0xd97706,
        specular: 0xfef08a,
        shininess: 65,
      });
      const ropeMesh = new THREE.Mesh(ropeGeo, ropeMat);
      ropeMesh.rotation.x = Math.PI / 2;
      ropeMesh.position.set(0, 0.85, 0);
      ropeGroup.add(ropeMesh);

      // Twisted rope bands
      const bandGeo = new THREE.TorusGeometry(0.12, 0.025, 8, 16);
      const bandMat = new THREE.MeshLambertMaterial({ color: 0xfef3c7 });
      for (let bz = -4.2; bz <= 4.2; bz += 0.6) {
        const band = new THREE.Mesh(bandGeo, bandMat);
        band.position.set(0, 0.85, bz);
        ropeGroup.add(band);
      }

      // Center Knot & Victory Flag Pole
      const knot = new THREE.Mesh(
        new THREE.TorusGeometry(0.2, 0.07, 10, 20),
        new THREE.MeshPhongMaterial({ color: 0xef4444, shininess: 110 })
      );
      knot.position.set(0, 0.85, 0);
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.035, 0.035, 0.8, 8),
        new THREE.MeshLambertMaterial({ color: 0xffffff })
      );
      pole.position.set(0, 1.25, 0);
      const flag = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.36, 0.45),
        new THREE.MeshPhongMaterial({ color: 0xfacc15, shininess: 80 })
      );
      flag.position.set(0, 1.48, 0.22);
      ropeGroup.add(knot, pole, flag);

      // Articulated 3D Tugger Characters (Legs, Torso, Arms gripping rope, Head + Headband)
      const makeTugger = (colorHex: number, zPos: number, dirSign: number) => {
        const g = new THREE.Group();
        const jerseyMat = new THREE.MeshPhongMaterial({ color: colorHex, shininess: 90 });
        const skinMat = new THREE.MeshPhongMaterial({ color: 0xfde68a, shininess: 70 });
        const shortsMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });

        // Legs
        const legGeo = new THREE.CylinderGeometry(0.08, 0.07, 0.48, 8);
        const legL = new THREE.Mesh(legGeo, shortsMat);
        legL.position.set(-0.12, 0.24, 0.08 * dirSign);
        legL.rotation.x = -0.25 * dirSign;
        const legR = new THREE.Mesh(legGeo, shortsMat);
        legR.position.set(0.12, 0.24, -0.08 * dirSign);
        legR.rotation.x = 0.2 * dirSign;

        // Torso
        const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.56, 12), jerseyMat);
        torso.position.set(0, 0.72, 0);
        torso.rotation.x = dirSign * 0.28;

        // Arms reaching toward rope
        const armGeo = new THREE.CylinderGeometry(0.065, 0.06, 0.44, 8);
        const armL = new THREE.Mesh(armGeo, skinMat);
        armL.position.set(-0.22, 0.85, -0.2 * dirSign);
        armL.rotation.x = Math.PI / 2 - 0.15;
        const armR = new THREE.Mesh(armGeo, skinMat);
        armR.position.set(0.22, 0.85, -0.2 * dirSign);
        armR.rotation.x = Math.PI / 2 - 0.15;

        // Head + Team Headband
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 16, 12), skinMat);
        head.position.set(0, 1.18, 0.06 * dirSign);
        const headband = new THREE.Mesh(
          new THREE.TorusGeometry(0.21, 0.04, 8, 16),
          jerseyMat
        );
        headband.rotation.x = Math.PI / 2;
        headband.position.set(0, 1.24, 0.06 * dirSign);

        g.add(legL, legR, torso, armL, armR, head, headband);
        g.position.set(dirSign * 0.22, 0, zPos);
        return g;
      };

      const tuggers: THREE.Group[] = [];
      [1.7, 2.7, 3.7].forEach((z, idx) => {
        const blue = makeTugger(0x2563eb, z, idx % 2 === 0 ? 1 : -1);
        const coral = makeTugger(0xf43f5e, -z, idx % 2 === 0 ? -1 : 1);
        ropeGroup.add(blue, coral);
        tuggers.push(blue, coral);
      });

      scene.add(ropeGroup);

      let contextAlive = true;
      cleanupGlRef.current = () => {
        contextAlive = false;
        disposeThreeResources(scene, renderer, gl as unknown as WebGLRenderingContext);
      };

      const animate = () => {
        if (!contextAlive || !mountedRef.current) return;
        const s = simRef.current;
        if (s.playing) {
          const botChance =
            selectedDifficulty === 'easy' ? 0.085 : selectedDifficulty === 'hard' ? 0.2 : 0.14;
          if (isBotMode && Math.random() < botChance) {
            s.vel -= 0.048;
            s.p2Taps += 1;
            setTaps({ p1: s.p1Taps, p2: s.p2Taps });
          }

          s.ropeZ += s.vel;
          s.vel *= 0.86;
          s.bobPhase += 0.22;

          ropeGroup.position.z = s.ropeZ;
          tuggers.forEach((tg, i) => {
            tg.position.y = Math.abs(Math.sin(s.bobPhase + i)) * 0.07;
          });

          const nextPct = Math.max(-1, Math.min(1, s.ropeZ / WIN_LIMIT));
          if (Math.abs(nextPct - s.lastRopePct) >= 0.005) {
            s.lastRopePct = nextPct;
            setRopePct(nextPct);
          }

          if (Math.abs(s.ropeZ) >= WIN_LIMIT) {
            s.playing = false;
            const winner = s.ropeZ > 0 ? 1 : 2;
            const winnerLabel = winner === 1 ? 'Player 1' : isBotMode ? 'Blinzo Bot' : 'Player 2';
            const totalTaps = s.p1Taps + s.p2Taps;
            if (winner === 1 || !isBotMode) {
              setShowConfetti(true);
              AudioService.playEffect('victory');
            } else {
              AudioService.playEffect('gameover');
            }
            recordGameResult({
              gameId: 'tugOfWar2p',
              score: Math.max(s.p1Taps, s.p2Taps) * 10,
              coinsEarned: winner === 1 ? 30 : 8,
              won: winner === 1 || !isBotMode,
            });
            setOverlay({
              visible: true,
              mode: winner === 1 || !isBotMode ? 'victory' : 'gameover',
              title: `${winnerLabel} Wins!`,
              subtitle: `Dragged the 3D knot across the line in ${totalTaps} combined pulls!`,
              coinsEarned: winner === 1 ? 30 : 8,
            });
          }
        }

        camera.position.set(6.0, 4.4, s.ropeZ * 0.35);
        camera.lookAt(0, 0.7, s.ropeZ * 0.5);

        renderer.render(scene, camera);
        if (!safeEndFrame(gl)) return;

        rafRef.current = requestAnimationFrame(animate);
      };

      rafRef.current = requestAnimationFrame(animate);
    },
    [isBotMode, recordGameResult, stopLoop]
  );

  const handleTouchDown = (e: GestureResponderEvent) => {
    if (!simRef.current.playing) return;
    if (isBotMode) {
      pull(1);
      return;
    }
    const y = e.nativeEvent.locationY;
    if (y < arenaHeightRef.current / 2) pull(2);
    else pull(1);
  };

  const markerLeftPct = ((ropePct + 1) / 2) * 100;

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Rope Pull 3D"
          levelLabel={`${isBotMode ? 'BOT' : 'P2'} ${taps.p2} – ${taps.p1} P1`}
          score={taps.p1 + taps.p2}
          accentColor={Colors.orange}
          onPause={() => {
            simRef.current.playing = false;
            setOverlay({ visible: true, mode: 'paused' });
          }}
          onRestart={() => resetMatch(false)}
        />

        <View style={styles.tensionWrap}>
          <Text style={[styles.teamLabel, { color: Colors.coral }]}>
            {isBotMode ? 'BOT' : 'P2'}
          </Text>
          <View style={styles.tensionTrack}>
            <View style={[styles.tensionMarker, { left: `${markerLeftPct}%` }]} />
          </View>
          <Text style={[styles.teamLabel, { color: Colors.electricBlue }]}>P1</Text>
        </View>

        <View
          style={styles.fullArena}
          onLayout={(e: LayoutChangeEvent) => {
            if (e.nativeEvent.layout.height > 100) {
              arenaHeightRef.current = e.nativeEvent.layout.height;
            }
          }}
          onStartShouldSetResponder={() => true}
          onResponderGrant={handleTouchDown}
          {...(Platform.OS === 'web'
            ? ({
                onPointerDown: (e: { nativeEvent: { offsetY: number } }) => {
                  if (!simRef.current.playing) return;
                  if (isBotMode || e.nativeEvent.offsetY >= arenaHeightRef.current / 2) {
                    pull(1);
                  } else {
                    pull(2);
                  }
                },
              } as Record<string, unknown>)
            : {})}
        >
          <ConfettiBurst active={showConfetti} />
          <GLView key={glKey} style={StyleSheet.absoluteFill} onContextCreate={onContextCreate} />

          <View pointerEvents="none" style={styles.splitOverlay}>
            <View style={[styles.tapBadge, { backgroundColor: 'rgba(244, 63, 94, 0.82)' }]}>
              <Text style={styles.tapBadgeText}>
                {isBotMode ? 'BLINZO BOT — PULLING!' : 'PLAYER 2 — TAP TOP HALF FAST!'}
              </Text>
            </View>

            <View style={[styles.tapBadge, { backgroundColor: 'rgba(37, 99, 235, 0.82)' }]}>
              <Text style={styles.tapBadgeText}>
                {isBotMode ? 'TAP ANYWHERE TO PULL!' : 'PLAYER 1 — TAP BOTTOM HALF FAST!'}
              </Text>
            </View>
          </View>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={overlay.title ?? (overlay.mode === 'intro' ? 'Rope Pull 3D' : 'Match Paused')}
          subtitle={
            overlay.subtitle ??
            (overlay.mode === 'intro'
              ? isBotMode
                ? 'Tap anywhere as fast as you can (Web: Space/S/Down) to overpower Blinzo Bot in the 3D stadium!'
                : 'Full-screen 3D Tug-of-War! Top player taps top half, bottom player taps bottom half. Drag the 3D flag across your line!'
              : 'Ready to resume the tug-of-war?')
          }
          coinsEarned={overlay.coinsEarned}
          stars={overlay.mode === 'victory' ? 3 : undefined}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Start Pull'
              : overlay.mode === 'paused'
                ? 'Resume'
                : 'Rematch'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro' || overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
              simRef.current.playing = true;
            } else {
              resetMatch(false);
            }
          }}
          secondaryLabel={overlay.mode === 'paused' ? 'Restart' : undefined}
          onSecondary={overlay.mode === 'paused' ? () => resetMatch(false) : undefined}
          tertiaryLabel={overlay.mode !== 'intro' ? 'Back to Hub' : undefined}
          onTertiary={overlay.mode !== 'intro' ? () => router.back() : undefined}
        />
      </SafeAreaView>
    </UniverseBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  tensionWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: 8,
    gap: 10,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderSubtle,
  },
  teamLabel: {
    ...Typography.badge,
    fontSize: 12,
  },
  tensionTrack: {
    flex: 1,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#E2E8F0',
    justifyContent: 'center',
  },
  tensionMarker: {
    position: 'absolute',
    width: 18,
    height: 18,
    borderRadius: 9,
    marginLeft: -9,
    backgroundColor: '#FACC15',
    borderWidth: 2.5,
    borderColor: '#0F172A',
  },
  fullArena: {
    flex: 1,
    width: '100%',
    backgroundColor: '#0284C7',
  },
  splitOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.lg,
  },
  tapBadge: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: Radii.pill,
  },
  tapBadgeText: {
    ...Typography.badge,
    color: '#FFFFFF',
    fontSize: 12,
  },
});
