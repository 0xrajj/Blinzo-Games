import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Defs, Line, LinearGradient as SvgGrad, Stop } from 'react-native-svg';
import { UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';

type CellVal = 'X' | 'O' | null;

const WIN_LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

function checkWinner(board: CellVal[]): { winner: 'X' | 'O' | 'draw' | null; line: number[] } {
  for (const line of WIN_LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line };
    }
  }
  if (board.every((v) => v !== null)) return { winner: 'draw', line: [] };
  return { winner: null, line: [] };
}

function pickAIMove(board: CellVal[], diff: 'easy' | 'medium' | 'hard'): number {
  const empty = board.map((v, i) => (v === null ? i : -1)).filter((i) => i !== -1);
  if (empty.length === 0) return -1;

  if (diff === 'easy' && Math.random() < 0.65) {
    return empty[Math.floor(Math.random() * empty.length)];
  }

  // 1. Win if possible
  for (const idx of empty) {
    const copy = [...board];
    copy[idx] = 'O';
    if (checkWinner(copy).winner === 'O') return idx;
  }
  // 2. Block X if needed
  if (diff === 'hard' || Math.random() < 0.7) {
    for (const idx of empty) {
      const copy = [...board];
      copy[idx] = 'X';
      if (checkWinner(copy).winner === 'X') return idx;
    }
  }
  // 3. Center or corner
  if (board[4] === null && diff !== 'easy') return 4;
  const corners = [0, 2, 6, 8].filter((i) => board[i] === null);
  if (corners.length > 0) return corners[Math.floor(Math.random() * corners.length)];
  return empty[Math.floor(Math.random() * empty.length)];
}

const AnimatedMark: React.FC<{ mark: CellVal; size: number }> = ({ mark, size }) => {
  const scale = useSharedValue(0.3);
  useEffect(() => {
    if (mark) {
      scale.value = 0.3;
      scale.value = withSpring(1, { damping: 10, stiffness: 280 });
    }
  }, [mark, scale]);

  const style = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  if (!mark) return null;
  const iconSize = Math.round(size * 0.56);
  return (
    <Animated.View style={style}>
      <Svg width={iconSize} height={iconSize} viewBox="0 0 48 48">
        <Defs>
          <SvgGrad id="xGrad" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor="#38BDF8" />
            <Stop offset="100%" stopColor="#2563EB" />
          </SvgGrad>
          <SvgGrad id="oGrad" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor="#FB7185" />
            <Stop offset="100%" stopColor="#E11D48" />
          </SvgGrad>
        </Defs>
        {mark === 'X' ? (
          <>
            <Line
              x1="10"
              y1="10"
              x2="38"
              y2="38"
              stroke="rgba(37, 99, 235, 0.22)"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <Line
              x1="38"
              y1="10"
              x2="10"
              y2="38"
              stroke="rgba(37, 99, 235, 0.22)"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <Line
              x1="10"
              y1="10"
              x2="38"
              y2="38"
              stroke="url(#xGrad)"
              strokeWidth="7.5"
              strokeLinecap="round"
            />
            <Line
              x1="38"
              y1="10"
              x2="10"
              y2="38"
              stroke="url(#xGrad)"
              strokeWidth="7.5"
              strokeLinecap="round"
            />
          </>
        ) : (
          <>
            <Circle
              cx="24"
              cy="24"
              r="14.5"
              fill="none"
              stroke="rgba(225, 29, 72, 0.22)"
              strokeWidth="12"
            />
            <Circle
              cx="24"
              cy="24"
              r="14.5"
              fill="none"
              stroke="url(#oGrad)"
              strokeWidth="7.5"
            />
          </>
        )}
      </Svg>
    </Animated.View>
  );
};

