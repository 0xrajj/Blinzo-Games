export interface ZooPuzzle {
  level: number;
  size: 4 | 6 | 9;
  boxRows: number;
  boxCols: number;
  label: string;
  solution: number[][];
  givens: boolean[][];
  board: number[][];
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rand: () => number): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

function createCanonicalBase(size: 4 | 6 | 9, boxRows: number, boxCols: number): number[][] {
  const grid: number[][] = [];
  for (let r = 0; r < size; r++) {
    const row: number[] = [];
    for (let c = 0; c < size; c++) {
      // Standard cyclic shift Sudoku pattern guaranteed valid for every row, col, and box
      const val = (boxCols * (r % boxRows) + Math.floor(r / boxRows) + c) % size;
      row.push(val);
    }
    grid.push(row);
  }
  return grid;
}

/**
 * Generates one of 100 unique, always-solvable Animal Sudoku levels.
 * Levels 1–20:  4x4 Mini Zoo (2x2 pens)
 * Levels 21–55: 6x6 Backyard (2x3 pens)
 * Levels 56–100: 9x9 Grand Zoo (3x3 pens)
 */
export function generateZooPuzzle(level: number, forcedSize?: 4 | 6 | 9): ZooPuzzle {
  const clamped = Math.max(1, Math.min(100, level));
  const rand = mulberry32(clamped * 7919 + 424242 + (forcedSize ?? 0) * 131);

  let size: 4 | 6 | 9 = forcedSize ?? 4;
  let boxRows = 2;
  let boxCols = 2;
  let label = 'Mini Zoo';
  let clueRatio = 0.56;

  if (!forcedSize) {
    if (clamped <= 20) size = 4;
    else if (clamped <= 55) size = 6;
    else size = 9;
  }

  if (size === 4) {
    boxRows = 2;
    boxCols = 2;
    label = 'Mini Zoo 4×4';
    clueRatio = 0.62 - ((clamped - 1) / 100) * 0.16;
  } else if (size === 6) {
    boxRows = 2;
    boxCols = 3;
    label = 'Backyard 6×6';
    clueRatio = 0.54 - ((clamped - 1) / 100) * 0.14;
  } else {
    boxRows = 3;
    boxCols = 3;
    label = 'Grand Zoo 9×9';
    clueRatio = 0.5 - ((clamped - 1) / 100) * 0.12;
  }

  let grid = createCanonicalBase(size, boxRows, boxCols);

  // Permute rows within each horizontal band
  const bandCount = size / boxRows;
  let newRows: number[][] = [];
  const bandOrder = shuffle(
    Array.from({ length: bandCount }, (_, i) => i),
    rand
  );
  for (const b of bandOrder) {
    const indices = shuffle(
      Array.from({ length: boxRows }, (_, i) => b * boxRows + i),
      rand
    );
    for (const rIdx of indices) newRows.push(grid[rIdx]);
  }
  grid = newRows;

  // Permute cols within each vertical stack
  const stackCount = size / boxCols;
  const colOrder: number[] = [];
  const stackOrder = shuffle(
    Array.from({ length: stackCount }, (_, i) => i),
    rand
  );
  for (const s of stackOrder) {
    const indices = shuffle(
      Array.from({ length: boxCols }, (_, i) => s * boxCols + i),
      rand
    );
    colOrder.push(...indices);
  }
  grid = grid.map((row) => colOrder.map((c) => row[c]));

  // Randomly permute animal identities
  const symMap = shuffle(
    Array.from({ length: size }, (_, i) => i),
    rand
  );
  const solution = grid.map((row) => row.map((v) => symMap[v]));

  // Pick givens
  const totalCells = size * size;
  const targetGivens = Math.max(size + 2, Math.round(totalCells * clueRatio));
  const coords = shuffle(
    Array.from({ length: totalCells }, (_, i) => [Math.floor(i / size), i % size] as [number, number]),
    rand
  );

  const givens = Array.from({ length: size }, () => Array(size).fill(false));
  const board = Array.from({ length: size }, () => Array(size).fill(-1));

  for (let i = 0; i < targetGivens; i++) {
    const [r, c] = coords[i];
    givens[r][c] = true;
    board[r][c] = solution[r][c];
  }

  return {
    level: clamped,
    size,
    boxRows,
    boxCols,
    label,
    solution,
    givens,
    board,
  };
}

/**
 * Returns every cell [r, c] currently conflicting with placing `animalId` at (row, col).
 */
export function findConflicts(
  board: number[][],
  row: number,
  col: number,
  animalId: number,
  size: number,
  boxRows: number,
  boxCols: number
): Array<[number, number]> {
  const conflicts: Array<[number, number]> = [];
  const seen = new Set<string>();
  const add = (r: number, c: number) => {
    const k = `${r},${c}`;
    if (!seen.has(k) && !(r === row && c === col)) {
      seen.add(k);
      conflicts.push([r, c]);
    }
  };

  for (let i = 0; i < size; i++) {
    if (board[row][i] === animalId) add(row, i);
    if (board[i][col] === animalId) add(i, col);
  }
  const br = Math.floor(row / boxRows) * boxRows;
  const bc = Math.floor(col / boxCols) * boxCols;
  for (let r = br; r < br + boxRows; r++) {
    for (let c = bc; c < bc + boxCols; c++) {
      if (board[r][c] === animalId) add(r, c);
    }
  }
  return conflicts;
}
