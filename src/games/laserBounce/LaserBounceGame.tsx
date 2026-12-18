import React, { useCallback, useMemo, useState } from 'react';
import { Dimensions, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

type Dir = 'up' | 'down' | 'left' | 'right';
type MirrorKind = '/' | '\\';

interface MirrorCell {
  row: number;
  col: number;
  kind: MirrorKind;
}

interface LaserLevel {
  id: number;
  name: string;
  gridSize: number;
  emitter: { row: number; col: number; dir: Dir };
  target: { row: number; col: number };
  walls: Array<{ row: number; col: number }>;
  mirrors: MirrorCell[];
  baseCoins: number;
}

const LASER_LEVELS: LaserLevel[] = [
  {
    id: 1,
    name: 'First Reflection',
    gridSize: 5,
    emitter: { row: 4, col: 0, dir: 'right' },
    target: { row: 0, col: 4 },
    walls: [{ row: 2, col: 2 }],
    mirrors: [{ row: 4, col: 4, kind: '\\' }],
    baseCoins: 25,
  },
  {
    id: 2,
    name: 'Corner Z',
    gridSize: 5,
    emitter: { row: 0, col: 0, dir: 'right' },
    target: { row: 4, col: 4 },
    walls: [
      { row: 0, col: 4 },
      { row: 4, col: 0 },
    ],
    mirrors: [
      { row: 0, col: 2, kind: '/' },
      { row: 2, col: 2, kind: '/' },
      { row: 2, col: 4, kind: '/' },
    ],
    baseCoins: 35,
  },
  {
    id: 3,
    name: 'Crystal Vault',
    gridSize: 5,
    emitter: { row: 4, col: 2, dir: 'up' },
    target: { row: 0, col: 2 },
    walls: [
      { row: 2, col: 2 },
      { row: 1, col: 1 },
    ],
    mirrors: [
      { row: 3, col: 2, kind: '/' },
      { row: 3, col: 4, kind: '\\' },
      { row: 0, col: 4, kind: '/' },
    ],
    baseCoins: 45,
  },
  {
    id: 4,
    name: 'Prism Zigzag',
    gridSize: 5,
    emitter: { row: 2, col: 0, dir: 'right' },
    target: { row: 4, col: 1 },
    walls: [
      { row: 2, col: 2 },
      { row: 3, col: 3 },
    ],
    mirrors: [
      { row: 2, col: 1, kind: '\\' },
      { row: 0, col: 1, kind: '\\' },
      { row: 0, col: 4, kind: '\\' },
      { row: 4, col: 4, kind: '/' },
    ],
    baseCoins: 55,
  },
];

const DELTA: Record<Dir, { dr: number; dc: number }> = {
  up: { dr: -1, dc: 0 },
  down: { dr: 1, dc: 0 },
  left: { dr: 0, dc: -1 },
  right: { dr: 0, dc: 1 },
};

function reflect(dir: Dir, mirror: MirrorKind): Dir {
  if (mirror === '/') {
    if (dir === 'right') return 'up';
    if (dir === 'up') return 'right';
    if (dir === 'left') return 'down';
    return 'left';
  }
  if (dir === 'right') return 'down';
  if (dir === 'down') return 'right';
  if (dir === 'left') return 'up';
  return 'left';
}

const BOARD_W = Math.min(Dimensions.get('window').width - 36, 340);

export const LaserBounceGame: React.FC = () => {
  const router = useRouter();
  const { gameProgress, recordGameResult } = useBlinzo();
  const unlocked = Math.min(LASER_LEVELS.length, gameProgress.laserBounce.unlockedLevel);

  const [levelIdx, setLevelIdx] = useState(() => Math.max(0, unlocked - 1));
  const level = LASER_LEVELS[levelIdx] ?? LASER_LEVELS[0];

  const [mirrors, setMirrors] = useState<MirrorCell[]>(level.mirrors);
  const [score, setScore] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const cellSize = Math.floor(BOARD_W / level.gridSize);

  const loadLevel = useCallback((idx: number, showIntro = false) => {
    const lvl = LASER_LEVELS[idx] ?? LASER_LEVELS[0];
    setLevelIdx(idx);
    setMirrors(lvl.mirrors.map((m) => ({ ...m })));
    setShowConfetti(false);
    setOverlay({ visible: showIntro, mode: 'intro' });
  }, []);

  const trace = useMemo(() => {
    const points: Array<{ x: number; y: number }> = [];
    const center = (r: number, c: number) => ({
      x: c * cellSize + cellSize / 2,
      y: r * cellSize + cellSize / 2,
    });

    let r = level.emitter.row;
    let c = level.emitter.col;
    let dir = level.emitter.dir;
    points.push(center(r, c));

    let hitTarget = false;
    const seen = new Set<string>();

    for (let step = 0; step < 40; step++) {
      const stateKey = `${r},${c},${dir}`;
      if (seen.has(stateKey)) break;
      seen.add(stateKey);

      r += DELTA[dir].dr;
      c += DELTA[dir].dc;

      if (r < 0 || r >= level.gridSize || c < 0 || c >= level.gridSize) {
        const prev = points[points.length - 1];
        points.push({
          x: prev.x + DELTA[dir].dc * (cellSize * 0.55),
          y: prev.y + DELTA[dir].dr * (cellSize * 0.55),
        });
        break;
      }

      if (level.walls.some((w) => w.row === r && w.col === c)) {
        const prev = points[points.length - 1];
        points.push({
          x: prev.x + DELTA[dir].dc * (cellSize * 0.45),
          y: prev.y + DELTA[dir].dr * (cellSize * 0.45),
        });
        break;
      }

      points.push(center(r, c));

      if (level.target.row === r && level.target.col === c) {
        hitTarget = true;
        break;
      }

      const m = mirrors.find((item) => item.row === r && item.col === c);
      if (m) {
        dir = reflect(dir, m.kind);
      }
    }

    return {
      pointsStr: points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
      hitTarget,
    };
  }, [cellSize, level, mirrors]);

  const handleToggleMirror = (row: number, col: number) => {
    if (overlay.visible) return;
    const idx = mirrors.findIndex((m) => m.row === row && m.col === col);
    if (idx === -1) return;

    AudioService.playEffect('tap');
    const nextMirrors = mirrors.map((m, i) =>
      i === idx ? { ...m, kind: (m.kind === '/' ? '\\' : '/') as MirrorKind } : m
    );
    setMirrors(nextMirrors);

    // Check win on next state synchronously using trace logic
    let r = level.emitter.row;
    let c = level.emitter.col;
    let dir = level.emitter.dir;
    let won = false;
    const seen = new Set<string>();
    for (let step = 0; step < 40; step++) {
      const k = `${r},${c},${dir}`;
      if (seen.has(k)) break;
      seen.add(k);
      r += DELTA[dir].dr;
      c += DELTA[dir].dc;
      if (r < 0 || r >= level.gridSize || c < 0 || c >= level.gridSize) break;
      if (level.walls.some((w) => w.row === r && w.col === c)) break;
      if (level.target.row === r && level.target.col === c) {
        won = true;
        break;
      }
      const m = nextMirrors.find((item) => item.row === r && item.col === c);
      if (m) dir = reflect(dir, m.kind);
    }

    if (won) {
      const earned = score + 100 + level.id * 30;
      setScore(earned);
      setShowConfetti(true);
      AudioService.playEffect('victory');
      recordGameResult({
        gameId: 'laserBounce',
        score: earned,
        coinsEarned: level.baseCoins,
        levelCompleted: level.id,
        won: true,
      });
      setTimeout(() => {
        setOverlay({
          visible: true,
          mode: 'victory',
          coinsEarned: level.baseCoins,
        });
      }, 320);
    }
  };

  const gridPx = cellSize * level.gridSize;
  const hasNext = levelIdx < LASER_LEVELS.length - 1;

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Laser Bounce"
          levelLabel={`LVL ${level.id} • ${level.name}`}
          score={score}
          accentColor={Colors.electricBlue}
          onPause={() => setOverlay({ visible: true, mode: 'paused' })}
          onRestart={() => loadLevel(levelIdx, false)}
        />

        <Text style={styles.tipText}>
          Tap blue mirror tiles to flip (/ or \) and bounce the beam into the green crystal!
        </Text>

        <View style={styles.boardCenter}>
          <ConfettiBurst active={showConfetti} />
          <View style={[styles.board, Shadows.floating, { width: gridPx, height: gridPx }]}>
            <Svg width={gridPx} height={gridPx} style={StyleSheet.absoluteFill}>
              {/* Grid lines */}
              {Array.from({ length: level.gridSize + 1 }).map((_, i) => (
                <React.Fragment key={i}>
                  <Line
                    x1={i * cellSize}
                    y1={0}
                    x2={i * cellSize}
                    y2={gridPx}
                    stroke="#E2E8F0"
                    strokeWidth={1}
                  />
                  <Line
                    x1={0}
                    y1={i * cellSize}
                    x2={gridPx}
                    y2={i * cellSize}
                    stroke="#E2E8F0"
                    strokeWidth={1}
                  />
                </React.Fragment>
              ))}

              {/* Laser Beam */}
              <Polyline
                points={trace.pointsStr}
                fill="none"
                stroke={trace.hitTarget ? Colors.mint : Colors.coral}
                strokeWidth={6}
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {/* Emitter */}
              <Circle
                cx={level.emitter.col * cellSize + cellSize / 2}
                cy={level.emitter.row * cellSize + cellSize / 2}
                r={cellSize * 0.3}
                fill={Colors.electricBlue}
                stroke="#FFFFFF"
                strokeWidth={2.5}
              />
              <Circle
                cx={
                  level.emitter.col * cellSize +
                  cellSize / 2 +
                  DELTA[level.emitter.dir].dc * (cellSize * 0.22)
                }
                cy={
                  level.emitter.row * cellSize +
                  cellSize / 2 +
                  DELTA[level.emitter.dir].dr * (cellSize * 0.22)
                }
                r={5}
                fill={Colors.yellow}
              />

              {/* Crystal Target */}
              <Circle
                cx={level.target.col * cellSize + cellSize / 2}
                cy={level.target.row * cellSize + cellSize / 2}
                r={cellSize * 0.32}
                fill={trace.hitTarget ? Colors.yellow : Colors.mint}
                stroke="#FFFFFF"
                strokeWidth={2.5}
              />
              <Circle
                cx={level.target.col * cellSize + cellSize / 2}
                cy={level.target.row * cellSize + cellSize / 2}
                r={cellSize * 0.14}
                fill="#FFFFFF"
              />
            </Svg>

            {/* Interactive Overlay Cells for Walls & Mirrors */}
            {Array.from({ length: level.gridSize }).map((_, row) =>
              Array.from({ length: level.gridSize }).map((__, col) => {
                const isWall = level.walls.some((w) => w.row === row && w.col === col);
                const mirror = mirrors.find((m) => m.row === row && m.col === col);
                if (!isWall && !mirror) return null;

                return (
                  <Pressable
                    key={`${row}-${col}`}
                    onPress={() => mirror && handleToggleMirror(row, col)}
                    style={[
                      styles.cellOverlay,
                      {
                        left: col * cellSize + 4,
                        top: row * cellSize + 4,
                        width: cellSize - 8,
                        height: cellSize - 8,
                      },
                      isWall ? styles.wallCell : styles.mirrorCell,
                    ]}
                  >
                    {isWall ? (
                      <Ionicons name="cube" size={24} color="#64748B" />
                    ) : (
                      <View
                        style={[
                          styles.mirrorBar,
                          {
                            transform: [
                              { rotate: mirror?.kind === '/' ? '-45deg' : '45deg' },
                            ],
                          },
                        ]}
                      />
                    )}
                  </Pressable>
                );
              })
            )}
          </View>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={
            overlay.mode === 'intro'
              ? 'Laser Bounce'
              : overlay.mode === 'paused'
                ? 'Game Paused'
                : 'Crystal Energized!'
          }
          subtitle={
            overlay.mode === 'intro'
              ? 'Tap the blue mirror tiles to flip them between / and \\ until the laser beam strikes the green crystal!'
              : overlay.mode === 'paused'
                ? 'Resume or restart this mirror puzzle.'
                : `Brilliant optics! You solved "${level.name}".`
          }
          score={overlay.mode === 'victory' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          stars={overlay.mode === 'victory' ? 3 : undefined}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Start Puzzle'
              : overlay.mode === 'paused'
                ? 'Resume'
                : hasNext
                  ? 'Next Level'
                  : 'Play Again'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro' || overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
            } else {
              loadLevel(hasNext ? levelIdx + 1 : 0, false);
            }
          }}
          secondaryLabel={
            overlay.mode === 'paused' || overlay.mode === 'victory' ? 'Replay Level' : undefined
          }
          onSecondary={
            overlay.mode === 'paused' || overlay.mode === 'victory'
              ? () => loadLevel(levelIdx, false)
              : undefined
          }
          tertiaryLabel={overlay.mode !== 'intro' ? 'Back to Hub' : undefined}
          onTertiary={overlay.mode !== 'intro' ? () => router.back() : undefined}
        />
      </SafeAreaView>
    </UniverseBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  tipText: {
    ...Typography.caption,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginBottom: Spacing.sm,
  },
  boardCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  board: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radii.xl,
    borderWidth: 2.5,
    borderColor: Colors.borderSubtle,
    overflow: 'hidden',
  },
  cellOverlay: {
    position: 'absolute',
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wallCell: {
    backgroundColor: '#E2E8F0',
    borderWidth: 1.5,
    borderColor: '#94A3B8',
  },
  mirrorCell: {
    backgroundColor: 'rgba(14, 165, 233, 0.14)',
    borderWidth: 1.5,
    borderColor: Colors.electricBlueLight,
  },
  mirrorBar: {
    width: '78%',
    height: 7,
    borderRadius: Radii.pill,
    backgroundColor: Colors.electricBlue,
  },
});
