import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

const ROWS = 6;
const COLS = 5;

interface CellData {
  owner: 0 | 1 | 2;
  count: number;
}

function createEmptyGrid(): CellData[] {
  return Array.from({ length: ROWS * COLS }, () => ({ owner: 0, count: 0 }));
}

function getNeighbors(idx: number): number[] {
  const r = Math.floor(idx / COLS);
  const c = idx % COLS;
  const list: number[] = [];
  if (r > 0) list.push((r - 1) * COLS + c);
  if (r < ROWS - 1) list.push((r + 1) * COLS + c);
  if (c > 0) list.push(r * COLS + (c - 1));
  if (c < COLS - 1) list.push(r * COLS + (c + 1));
  return list;
}

function getCritMass(idx: number): number {
  return getNeighbors(idx).length;
}

function countOrbs(grid: CellData[]) {
  let p1 = 0;
  let p2 = 0;
  for (const cell of grid) {
    if (cell.owner === 1) p1 += cell.count;
    if (cell.owner === 2) p2 += cell.count;
  }
  return { p1, p2 };
}

function pickAICell(grid: CellData[], diff: 'easy' | 'medium' | 'hard'): number {
  const legal: number[] = [];
  for (let i = 0; i < grid.length; i++) {
    if (grid[i].owner === 0 || grid[i].owner === 2) legal.push(i);
  }
  if (legal.length === 0) return -1;
  if (diff === 'easy' && Math.random() < 0.7) {
    return legal[Math.floor(Math.random() * legal.length)];
  }

  let bestScore = -999;
  let bestMoves: number[] = [];

  for (const idx of legal) {
    const cell = grid[idx];
    const crit = getCritMass(idx);
    const neighbors = getNeighbors(idx);
    let score = 0;

    // Prioritize cells about to explode
    if (cell.owner === 2 && cell.count === crit - 1) score += 25;
    // Prioritize capturing adjacent critical enemy cells
    for (const n of neighbors) {
      const nc = grid[n];
      if (nc.owner === 1) {
        score += nc.count === getCritMass(n) - 1 ? 18 : 6;
      }
    }
    // Slight preference for corners/edges (lower critical mass)
    score += (4 - crit) * 4;
    if (cell.owner === 2) score += cell.count * 2;
    score += Math.random() * 3;

    if (score > bestScore) {
      bestScore = score;
      bestMoves = [idx];
    } else if (Math.abs(score - bestScore) < 0.01) {
      bestMoves.push(idx);
    }
  }

  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

const CellOrbs: React.FC<{ owner: 0 | 1 | 2; count: number; crit: number; size: number }> = ({
  owner,
  count,
  crit,
  size,
}) => {
  if (owner === 0 || count === 0) return null;
  const gradId = owner === 1 ? 'blueOrb' : 'coralOrb';
  const r = Math.max(6, Math.round(size * 0.16));
  const c = size / 2;
  const off = r * 0.85;
  const isHot = count >= crit - 1;

  const positions: Array<[number, number]> =
    count === 1
      ? [[c, c]]
      : count === 2
        ? [
            [c - off, c],
            [c + off, c],
          ]
        : [
            [c, c - off * 0.85],
            [c - off, c + off * 0.75],
            [c + off, c + off * 0.75],
          ];

  return (
    <Svg width={size} height={size}>
      <Defs>
        <RadialGradient id="blueOrb" cx="35%" cy="30%" r="70%">
          <Stop offset="0%" stopColor="#BAE6FD" />
          <Stop offset="55%" stopColor="#2563EB" />
          <Stop offset="100%" stopColor="#1E3A8A" />
        </RadialGradient>
        <RadialGradient id="coralOrb" cx="35%" cy="30%" r="70%">
          <Stop offset="0%" stopColor="#FECDD3" />
          <Stop offset="55%" stopColor="#F43F5E" />
          <Stop offset="100%" stopColor="#9F1239" />
        </RadialGradient>
      </Defs>
      {positions.map(([px, py], i) => (
        <Circle
          key={i}
          cx={px}
          cy={py}
          r={r}
          fill={`url(#${gradId})`}
          stroke={isHot ? '#FEF08A' : '#FFFFFF'}
          strokeWidth={isHot ? 2 : 1.2}
        />
      ))}
    </Svg>
  );
};

export const HexaChainGame: React.FC = () => {
  const router = useRouter();
  const { recordGameResult, selectedDifficulty } = useBlinzo();
  const { width, height } = useWindowDimensions();

  const maxW = Math.min(width - 24, 460);
  const maxH = height - 220;
  const cellSize = Math.max(46, Math.min(Math.floor((maxW - 48) / COLS), Math.floor((maxH - 54) / ROWS), 76));
  const boardW = cellSize * COLS + 6 * (COLS - 1) + 24;

  const [grid, setGrid] = useState<CellData[]>(createEmptyGrid);
  const [turn, setTurn] = useState<1 | 2>(1);
  const [movesCount, setMovesCount] = useState(0);
  const [resolving, setResolving] = useState(false);
  const [score, setScore] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    title?: string;
    subtitle?: string;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const resetGame = useCallback((showIntro = false) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setGrid(createEmptyGrid());
    setTurn(1);
    setMovesCount(0);
    setResolving(false);
    setShowConfetti(false);
    setOverlay({ visible: showIntro, mode: 'intro' });
  }, []);

  const runMove = useCallback(
    (startIdx: number, player: 1 | 2, currentGrid: CellData[], currentMoves: number) => {
      setResolving(true);
      const next = currentGrid.map((c) => ({ ...c }));
      next[startIdx].owner = player;
      next[startIdx].count += 1;
      setGrid(next);
      AudioService.playEffect('tap');

      const nextMoves = currentMoves + 1;
      setMovesCount(nextMoves);

      const stepWave = (working: CellData[], waveNum: number) => {
        if (!mountedRef.current) return;

        const exploding: number[] = [];
        for (let i = 0; i < working.length; i++) {
          if (working[i].count >= getCritMass(i)) {
            exploding.push(i);
          }
        }

        const counts = countOrbs(working);
        if (nextMoves >= 2 && (counts.p1 === 0 || counts.p2 === 0)) {
          setResolving(false);
          const won = counts.p2 === 0;
          const earnedScore = won ? 150 + counts.p1 * 5 : counts.p1 * 4;
          const coins = won ? 30 : 6;
          setScore((prev) => prev + earnedScore);
          if (won) {
            setShowConfetti(true);
            AudioService.playEffect('victory');
          } else {
            AudioService.playEffect('gameover');
          }
          recordGameResult({
            gameId: 'hexaChain',
            score: earnedScore,
            coinsEarned: coins,
            won,
          });
          setOverlay({
            visible: true,
            mode: won ? 'victory' : 'gameover',
            title: won ? 'Chain Victory!' : 'Board Overrun!',
            subtitle: won
              ? `You wiped out all enemy orbs in ${nextMoves} moves!`
              : 'Blinzo AI took over the grid. Plan a bigger chain!',
            coinsEarned: coins,
          });
          return;
        }

        if (exploding.length === 0 || waveNum > 28) {
          setResolving(false);
          const nextPlayer: 1 | 2 = player === 1 ? 2 : 1;
          setTurn(nextPlayer);

          if (nextPlayer === 2) {
            timerRef.current = setTimeout(() => {
              if (!mountedRef.current) return;
              const aiIdx = pickAICell(working, selectedDifficulty);
              if (aiIdx !== -1) {
                runMove(aiIdx, 2, working, nextMoves);
              }
            }, 340);
          }
          return;
        }

        timerRef.current = setTimeout(() => {
          if (!mountedRef.current) return;
          const waved = working.map((c) => ({ ...c }));
          for (const idx of exploding) {
            const crit = getCritMass(idx);
            waved[idx].count -= crit;
            if (waved[idx].count <= 0) {
              waved[idx].count = 0;
              waved[idx].owner = 0;
            }
            for (const n of getNeighbors(idx)) {
              waved[n].owner = player;
              waved[n].count += 1;
            }
          }
          AudioService.playEffect('pop');
          setGrid(waved);
          stepWave(waved, waveNum + 1);
        }, 175);
      };

      stepWave(next, 0);
    },
    [recordGameResult]
  );

  const handleCellPress = (idx: number) => {
    if (overlay.visible || resolving || turn !== 1) return;
    const cell = grid[idx];
    if (cell.owner === 2) return;
    runMove(idx, 1, grid, movesCount);
  };

  const { p1, p2 } = countOrbs(grid);

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Chain Reaction"
          levelLabel={turn === 1 ? 'YOUR TURN' : 'AI TURN'}
          score={score}
          accentColor={turn === 1 ? Colors.electricBlue : Colors.coral}
          onPause={() => setOverlay({ visible: true, mode: 'paused' })}
          onRestart={() => resetGame(false)}
        />

        <View style={[styles.tallyRow, { width: boardW }]}>
          <View style={[styles.tallyCard, turn === 1 && styles.tallyActiveBlue]}>
            <View style={[styles.dot, { backgroundColor: Colors.electricBlue }]} />
            <Text style={styles.tallyLabel}>YOU: {p1}</Text>
          </View>
          <View style={[styles.tallyCard, turn === 2 && styles.tallyActiveCoral]}>
            <View style={[styles.dot, { backgroundColor: Colors.coral }]} />
            <Text style={styles.tallyLabel}>AI: {p2}</Text>
          </View>
        </View>

        <View style={styles.center}>
          <ConfettiBurst active={showConfetti} />
          <View style={[styles.board, { width: boardW }, Shadows.floating]}>
            {Array.from({ length: ROWS }).map((_, r) => (
              <View key={r} style={styles.row}>
                {Array.from({ length: COLS }).map((__, c) => {
                  const idx = r * COLS + c;
                  const cell = grid[idx];
                  const crit = getCritMass(idx);
                  const isHot = cell.owner !== 0 && cell.count >= crit - 1;
                  return (
                    <Pressable
                      key={idx}
                      onPress={() => handleCellPress(idx)}
                      style={[
                        styles.cell,
                        { width: cellSize, height: cellSize },
                        cell.owner === 1 && styles.cellBlue,
                        cell.owner === 2 && styles.cellCoral,
                        isHot && styles.cellHot,
                      ]}
                    >
                      <View pointerEvents="none">
                        <CellOrbs
                          owner={cell.owner}
                          count={cell.count}
                          crit={crit}
                          size={cellSize - 4}
                        />
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>

          <Text style={styles.tipText}>
            Corners burst at 2 • Edges at 3 • Center at 4
          </Text>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          showDifficulty
          title={
            overlay.title ??
            (overlay.mode === 'intro' ? 'Chain Reaction' : 'Game Paused')
          }
          subtitle={
            overlay.subtitle ??
            (overlay.mode === 'intro'
              ? 'Tap empty or blue cells to add orbs. When a cell hits critical mass (2 corners, 3 edges, 4 center), it explodes into neighbors and converts enemy orbs!'
              : 'Ready to continue the tactical battle?')
          }
          score={overlay.mode === 'victory' || overlay.mode === 'gameover' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          stars={overlay.mode === 'victory' ? 3 : undefined}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Start Battle'
              : overlay.mode === 'paused'
                ? 'Resume'
                : 'Play Again'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro' || overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
            } else {
              resetGame(false);
            }
          }}
          secondaryLabel={overlay.mode === 'paused' ? 'Restart' : undefined}
          onSecondary={overlay.mode === 'paused' ? () => resetGame(false) : undefined}
          tertiaryLabel={overlay.mode !== 'intro' ? 'Back to Hub' : undefined}
          onTertiary={overlay.mode !== 'intro' ? () => router.back() : undefined}
        />
      </SafeAreaView>
    </UniverseBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  tallyRow: {
    alignSelf: 'center',
    flexDirection: 'row',
    gap: Spacing.md,
    marginTop: Spacing.xs,
  },
  tallyCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.surface,
    paddingVertical: 8,
    borderRadius: Radii.lg,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
  },
  tallyActiveBlue: {
    borderColor: Colors.electricBlue,
    backgroundColor: '#EFF6FF',
  },
  tallyActiveCoral: {
    borderColor: Colors.coral,
    backgroundColor: '#FFF1F2',
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  tallyLabel: {
    ...Typography.badge,
    fontSize: 12,
    color: Colors.textPrimary,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
  },
  board: {
    backgroundColor: '#0F172A',
    borderRadius: Radii.xl,
    padding: 12,
    borderWidth: 2.5,
    borderColor: '#334155',
    gap: 6,
    alignItems: 'center',
  },
  row: {
    flexDirection: 'row',
    gap: 6,
  },
  cell: {
    borderRadius: Radii.md,
    backgroundColor: '#1E293B',
    borderWidth: 1.5,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellBlue: {
    backgroundColor: 'rgba(37, 99, 235, 0.22)',
    borderColor: '#3B82F6',
  },
  cellCoral: {
    backgroundColor: 'rgba(244, 63, 94, 0.22)',
    borderColor: '#F43F5E',
  },
  cellHot: {
    borderColor: '#FACC15',
  },
  tipText: {
    ...Typography.caption,
    color: Colors.textSecondary,
    fontSize: 12,
  },
});