export const TicTacToeGame: React.FC = () => {
  const router = useRouter();
  const { recordGameResult, selectedPlayMode, selectedDifficulty } = useBlinzo();
  const { width, height } = useWindowDimensions();

  const boardSize = Math.max(240, Math.min(width - 40, height - 320, 350));
  const cellSize = Math.floor((boardSize - 28 - 20) / 3);

  const [mode, setMode] = useState<'ai' | 'pvp'>(selectedPlayMode === 'friend' ? 'pvp' : 'ai');
  const [board, setBoard] = useState<CellVal[]>(Array(9).fill(null));
  const [turn, setTurn] = useState<'X' | 'O'>('X');
  const [winLine, setWinLine] = useState<number[]>([]);
  const [score, setScore] = useState(0);
  const [tally, setTally] = useState({ x: 0, draws: 0, o: 0 });
  const [showConfetti, setShowConfetti] = useState(false);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    title?: string;
    subtitle?: string;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const aiTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (aiTimerRef.current) clearTimeout(aiTimerRef.current);
    };
  }, []);

  const resetBoard = (newMode = mode, showIntro = false) => {
    if (aiTimerRef.current) clearTimeout(aiTimerRef.current);
    setMode(newMode);
    setBoard(Array(9).fill(null));
    setTurn('X');
    setWinLine([]);
    setShowConfetti(false);
    setOverlay({ visible: showIntro, mode: 'intro' });
  };

  const finishMatch = (winner: 'X' | 'O' | 'draw', line: number[]) => {
    setWinLine(line);
    if (winner === 'X') {
      setTally((prev) => ({ ...prev, x: prev.x + 1 }));
    } else if (winner === 'O') {
      setTally((prev) => ({ ...prev, o: prev.o + 1 }));
    } else {
      setTally((prev) => ({ ...prev, draws: prev.draws + 1 }));
    }

    if (winner === 'X' || (winner === 'O' && mode === 'pvp')) {
      const nextScore = score + 100;
      setScore(nextScore);
      setShowConfetti(true);
      AudioService.playEffect('victory');
      recordGameResult({ gameId: 'ticTacToe', score: nextScore, coinsEarned: 25, won: true });
      setTimeout(() => {
        setOverlay({
          visible: true,
          mode: 'victory',
          title: `${winner} Wins!`,
          subtitle: mode === 'ai' ? 'Smart strategy! You beat Blinzo AI!' : `Player ${winner} wins the round!`,
          coinsEarned: 25,
        });
      }, 420);
    } else if (winner === 'O') {
      AudioService.playEffect('gameover');
      recordGameResult({ gameId: 'ticTacToe', score, coinsEarned: 5, won: false });
      setTimeout(() => {
        setOverlay({
          visible: true,
          mode: 'gameover',
          title: 'AI Wins!',
          subtitle: 'Blinzo AI lined up 3 O’s. Try again!',
          coinsEarned: 5,
        });
      }, 420);
    } else {
      const nextScore = score + 30;
      setScore(nextScore);
      AudioService.playEffect('select');
      recordGameResult({ gameId: 'ticTacToe', score: nextScore, coinsEarned: 10, won: false });
      setTimeout(() => {
        setOverlay({
          visible: true,
          mode: 'gameover',
          title: 'It’s a Draw!',
          subtitle: 'Evenly matched! Nobody got 3 in a row.',
          coinsEarned: 10,
        });
      }, 320);
    }
  };

  const handleCellPress = (idx: number) => {
    if (overlay.visible || board[idx] !== null || winLine.length > 0) return;
    if (mode === 'ai' && turn === 'O') return;

    AudioService.playEffect('tap');
    const nextBoard = [...board];
    nextBoard[idx] = turn;
    setBoard(nextBoard);

    const res = checkWinner(nextBoard);
    if (res.winner) {
      finishMatch(res.winner, res.line);
      return;
    }

    const nextTurn = turn === 'X' ? 'O' : 'X';
    setTurn(nextTurn);

    if (mode === 'ai' && nextTurn === 'O') {
      aiTimerRef.current = setTimeout(() => {
        const aiIdx = pickAIMove(nextBoard, selectedDifficulty);
        if (aiIdx === -1) return;
        AudioService.playEffect('tap');
        const afterAI = [...nextBoard];
        afterAI[aiIdx] = 'O';
        setBoard(afterAI);
        const aiRes = checkWinner(afterAI);
        if (aiRes.winner) {
          finishMatch(aiRes.winner, aiRes.line);
        } else {
          setTurn('X');
        }
      }, 280);
    }
  };

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Tic-Tac-Toe"
          levelLabel={`${turn}’S TURN`}
          score={score}
          accentColor={turn === 'X' ? Colors.electricBlue : Colors.coral}
          onPause={() => setOverlay({ visible: true, mode: 'paused' })}
          onRestart={() => resetBoard(mode, false)}
        />

        <View style={styles.topControls}>
          <View style={styles.modeRow}>
            <Pressable
              onPress={() => resetBoard('ai', false)}
              style={[styles.modeBtn, mode === 'ai' ? styles.modeActive : null]}
            >
              <Text style={[styles.modeText, mode === 'ai' ? styles.modeTextActive : null]}>
                vs AI
              </Text>
            </Pressable>
            <Pressable
              onPress={() => resetBoard('pvp', false)}
              style={[styles.modeBtn, mode === 'pvp' ? styles.modeActive : null]}
            >
              <Text style={[styles.modeText, mode === 'pvp' ? styles.modeTextActive : null]}>
                2 Players
              </Text>
            </Pressable>
          </View>

          <View style={[styles.scoreboardRow, { width: boardSize }]}>
            <View
              style={[
                styles.playerCard,
                turn === 'X' && winLine.length === 0 ? styles.playerCardActiveX : null,
              ]}
            >
              <Text style={[styles.playerBadge, { color: Colors.electricBlue }]}>X</Text>
              <View>
                <Text style={styles.playerLabel}>{mode === 'ai' ? 'YOU' : 'PLAYER 1'}</Text>
                <Text style={styles.playerWins}>{tally.x} wins</Text>
              </View>
            </View>

            <View style={styles.drawPill}>
              <Text style={styles.drawLabel}>DRAWS</Text>
              <Text style={styles.drawCount}>{tally.draws}</Text>
            </View>

            <View
              style={[
                styles.playerCard,
                turn === 'O' && winLine.length === 0 ? styles.playerCardActiveO : null,
              ]}
            >
              <Text style={[styles.playerBadge, { color: Colors.coral }]}>O</Text>
              <View>
                <Text style={styles.playerLabel}>{mode === 'ai' ? 'AI BOT' : 'PLAYER 2'}</Text>
                <Text style={styles.playerWins}>{tally.o} wins</Text>
              </View>
            </View>
          </View>
        </View>

        <View style={styles.center}>
          <ConfettiBurst active={showConfetti} />
          <LinearGradient
            colors={['#FFFFFF', '#F8FAFC']}
            style={[styles.board, { width: boardSize }, Shadows.floating]}
          >
            {[0, 1, 2].map((row) => (
              <View key={row} style={styles.boardRow}>
                {[0, 1, 2].map((col) => {
                  const idx = row * 3 + col;
                  const val = board[idx];
                  const isWin = winLine.includes(idx);
                  return (
                    <Pressable
                      key={idx}
                      onPress={() => handleCellPress(idx)}
                      style={({ pressed }) => [
                        styles.cell,
                        { width: cellSize, height: cellSize },
                        val === 'X' && !isWin ? styles.cellX : null,
                        val === 'O' && !isWin ? styles.cellO : null,
                        isWin ? styles.winCell : null,
                        pressed && val === null ? styles.cellPressed : null,
                      ]}
                    >
                      <AnimatedMark mark={val} size={cellSize} />
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </LinearGradient>

          <View style={styles.statusPill}>
            <Text style={styles.statusText}>
              {winLine.length > 0
                ? 'Match Complete!'
                : mode === 'ai' && turn === 'O'
                  ? 'Blinzo AI is thinking...'
                  : `${mode === 'ai' ? 'Your' : `Player ${turn}’s`} turn — tap a square`}
            </Text>
          </View>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          showDifficulty={mode === 'ai'}
          title={
            overlay.title ??
            (overlay.mode === 'intro' ? 'Tic-Tac-Toe Arena' : 'Game Paused')
          }
          subtitle={
            overlay.subtitle ??
            (overlay.mode === 'intro'
              ? 'Line up 3 X’s or O’s in a row, column, or diagonal! Play against smart AI or pass & play with a friend.'
              : 'Ready to continue the match?')
          }
          score={overlay.mode === 'victory' || overlay.mode === 'gameover' ? score : undefined}
          coinsEarned={overlay.coinsEarned}
          stars={overlay.mode === 'victory' ? 3 : undefined}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Start Match'
              : overlay.mode === 'paused'
                ? 'Resume'
                : 'Play Again'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro' || overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
            } else {
              resetBoard(mode, false);
            }
          }}
          secondaryLabel={overlay.mode === 'paused' ? 'Restart' : undefined}
          onSecondary={overlay.mode === 'paused' ? () => resetBoard(mode, false) : undefined}
          tertiaryLabel={overlay.mode !== 'intro' ? 'Back to Hub' : undefined}
          onTertiary={overlay.mode !== 'intro' ? () => router.back() : undefined}
        />
      </SafeAreaView>
    </UniverseBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  topControls: {
    alignItems: 'center',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  modeRow: {
    flexDirection: 'row',
    alignSelf: 'center',
    backgroundColor: Colors.surface,
    borderRadius: Radii.pill,
    padding: 4,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
  },
  scoreboardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  playerCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.surface,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: Radii.lg,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
  },
  playerCardActiveX: {
    borderColor: Colors.electricBlue,
    backgroundColor: '#EFF6FF',
  },
  playerCardActiveO: {
    borderColor: Colors.coral,
    backgroundColor: '#FFF1F2',
  },
  playerBadge: {
    fontSize: 20,
    fontWeight: '900',
  },
  playerLabel: {
    ...Typography.badge,
    fontSize: 10,
    color: Colors.textSecondary,
  },
  playerWins: {
    ...Typography.caption,
    fontSize: 12,
    color: Colors.textPrimary,
    fontWeight: '800',
  },
  drawPill: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radii.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
  },
  drawLabel: {
    ...Typography.badge,
    fontSize: 9,
    color: Colors.textSecondary,
  },
  drawCount: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  modeBtn: {
    paddingHorizontal: 18,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  modeActive: {
    backgroundColor: Colors.electricBlue,
  },
  modeText: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  modeTextActive: {
    color: '#FFFFFF',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
  },
  board: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radii.xl,
    padding: 14,
    borderWidth: 2.5,
    borderColor: Colors.borderSubtle,
    gap: 10,
    alignItems: 'center',
  },
  boardRow: {
    flexDirection: 'row',
    gap: 10,
  },
  cell: {
    borderRadius: Radii.lg,
    backgroundColor: '#F1F5F9',
    borderWidth: 1.5,
    borderBottomWidth: 3.5,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellX: {
    backgroundColor: '#EFF6FF',
    borderColor: '#93C5FD',
  },
  cellO: {
    backgroundColor: '#FFF1F2',
    borderColor: '#FDA4AF',
  },
  cellPressed: {
    backgroundColor: '#E2E8F0',
    transform: [{ scale: 0.95 }],
  },
  winCell: {
    backgroundColor: '#FEF08A',
    borderColor: Colors.orange,
    borderWidth: 2.5,
  },
  statusPill: {
    backgroundColor: Colors.surface,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: Radii.pill,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
  },
  statusText: {
    ...Typography.caption,
    color: Colors.textSecondary,
    fontSize: 12,
  },
});
