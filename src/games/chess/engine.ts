export type PieceColor = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export interface ChessPiece {
  color: PieceColor;
  type: PieceType;
}

export type BoardGrid = (ChessPiece | null)[][];

export interface CastlingRights {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
}

export interface SquareCoord {
  r: number;
  c: number;
}

export interface ChessMove {
  from: SquareCoord;
  to: SquareCoord;
  promotion?: Exclude<PieceType, 'p' | 'k'>;
  isEnPassant?: boolean;
  isCastle?: 'K' | 'Q';
  captured?: ChessPiece | null;
}

export interface ChessState {
  board: BoardGrid;
  turn: PieceColor;
  castling: CastlingRights;
  enPassant: SquareCoord | null;
  halfMoveClock: number;
  capturedWhite: ChessPiece[];
  capturedBlack: ChessPiece[];
  lastMove: { from: SquareCoord; to: SquareCoord } | null;
}

export type GameStatus =
  | { state: 'playing'; inCheck: boolean }
  | { state: 'checkmate'; winner: PieceColor }
  | { state: 'stalemate' }
  | { state: 'draw_material' }
  | { state: 'draw_50' };

const PIECE_VALUE: Record<PieceType, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

export function createInitialChessState(): ChessState {
  const backRow: PieceType[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  const board: BoardGrid = Array.from({ length: 8 }, () => Array(8).fill(null));

  for (let c = 0; c < 8; c++) {
    board[0][c] = { color: 'b', type: backRow[c] };
    board[1][c] = { color: 'b', type: 'p' };
    board[6][c] = { color: 'w', type: 'p' };
    board[7][c] = { color: 'w', type: backRow[c] };
  }

  return {
    board,
    turn: 'w',
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    enPassant: null,
    halfMoveClock: 0,
    capturedWhite: [],
    capturedBlack: [],
    lastMove: null,
  };
}

function cloneBoard(board: BoardGrid): BoardGrid {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

export function findKing(board: BoardGrid, color: PieceColor): SquareCoord | null {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.color === color && p.type === 'k') {
        return { r, c };
      }
    }
  }
  return null;
}

