import React, { useCallback, useMemo, useState } from 'react';
import { Dimensions, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, {
  Circle,
  Defs,
  G,
  Line,
  Polygon,
  Polyline,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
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

const { width: WIN_W } = Dimensions.get('window');
const BOARD_W = Math.min(WIN_W - 28, 370);

export const LaserBounceGame: React.FC = () => {
  const router = useRouter();
  const { gameProgress, recordGameResult } = useBlinzo();
  const unlocked = Math.min(LASER_LEVELS.length, gameProgress.laserBounce.unlockedLevel);

  const [levelIdx, setLevelIdx] = useState(() => Math.max(0, unlocked - 1));
  const level = LASER_LEVELS[levelIdx] ?? LASER_LEVELS[0];

  const [mirrors, setMirrors] = useState<MirrorCell[]>(level.mirrors);
  const [moves, setMoves] = useState(0);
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
    setMoves(0);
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
      points,
      pointsStr: points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
      hitTarget,
    };
  }, [cellSize, level, mirrors]);

  const handleToggleMirror = (row: number, col: number) => {
    if (overlay.visible) return;
    const idx = mirrors.findIndex((m) => m.row === row && m.col === col);
    if (idx === -1) return;

    AudioService.playEffect('tap');
    setMoves((mv) => mv + 1);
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

        {/* Level Selector & Moves Telemetry */}
        <View style={styles.topBar}>
          <View style={styles.levelPills}>
            {LASER_LEVELS.map((lvl, idx) => {
              const isLocked = idx + 1 > unlocked;
              const isCurrent = idx === levelIdx;
              return (
                <Pressable
                  key={lvl.id}
                  disabled={isLocked}
                  onPress={() => {
                    AudioService.playEffect('select');
                    loadLevel(idx, false);
                  }}
                  style={[
                    styles.lvlPill,
                    isCurrent && styles.lvlPillActive,
                    isLocked && styles.lvlPillLocked,
                  ]}
                >
                  {isLocked ? (
                    <Ionicons name="lock-closed" size={11} color={Colors.textMuted} />
                  ) : (
                    <Text style={[styles.lvlPillText, isCurrent && { color: '#FFFFFF' }]}>
                      {lvl.id}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>
          <View style={styles.movesBadge}>
            <Ionicons name="git-compare-outline" size={13} color={Colors.cyanLight} />
            <Text style={styles.movesText}>MOVES {moves}</Text>
          </View>
        </View>

        <Text style={styles.tipText}>
          Tap mirror tiles to flip (/ or \) and guide the laser into the crystal!
        </Text>

        <View style={styles.boardCenter}>
          <ConfettiBurst active={showConfetti} />
          <View style={[styles.board, Shadows.floating, { width: gridPx, height: gridPx }]}>
            <LinearGradient
              colors={['#090D16', '#0F172A', '#1E1B4B']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <Svg width={gridPx} height={gridPx} style={StyleSheet.absoluteFill}>
              <Defs>
                <RadialGradient id="emitterGrad" cx="35%" cy="30%" r="70%">
                  <Stop offset="0%" stopColor="#7DD3FC" />
                  <Stop offset="55%" stopColor="#2563EB" />
                  <Stop offset="100%" stopColor="#1E3A8A" />
                </RadialGradient>
                <RadialGradient id="crystalGrad" cx="35%" cy="30%" r="70%">
                  <Stop offset="0%" stopColor="#FFFFFF" />
                  <Stop offset="45%" stopColor={trace.hitTarget ? '#FACC15' : '#34D399'} />
                  <Stop offset="100%" stopColor={trace.hitTarget ? '#D97706' : '#059669'} />
                </RadialGradient>
              </Defs>

              {/* Sci-Fi Optic Grid Lines */}
              {Array.from({ length: level.gridSize + 1 }).map((_, i) => (
                <React.Fragment key={i}>
                  <Line
                    x1={i * cellSize}
                    y1={0}
                    x2={i * cellSize}
                    y2={gridPx}
                    stroke="rgba(56, 189, 248, 0.16)"
                    strokeWidth={1}
                  />
                  <Line
                    x1={0}
                    y1={i * cellSize}
                    x2={gridPx}
                    y2={i * cellSize}
                    stroke="rgba(56, 189, 248, 0.16)"
                    strokeWidth={1}
                  />
                </React.Fragment>
              ))}

              {/* Multi-Layer Neon Laser Beam */}
              <Polyline
                points={trace.pointsStr}
                fill="none"
                stroke={trace.hitTarget ? 'rgba(16, 185, 129, 0.26)' : 'rgba(244, 63, 94, 0.28)'}
                strokeWidth={15}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <Polyline
                points={trace.pointsStr}
                fill="none"
                stroke={trace.hitTarget ? '#10B981' : '#F43F5E'}
                strokeWidth={7}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <Polyline
                points={trace.pointsStr}
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={2.4}
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {/* Reflection Node Sparks */}
              {trace.points.slice(1, -1).map((pt, idx) => (
                <Circle
                  key={`node-${idx}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={4.5}
                  fill="#FFFFFF"
                  opacity={0.9}
                />
              ))}

              {/* 3D Emitter Cannon */}
              {(() => {
                const ex = level.emitter.col * cellSize + cellSize / 2;
                const ey = level.emitter.row * cellSize + cellSize / 2;
                const nx = DELTA[level.emitter.dir].dc;
                const ny = DELTA[level.emitter.dir].dr;
                return (
                  <G>
                    <Circle cx={ex} cy={ey} r={cellSize * 0.38} fill="rgba(37, 99, 235, 0.28)" />
                    <Line
                      x1={ex}
                      y1={ey}
                      x2={ex + nx * (cellSize * 0.36)}
                      y2={ey + ny * (cellSize * 0.36)}
                      stroke="#94A3B8"
                      strokeWidth={10}
                      strokeLinecap="round"
                    />
                    <Circle
                      cx={ex}
                      cy={ey}
                      r={cellSize * 0.3}
                      fill="url(#emitterGrad)"
                      stroke="#BAE6FD"
                      strokeWidth={2}
                    />
                    <Circle
                      cx={ex + nx * (cellSize * 0.26)}
                      cy={ey + ny * (cellSize * 0.26)}
                      r={4.5}
                      fill="#FACC15"
                    />
                  </G>
                );
              })()}

              {/* Faceted Crystal Target */}
              {(() => {
                const tx = level.target.col * cellSize + cellSize / 2;
                const ty = level.target.row * cellSize + cellSize / 2;
                const cr = cellSize * 0.34;
                return (
                  <G>
                    <Circle
                      cx={tx}
                      cy={ty}
                      r={cr + 8}
                      fill={trace.hitTarget ? 'rgba(250, 204, 21, 0.32)' : 'rgba(16, 185, 129, 0.24)'}
                    />
                    <Polygon
                      points={`${tx},${ty - cr} ${tx + cr * 0.72},${ty - cr * 0.72} ${tx + cr},${ty} ${tx + cr * 0.72},${ty + cr * 0.72} ${tx},${ty + cr} ${tx - cr * 0.72},${ty + cr * 0.72} ${tx - cr},${ty} ${tx - cr * 0.72},${ty - cr * 0.72}`}
                      fill="url(#crystalGrad)"
                      stroke="#FFFFFF"
                      strokeWidth={2}
                    />
                    <Circle cx={tx - 3} cy={ty - 3} r={cr * 0.24} fill="rgba(255,255,255,0.8)" />
                  </G>
                );
              })()}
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
                    style={({ pressed }) => [
                      styles.cellOverlay,
                      {
                        left: col * cellSize + 4,
                        top: row * cellSize + 4,
                        width: cellSize - 8,
                        height: cellSize - 8,
                      },
                      isWall ? styles.wallCell : styles.mirrorCell,
                      pressed && mirror ? { transform: [{ scale: 0.94 }] } : null,
                    ]}
                  >
                    {isWall ? (
                      <Ionicons name="shield" size={22} color="#94A3B8" />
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
                      >
                        <View style={styles.mirrorShine} />
                      </View>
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
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.xs,
  },
  levelPills: {
    flexDirection: 'row',
    gap: 6,
  },
  lvlPill: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: Colors.surface,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lvlPillActive: {
    backgroundColor: Colors.electricBlue,
    borderColor: Colors.electricBlue,
  },
  lvlPillLocked: {
    opacity: 0.55,
  },
  lvlPillText: {
    ...Typography.badge,
    fontSize: 12,
    color: Colors.textPrimary,
  },
  movesBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.surface,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  movesText: {
    ...Typography.badge,
    fontSize: 11,
    color: Colors.textPrimary,
  },
  tipText: {
    ...Typography.caption,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginBottom: Spacing.sm,
    paddingHorizontal: Spacing.md,
  },
  boardCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  board: {
    backgroundColor: '#090D16',
    borderRadius: Radii.xl,
    borderWidth: 2.5,
    borderColor: '#38BDF8',
    overflow: 'hidden',
  },
  cellOverlay: {
    position: 'absolute',
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wallCell: {
    backgroundColor: '#1E293B',
    borderWidth: 1.5,
    borderBottomWidth: 3.5,
    borderColor: '#475569',
  },
  mirrorCell: {
    backgroundColor: 'rgba(14, 165, 233, 0.16)',
    borderWidth: 1.5,
    borderColor: 'rgba(56, 189, 248, 0.65)',
  },
  mirrorBar: {
    width: '80%',
    height: 8,
    borderRadius: Radii.pill,
    backgroundColor: '#38BDF8',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  mirrorShine: {
    height: 2.5,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
  },
});
