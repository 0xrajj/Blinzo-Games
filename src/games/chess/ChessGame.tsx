import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dimensions, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { BouncyButton, UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';
import { ChessPiece3D } from './ChessPiece3D';
import {
  applyMove,
  ChessMove,
  ChessPiece,
  ChessState,
  chooseBestAIMove,
  createInitialChessState,
  findKing,
  GameStatus,
  getGameStatus,
  getLegalMovesForSquare,
  SquareCoord,
} from './engine';

const BOARD_SIZE = Math.min(Dimensions.get('window').width - 24, 360);
const CELL_SIZE = Math.floor((BOARD_SIZE - 8) / 8);

const PIECE_GLYPH: Record<'w' | 'b', Record<ChessPiece['type'], string>> = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' },
};

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const PIECE_VALUE: Record<ChessPiece['type'], number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

interface SelectedPieceWrapperProps {
  isSelected: boolean;
  children: React.ReactNode;
}

const SelectedPieceWrapper: React.FC<SelectedPieceWrapperProps> = ({ isSelected, children }) => {
  const hoverY = useSharedValue(0);
  const swing = useSharedValue(0);

  useEffect(() => {
    if (isSelected) {
      hoverY.value = withRepeat(
        withSequence(
          withTiming(-4, { duration: 360, easing: Easing.inOut(Easing.sin) }),
          withTiming(0, { duration: 360, easing: Easing.inOut(Easing.sin) })
        ),
        -1,
        true
      );
      swing.value = withRepeat(
        withSequence(
          withTiming(-7, { duration: 320, easing: Easing.inOut(Easing.sin) }),
          withTiming(7, { duration: 320, easing: Easing.inOut(Easing.sin) })
        ),
        -1,
        true
      );
    } else {
      hoverY.value = withTiming(0, { duration: 120 });
      swing.value = withTiming(0, { duration: 120 });
    }
  }, [hoverY, isSelected, swing]);

  const style = useAnimatedStyle(() => ({
    transform: [
      { translateY: hoverY.value },
      { rotate: `${swing.value}deg` },
      { scale: isSelected ? 1.08 : 1 },
    ],
  }));

  return <Animated.View style={style}>{children}</Animated.View>;
};

interface MovingPieceOverlay {
  piece: ChessPiece;
  from: SquareCoord;
  to: SquareCoord;
  progress: number; // 0 to 1
}