export function isSquareAttacked(
  board: BoardGrid,
  r: number,
  c: number,
  byColor: PieceColor
): boolean {
  // Pawn attacks
  const pawnDir = byColor === 'w' ? 1 : -1;
  for (const dc of [-1, 1]) {
    const pr = r + pawnDir;
    const pc = c + dc;
    if (inBounds(pr, pc)) {
      const p = board[pr][pc];
      if (p && p.color === byColor && p.type === 'p') return true;
    }
  }

  // Knight attacks
  const knightOffsets = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  for (const [dr, dc] of knightOffsets) {
    const nr = r + dr;
    const nc = c + dc;
    if (inBounds(nr, nc)) {
      const p = board[nr][nc];
      if (p && p.color === byColor && p.type === 'n') return true;
    }
  }

  // King adjacency
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const kr = r + dr;
      const kc = c + dc;
      if (inBounds(kr, kc)) {
        const p = board[kr][kc];
        if (p && p.color === byColor && p.type === 'k') return true;
      }
    }
  }

  // Rook / Queen straight rays
  const straightDirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (const [dr, dc] of straightDirs) {
    let nr = r + dr;
    let nc = c + dc;
    while (inBounds(nr, nc)) {
      const p = board[nr][nc];
      if (p) {
        if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  // Bishop / Queen diagonal rays
  const diagDirs = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  for (const [dr, dc] of diagDirs) {
    let nr = r + dr;
    let nc = c + dc;
    while (inBounds(nr, nc)) {
      const p = board[nr][nc];
      if (p) {
        if (p.color === byColor && (p.type === 'b' || p.type === 'q')) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  return false;
}

export function isInCheck(board: BoardGrid, color: PieceColor): boolean {
  const king = findKing(board, color);
  if (!king) return false;
  const enemy: PieceColor = color === 'w' ? 'b' : 'w';
  return isSquareAttacked(board, king.r, king.c, enemy);
}

function generatePseudoMovesForSquare(state: ChessState, r: number, c: number): ChessMove[] {
  const piece = state.board[r][c];
  if (!piece || piece.color !== state.turn) return [];

  const moves: ChessMove[] = [];
  const enemy: PieceColor = piece.color === 'w' ? 'b' : 'w';

  if (piece.type === 'p') {
    const dir = piece.color === 'w' ? -1 : 1;
    const startRank = piece.color === 'w' ? 6 : 1;
    const promoRank = piece.color === 'w' ? 0 : 7;

    const oneR = r + dir;
    if (inBounds(oneR, c) && !state.board[oneR][c]) {
      if (oneR === promoRank) {
        for (const promo of ['q', 'r', 'b', 'n'] as const) {
          moves.push({ from: { r, c }, to: { r: oneR, c }, promotion: promo });
        }
      } else {
        moves.push({ from: { r, c }, to: { r: oneR, c } });
        const twoR = r + dir * 2;
        if (r === startRank && !state.board[twoR][c]) {
          moves.push({ from: { r, c }, to: { r: twoR, c } });
        }
      }
    }

    for (const dc of [-1, 1]) {
      const capR = r + dir;
      const capC = c + dc;
      if (!inBounds(capR, capC)) continue;
      const target = state.board[capR][capC];
      if (target && target.color === enemy) {
        if (capR === promoRank) {
          for (const promo of ['q', 'r', 'b', 'n'] as const) {
            moves.push({
              from: { r, c },
              to: { r: capR, c: capC },
              promotion: promo,
              captured: target,
            });
          }
        } else {
          moves.push({
            from: { r, c },
            to: { r: capR, c: capC },
            captured: target,
          });
        }
      } else if (
        state.enPassant &&
        state.enPassant.r === capR &&
        state.enPassant.c === capC
      ) {
        moves.push({
          from: { r, c },
          to: { r: capR, c: capC },
          isEnPassant: true,
          captured: { color: enemy, type: 'p' },
        });
      }
    }
  } else if (piece.type === 'n') {
    const offsets = [
      [-2, -1], [-2, 1], [-1, -2], [-1, 2],
      [1, -2], [1, 2], [2, -1], [2, 1],
    ];
    for (const [dr, dc] of offsets) {
      const nr = r + dr;
      const nc = c + dc;
      if (!inBounds(nr, nc)) continue;
      const target = state.board[nr][nc];
      if (!target || target.color === enemy) {
        moves.push({ from: { r, c }, to: { r: nr, c: nc }, captured: target });
      }
    }
  } else if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
    const dirs: number[][] = [];
    if (piece.type === 'b' || piece.type === 'q') {
      dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
    }
    if (piece.type === 'r' || piece.type === 'q') {
      dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
    }
    for (const [dr, dc] of dirs) {
      let nr = r + dr;
      let nc = c + dc;
      while (inBounds(nr, nc)) {
        const target = state.board[nr][nc];
        if (!target) {
          moves.push({ from: { r, c }, to: { r: nr, c: nc } });
        } else {
          if (target.color === enemy) {
            moves.push({ from: { r, c }, to: { r: nr, c: nc }, captured: target });
          }
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
  } else if (piece.type === 'k') {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (!inBounds(nr, nc)) continue;
        const target = state.board[nr][nc];
        if (!target || target.color === enemy) {
          moves.push({ from: { r, c }, to: { r: nr, c: nc }, captured: target });
        }
      }
    }

    // Castling
    const homeRank = piece.color === 'w' ? 7 : 0;
    if (r === homeRank && c === 4 && !isInCheck(state.board, piece.color)) {
      const canK = piece.color === 'w' ? state.castling.wK : state.castling.bK;
      const canQ = piece.color === 'w' ? state.castling.wQ : state.castling.bQ;

      if (
        canK &&
        !state.board[homeRank][5] &&
        !state.board[homeRank][6] &&
        state.board[homeRank][7]?.type === 'r' &&
        state.board[homeRank][7]?.color === piece.color &&
        !isSquareAttacked(state.board, homeRank, 5, enemy) &&
        !isSquareAttacked(state.board, homeRank, 6, enemy)
      ) {
        moves.push({ from: { r, c }, to: { r: homeRank, c: 6 }, isCastle: 'K' });
      }

      if (
        canQ &&
        !state.board[homeRank][3] &&
        !state.board[homeRank][2] &&
        !state.board[homeRank][1] &&
        state.board[homeRank][0]?.type === 'r' &&
        state.board[homeRank][0]?.color === piece.color &&
        !isSquareAttacked(state.board, homeRank, 3, enemy) &&
        !isSquareAttacked(state.board, homeRank, 2, enemy)
      ) {
        moves.push({ from: { r, c }, to: { r: homeRank, c: 2 }, isCastle: 'Q' });
      }
    }
  }

  return moves;
}

export function applyMove(state: ChessState, move: ChessMove): ChessState {
  const board = cloneBoard(state.board);
  const moving = board[move.from.r][move.from.c]!;
  const target = board[move.to.r][move.to.c];

  const capturedWhite = [...state.capturedWhite];
  const capturedBlack = [...state.capturedBlack];
  let capturedPiece: ChessPiece | null = target ? { ...target } : null;

  board[move.from.r][move.from.c] = null;

  if (move.isEnPassant) {
    const capR = move.from.r;
    const capC = move.to.c;
    capturedPiece = board[capR][capC] ? { ...board[capR][capC]! } : null;
    board[capR][capC] = null;
  }

  if (capturedPiece) {
    if (capturedPiece.color === 'w') capturedWhite.push(capturedPiece);
    else capturedBlack.push(capturedPiece);
  }

  board[move.to.r][move.to.c] = {
    color: moving.color,
    type: move.promotion ?? moving.type,
  };

  if (move.isCastle) {
    const rank = move.from.r;
    if (move.isCastle === 'K') {
      board[rank][5] = board[rank][7];
      board[rank][7] = null;
    } else {
      board[rank][3] = board[rank][0];
      board[rank][0] = null;
    }
  }

  // Update castling rights
  const castling = { ...state.castling };
  if (moving.type === 'k') {
    if (moving.color === 'w') {
      castling.wK = false;
      castling.wQ = false;
    } else {
      castling.bK = false;
      castling.bQ = false;
    }
  }
  if (moving.type === 'r') {
    if (move.from.r === 7 && move.from.c === 0) castling.wQ = false;
    if (move.from.r === 7 && move.from.c === 7) castling.wK = false;
    if (move.from.r === 0 && move.from.c === 0) castling.bQ = false;
    if (move.from.r === 0 && move.from.c === 7) castling.bK = false;
  }
  if (move.to.r === 7 && move.to.c === 0) castling.wQ = false;
  if (move.to.r === 7 && move.to.c === 7) castling.wK = false;
  if (move.to.r === 0 && move.to.c === 0) castling.bQ = false;
  if (move.to.r === 0 && move.to.c === 7) castling.bK = false;

  // En passant target
  let enPassant: SquareCoord | null = null;
  if (moving.type === 'p' && Math.abs(move.to.r - move.from.r) === 2) {
    enPassant = { r: (move.from.r + move.to.r) / 2, c: move.from.c };
  }

  const halfMoveClock =
    moving.type === 'p' || capturedPiece ? 0 : state.halfMoveClock + 1;

  return {
    board,
    turn: state.turn === 'w' ? 'b' : 'w',
    castling,
    enPassant,
    halfMoveClock,
    capturedWhite,
    capturedBlack,
    lastMove: { from: move.from, to: move.to },
  };
}

export function getLegalMovesForSquare(state: ChessState, r: number, c: number): ChessMove[] {
  const pseudo = generatePseudoMovesForSquare(state, r, c);
  const movingColor = state.turn;
  return pseudo.filter((mv) => {
    const next = applyMove(state, mv);
    return !isInCheck(next.board, movingColor);
  });
}

export function getAllLegalMoves(state: ChessState): ChessMove[] {
  const all: ChessMove[] = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = state.board[r][c];
      if (p && p.color === state.turn) {
        all.push(...getLegalMovesForSquare(state, r, c));
      }
    }
  }
  return all;
}

function isInsufficientMaterial(board: BoardGrid): boolean {
  const minors: Array<{ color: PieceColor; type: PieceType }> = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p || p.type === 'k') continue;
      if (p.type === 'p' || p.type === 'r' || p.type === 'q') return false;
      minors.push(p);
    }
  }
  return minors.length <= 1;
}