export const ChessGame: React.FC = () => {
  const router = useRouter();
  const { recordGameResult } = useBlinzo();

  const [mode, setMode] = useState<'ai' | 'pvp'>('ai');
  const [flipped, setFlipped] = useState(false);
  const [hintMove, setHintMove] = useState<ChessMove | null>(null);
  const [history, setHistory] = useState<ChessState[]>(() => [createInitialChessState()]);
  const [selected, setSelected] = useState<SquareCoord | null>(null);
  const [pendingPromo, setPendingPromo] = useState<ChessMove[] | null>(null);
  const [movingAnim, setMovingAnim] = useState<MovingPieceOverlay | null>(null);
  const [isAIThinking, setIsAIThinking] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const [score, setScore] = useState(0);
  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    title?: string;
    subtitle?: string;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const aiTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const animRafRef = useRef<number | null>(null);
  const state = history[history.length - 1];

  const stopMoveAnim = useCallback(() => {
    if (animRafRef.current !== null) {
      cancelAnimationFrame(animRafRef.current);
      animRafRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      if (aiTimerRef.current) clearTimeout(aiTimerRef.current);
      if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
      stopMoveAnim();
    };
  }, [stopMoveAnim]);

  const status: GameStatus = useMemo(() => getGameStatus(state), [state]);

  useAppStatePause(() => {
    if (aiTimerRef.current) clearTimeout(aiTimerRef.current);
    if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    stopMoveAnim();
    setMovingAnim(null);
    setIsAIThinking(false);
    setOverlay((prev) => (prev.visible ? prev : { visible: true, mode: 'paused' }));
  }, !overlay.visible && status.state === 'playing');

  const legalMoves = useMemo(() => {
    if (!selected || status.state !== 'playing' || movingAnim) return [];
    return getLegalMovesForSquare(state, selected.r, selected.c);
  }, [movingAnim, selected, state, status.state]);

  const checkKingCoord = useMemo(() => {
    if (status.state === 'playing' && status.inCheck) {
      return findKing(state.board, state.turn);
    }
    if (status.state === 'checkmate') {
      const loser = status.winner === 'w' ? 'b' : 'w';
      return findKing(state.board, loser);
    }
    return null;
  }, [state.board, state.turn, status]);

  const handleGameEndCheck = useCallback(
    (nextState: ChessState) => {
      const nextStatus = getGameStatus(nextState);
      if (nextStatus.state === 'playing') {
        if (nextStatus.inCheck) AudioService.playEffect('select');
        return false;
      }

      if (nextStatus.state === 'checkmate') {
        const playerWon = mode === 'pvp' || nextStatus.winner === 'w';
        const finalScore = playerWon ? 250 + Math.max(0, 80 - history.length) : 50;
        const coinsEarned = playerWon ? 60 : 10;
        setScore(finalScore);
        if (playerWon) setShowConfetti(true);
        AudioService.playEffect(playerWon ? 'victory' : 'gameover');
        recordGameResult({
          gameId: 'chess',
          score: finalScore,
          coinsEarned,
          won: playerWon,
        });
        setOverlay({
          visible: true,
          mode: playerWon ? 'victory' : 'gameover',
          title: 'Checkmate!',
          subtitle:
            nextStatus.winner === 'w'
              ? mode === 'ai'
                ? 'Brilliant strategy! White wins against Blinzo AI!'
                : 'White wins by Checkmate!'
              : mode === 'ai'
                ? 'Black (AI) delivered Checkmate. Try a rematch!'
                : 'Black wins by Checkmate!',
          coinsEarned,
        });
      } else {
        setScore(100);
        AudioService.playEffect('select');
        recordGameResult({
          gameId: 'chess',
          score: 100,
          coinsEarned: 20,
          won: false,
        });
        setOverlay({
          visible: true,
          mode: 'gameover',
          title: nextStatus.state === 'stalemate' ? 'Stalemate!' : 'Draw!',
          subtitle:
            nextStatus.state === 'stalemate'
              ? 'No legal moves left without being in check — game ends in a draw.'
              : 'Draw by insufficient material or 50-move rule.',
          coinsEarned: 20,
        });
      }
      return true;
    },
    [history.length, mode, recordGameResult]
  );

  /**
   * Frame-by-frame smooth swinging piece animation from `move.from` to `move.to`.
   */
  const executeAnimatedMove = useCallback(
    (move: ChessMove) => {
      const movingPiece = state.board[move.from.r][move.from.c];
      if (!movingPiece) return;

      const nextState = applyMove(state, move);
      setSelected(null);
      setPendingPromo(null);
      setHistory((prev) => [...prev, nextState]);

      stopMoveAnim();
      const durationMs = 320;
      const startMs = Date.now();

      const step = () => {
        const elapsed = Date.now() - startMs;
        const rawT = Math.min(1, elapsed / durationMs);
        // Smooth ease-in-out
        const eased =
          rawT < 0.5 ? 2 * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 2) / 2;

        if (rawT < 1) {
          setMovingAnim({
            piece: {
              color: movingPiece.color,
              type: move.promotion ?? movingPiece.type,
            },
            from: move.from,
            to: move.to,
            progress: eased,
          });
          animRafRef.current = requestAnimationFrame(step);
        } else {
          setMovingAnim(null);
          AudioService.playEffect(move.captured ? 'coin' : 'tap');
          handleGameEndCheck(nextState);
        }
      };

      setMovingAnim({
        piece: movingPiece,
        from: move.from,
        to: move.to,
        progress: 0,
      });
      animRafRef.current = requestAnimationFrame(step);
    },
    [handleGameEndCheck, state, stopMoveAnim]
  );

  // Trigger AI move when it's Black's turn in 'ai' mode
  useEffect(() => {
    if (
      mode !== 'ai' ||
      state.turn !== 'b' ||
      status.state !== 'playing' ||
      overlay.visible ||
      pendingPromo ||
      movingAnim
    ) {
      return;
    }

    setIsAIThinking(true);
    aiTimerRef.current = setTimeout(() => {
      const aiMove = chooseBestAIMove(state);
      setIsAIThinking(false);
      if (aiMove) {
        executeAnimatedMove(aiMove);
      }
    }, 240);

    return () => {
      if (aiTimerRef.current) clearTimeout(aiTimerRef.current);
    };
  }, [executeAnimatedMove, mode, movingAnim, overlay.visible, pendingPromo, state, status.state]);

  const handleSquarePress = (r: number, c: number) => {
    if (
      overlay.visible ||
      status.state !== 'playing' ||
      isAIThinking ||
      pendingPromo ||
      movingAnim
    ) {
      return;
    }
    if (mode === 'ai' && state.turn === 'b') return;

    const clickedPiece = state.board[r][c];

    if (selected) {
      const matchingMoves = legalMoves.filter((m) => m.to.r === r && m.to.c === c);
      if (matchingMoves.length > 0) {
        if (matchingMoves.length > 1 && matchingMoves[0].promotion) {
          setPendingPromo(matchingMoves);
          return;
        }
        executeAnimatedMove(matchingMoves[0]);
        return;
      }
    }

    if (clickedPiece && clickedPiece.color === state.turn) {
      AudioService.playEffect('tap');
      setHintMove(null);
      setSelected({ r, c });
    } else {
      setSelected(null);
    }
  };

  const resetGame = (newMode = mode, showIntro = false) => {
    if (aiTimerRef.current) clearTimeout(aiTimerRef.current);
    if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    stopMoveAnim();
    setMode(newMode);
    setHintMove(null);
    setHistory([createInitialChessState()]);
    setSelected(null);
    setPendingPromo(null);
    setMovingAnim(null);
    setIsAIThinking(false);
    setShowConfetti(false);
    setScore(0);
    setOverlay({ visible: showIntro, mode: 'intro' });
  };

  const handleUndo = () => {
    if (isAIThinking || overlay.visible || movingAnim) return;
    const stepBack = mode === 'ai' ? 2 : 1;
    if (history.length <= stepBack) return;
    AudioService.playEffect('tap');
    setHintMove(null);
    setHistory((prev) => prev.slice(0, prev.length - stepBack));
    setSelected(null);
  };

  const handleHint = () => {
    if (isAIThinking || overlay.visible || movingAnim || status.state !== 'playing') return;
    if (mode === 'ai' && state.turn === 'b') return;
    const best = chooseBestAIMove(state);
    if (!best) return;
    AudioService.playEffect('tap');
    setHintMove(best);
    setSelected(best.from);
    if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    hintTimerRef.current = setTimeout(() => setHintMove(null), 2200);
  };

  const whiteCapturedPts = state.capturedBlack.reduce((sum, p) => sum + PIECE_VALUE[p.type], 0);
  const blackCapturedPts = state.capturedWhite.reduce((sum, p) => sum + PIECE_VALUE[p.type], 0);
  const whiteAdv = whiteCapturedPts - blackCapturedPts;
  const blackAdv = blackCapturedPts - whiteCapturedPts;

  const renderCapturedRow = (pieces: ChessPiece[], label: string, advantage: number) => (
    <View style={styles.playerBar}>
      <View style={styles.playerLabelRow}>
        <Text style={styles.playerLabel}>{label}</Text>
        {advantage > 0 ? (
          <View style={styles.advBadge}>
            <Text style={styles.advBadgeText}>+{advantage}</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.capturedText} numberOfLines={1}>
        {pieces.length > 0
          ? pieces.map((p) => PIECE_GLYPH[p.color][p.type]).join(' ')
          : '—'}
      </Text>
    </View>
  );

  // Compute flying swinging piece transform
  const flyingStyle = useMemo(() => {
    if (!movingAnim) return null;
    const { from, to, progress } = movingAnim;
    const fromR = flipped ? 7 - from.r : from.r;
    const fromC = flipped ? 7 - from.c : from.c;
    const toR = flipped ? 7 - to.r : to.r;
    const toC = flipped ? 7 - to.c : to.c;
    const x = (fromC + (toC - fromC) * progress) * CELL_SIZE + 4;
    const y = (fromR + (toR - fromR) * progress) * CELL_SIZE + 4;
    const arcLift = -Math.sin(progress * Math.PI) * 14;
    const scaleLift = 1 + Math.sin(progress * Math.PI) * 0.24;
    const swingDeg = Math.sin(progress * Math.PI * 2.5) * 16;
    return {
      left: x,
      top: y + arcLift,
      transform: [{ scale: scaleLift }, { rotate: `${swingDeg}deg` }],
    };
  }, [flipped, movingAnim]);

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="Blinzo Chess"
          levelLabel={
            status.state === 'playing' && status.inCheck
              ? 'CHECK!'
              : state.turn === 'w'
                ? 'WHITE TURN'
                : isAIThinking
                  ? 'AI THINKING...'
                  : 'BLACK TURN'
          }
          score={score}
          accentColor={
            status.state === 'playing' && status.inCheck ? Colors.coral : Colors.electricBlue
          }
          onPause={() => setOverlay({ visible: true, mode: 'paused' })}
          onRestart={() => resetGame(mode, false)}
        />

        {/* Mode, Flip, Hint & Undo Controls */}
        <View style={styles.toolbar}>
          <View style={styles.modeSwitch}>
            <Pressable
              onPress={() => resetGame('ai', false)}
              style={[styles.modeBtn, mode === 'ai' ? styles.modeBtnActive : null]}
            >
              <Text style={[styles.modeText, mode === 'ai' ? styles.modeTextActive : null]}>
                vs AI
              </Text>
            </Pressable>
            <Pressable
              onPress={() => resetGame('pvp', false)}
              style={[styles.modeBtn, mode === 'pvp' ? styles.modeBtnActive : null]}
            >
              <Text style={[styles.modeText, mode === 'pvp' ? styles.modeTextActive : null]}>
                2 Players
              </Text>
            </Pressable>
          </View>

          <View style={styles.toolbarRight}>
            <Pressable
              onPress={() => {
                AudioService.playEffect('tap');
                setFlipped((f) => !f);
              }}
              style={styles.toolIconBtn}
            >
              <Ionicons name="swap-vertical" size={17} color={Colors.textPrimary} />
            </Pressable>
            <Pressable
              onPress={handleHint}
              disabled={isAIThinking || status.state !== 'playing' || (mode === 'ai' && state.turn === 'b')}
              style={[
                styles.toolIconBtn,
                (isAIThinking || status.state !== 'playing' || (mode === 'ai' && state.turn === 'b')) && { opacity: 0.45 },
              ]}
            >
              <Ionicons name="bulb" size={17} color="#D97706" />
            </Pressable>
            <BouncyButton
              label="Undo"
              size="sm"
              colors={['#FFFFFF', '#F1F5F9']}
              lipColor="#CBD5E1"
              textColor={Colors.textPrimary}
              disabled={history.length <= (mode === 'ai' ? 2 : 1) || isAIThinking || !!movingAnim}
              onPress={handleUndo}
            />
          </View>
        </View>

        <View style={styles.centerArea}>
          <ConfettiBurst active={showConfetti} />

          {flipped
            ? renderCapturedRow(state.capturedBlack, mode === 'ai' ? 'White (You)' : 'White (P1)', whiteAdv)
            : renderCapturedRow(state.capturedWhite, mode === 'ai' ? 'Black (AI)' : 'Black (P2)', blackAdv)}

          {/* 3D Beveled Walnut & Maple Wood 8x8 Chessboard */}
          <View
            style={[
              styles.boardFrame,
              Shadows.floating,
              { width: CELL_SIZE * 8 + 8, height: CELL_SIZE * 8 + 14 },
            ]}
          >
            {Array.from({ length: 8 }).map((_, displayR) => {
              const r = flipped ? 7 - displayR : displayR;
              const row = state.board[r];
              return (
                <View key={displayR} style={styles.boardRow}>
                  {Array.from({ length: 8 }).map((__, displayC) => {
                    const c = flipped ? 7 - displayC : displayC;
                    const piece = row[c];
                    const isLight = (r + c) % 2 === 0;
                    const isSelected = selected?.r === r && selected?.c === c;
                    const isHint =
                      (hintMove?.from.r === r && hintMove?.from.c === c) ||
                      (hintMove?.to.r === r && hintMove?.to.c === c);
                    const isLastMove =
                      (state.lastMove?.from.r === r && state.lastMove?.from.c === c) ||
                      (state.lastMove?.to.r === r && state.lastMove?.to.c === c);
                    const isCheckKing = checkKingCoord?.r === r && checkKingCoord?.c === c;
                    const legalTarget = legalMoves.find((m) => m.to.r === r && m.to.c === c);
                    const hideArrivingPiece =
                      movingAnim && movingAnim.to.r === r && movingAnim.to.c === c;

                    return (
                      <Pressable
                        key={displayC}
                        onPress={() => handleSquarePress(r, c)}
                        style={[
                          styles.cell,
                          {
                            width: CELL_SIZE,
                            height: CELL_SIZE,
                            backgroundColor: isCheckKing
                              ? '#FCA5A5'
                              : isHint
                                ? isLight
                                  ? '#86EFAC'
                                  : '#22C55E'
                                : isSelected
                                  ? '#F7EC74'
                                  : isLastMove
                                    ? isLight
                                      ? '#F5F682'
                                      : '#BACB2B'
                                    : isLight
                                      ? '#F0D9B5'
                                      : '#B58863',
                          },
                        ]}
                      >
                        {displayC === 0 ? (
                          <Text style={[styles.coordRank, { color: isLight ? '#7C5338' : '#F0D9B5' }]}>
                            {8 - r}
                          </Text>
                        ) : null}
                        {displayR === 7 ? (
                          <Text style={[styles.coordFile, { color: isLight ? '#7C5338' : '#F0D9B5' }]}>
                            {FILES[c]}
                          </Text>
                        ) : null}

                        {piece && !hideArrivingPiece ? (
                          <SelectedPieceWrapper isSelected={isSelected}>
                            <ChessPiece3D
                              color={piece.color}
                              type={piece.type}
                              size={Math.floor(CELL_SIZE * 0.88)}
                            />
                          </SelectedPieceWrapper>
                        ) : null}

                        {legalTarget ? (
                          <View
                            pointerEvents="none"
                            style={piece ? styles.captureRing : styles.moveDot}
                          />
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              );
            })}

            {/* Frame-by-Frame Flying & Swinging Piece Overlay */}
            {movingAnim && flyingStyle ? (
              <View
                pointerEvents="none"
                style={[
                  styles.flyingPieceWrap,
                  { width: CELL_SIZE, height: CELL_SIZE },
                  flyingStyle,
                ]}
              >
                <ChessPiece3D
                  color={movingAnim.piece.color}
                  type={movingAnim.piece.type}
                  size={Math.floor(CELL_SIZE * 0.92)}
                />
              </View>
            ) : null}
          </View>

          {flipped
            ? renderCapturedRow(state.capturedWhite, mode === 'ai' ? 'Black (AI)' : 'Black (P2)', blackAdv)
            : renderCapturedRow(state.capturedBlack, mode === 'ai' ? 'White (You)' : 'White (P1)', whiteAdv)}
        </View>

        {/* Pawn Promotion Picker Modal */}
        <Modal visible={!!pendingPromo} transparent animationType="fade">
          <View style={styles.promoBackdrop}>
            <View style={[styles.promoCard, Shadows.floating]}>
              <Text style={[Typography.cardTitle, styles.promoTitle]}>Promote Pawn</Text>
              <Text style={styles.promoSub}>Choose a 3D piece to promote to:</Text>
              <View style={styles.promoRow}>
                {(['q', 'r', 'b', 'n'] as const).map((type) => {
                  const mv = pendingPromo?.find((m) => m.promotion === type);
                  if (!mv) return null;
                  return (
                    <Pressable
                      key={type}
                      onPress={() => executeAnimatedMove(mv)}
                      style={styles.promoBtn}
                    >
                      <ChessPiece3D color={state.turn} type={type} size={44} />
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>
        </Modal>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={
            overlay.title ??
            (overlay.mode === 'intro' ? 'Blinzo Chess' : 'Game Paused')
          }
          subtitle={
            overlay.subtitle ??
            (overlay.mode === 'intro'
              ? '3D sculpted chess pieces with smooth swinging moves! Full rules: Castling, En Passant, Promotion, Check & Checkmate.'
              : 'Resume your match or start a fresh board.')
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
              resetGame(mode, false);
            }
          }}
          secondaryLabel={overlay.mode === 'paused' ? 'Restart Match' : undefined}
          onSecondary={overlay.mode === 'paused' ? () => resetGame(mode, false) : undefined}
          tertiaryLabel={overlay.mode !== 'intro' ? 'Back to Hub' : undefined}
          onTertiary={overlay.mode !== 'intro' ? () => router.back() : undefined}
        />
      </SafeAreaView>
    </UniverseBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.xs,
  },
  modeSwitch: {
    flexDirection: 'row',
    backgroundColor: Colors.surface,
    borderRadius: Radii.pill,
    padding: 3,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
  },
  modeBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  modeBtnActive: {
    backgroundColor: Colors.electricBlue,
  },
  modeText: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  modeTextActive: {
    color: Colors.cardLight,
  },
  centerArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
  },
  playerBar: {
    width: CELL_SIZE * 8 + 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.surface,
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: Radii.md,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
    marginVertical: 6,
  },
  playerLabel: {
    ...Typography.caption,
    color: Colors.textPrimary,
    marginRight: Spacing.sm,
  },
  capturedText: {
    flex: 1,
    textAlign: 'right',
    fontSize: 15,
    color: Colors.textSecondary,
  },
  toolbarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  toolIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.surface,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playerLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  advBadge: {
    backgroundColor: '#16A34A',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: Radii.pill,
  },
  advBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  boardFrame: {
    backgroundColor: '#4A2C1D',
    padding: 4,
    paddingBottom: 10,
    borderRadius: Radii.md,
    borderWidth: 1.5,
    borderColor: '#7C5338',
    borderBottomWidth: 5,
    borderBottomColor: '#2D1910',
  },
  boardRow: {
    flexDirection: 'row',
  },
  cell: {
    alignItems: 'center',
    justifyContent: 'center',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.22)',
  },
  coordRank: {
    position: 'absolute',
    top: 2,
    left: 3,
    fontSize: 9,
    fontWeight: '800',
  },
  coordFile: {
    position: 'absolute',
    bottom: 1,
    right: 3,
    fontSize: 9,
    fontWeight: '800',
  },
  flyingPieceWrap: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 30,
  },
  moveDot: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: 'rgba(20, 33, 61, 0.35)',
  },
  captureRing: {
    position: 'absolute',
    width: CELL_SIZE - 8,
    height: CELL_SIZE - 8,
    borderRadius: (CELL_SIZE - 8) / 2,
    borderWidth: 3,
    borderColor: Colors.coral,
  },
  promoBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  promoCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    padding: Spacing.xl,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
  },
  promoTitle: {
    color: Colors.textPrimary,
  },
  promoSub: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginTop: 4,
    marginBottom: Spacing.md,
  },
  promoRow: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  promoBtn: {
    width: 58,
    height: 58,
    borderRadius: Radii.md,
    backgroundColor: Colors.backgroundElevated,
    borderWidth: 1.5,
    borderColor: Colors.electricBlueLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