export function getGameStatus(state: ChessState): GameStatus {
  const legal = getAllLegalMoves(state);
  const check = isInCheck(state.board, state.turn);

  if (legal.length === 0) {
    if (check) {
      return { state: 'checkmate', winner: state.turn === 'w' ? 'b' : 'w' };
    }
    return { state: 'stalemate' };
  }
  if (state.halfMoveClock >= 100) return { state: 'draw_50' };
  if (isInsufficientMaterial(state.board)) return { state: 'draw_material' };

  return { state: 'playing', inCheck: check };
}

function evaluateBoard(board: BoardGrid): number {
  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) continue;
      const centerBonus = (3.5 - Math.abs(3.5 - r)) * 4 + (3.5 - Math.abs(3.5 - c)) * 4;
      const val = PIECE_VALUE[p.type] + (p.type !== 'k' ? centerBonus : 0);
      score += p.color === 'b' ? val : -val;
    }
  }
  return score;
}

/**
 * Fast depth-2 alpha-beta minimax AI for Black (or any turn) in offline play.
 */
export function chooseBestAIMove(state: ChessState): ChessMove | null {
  const moves = getAllLegalMoves(state);
  if (moves.length === 0) return null;

  // Prefer captures & promotions first for alpha-beta pruning speed
  moves.sort((a, b) => (b.captured ? 1 : 0) - (a.captured ? 1 : 0));

  let bestMove = moves[0];
  let bestScore = -Infinity;

  for (const mv of moves) {
    const afterAI = applyMove(state, mv);
    const replies = getAllLegalMoves(afterAI);

    let worstReply = Infinity;
    if (replies.length === 0) {
      worstReply = isInCheck(afterAI.board, afterAI.turn) ? 99999 : 0;
    } else {
      for (const rep of replies) {
        const afterPlayer = applyMove(afterAI, rep);
        const evalScore = evaluateBoard(afterPlayer.board);
        if (evalScore < worstReply) worstReply = evalScore;
        if (worstReply <= bestScore) break;
      }
    }

    const jitter = Math.random() * 6;
    if (worstReply + jitter > bestScore) {
      bestScore = worstReply + jitter;
      bestMove = mv;
    }
  }

  return bestMove;
}
