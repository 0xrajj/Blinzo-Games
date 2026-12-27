import { Colors } from '@/theme';
import { ArrowDirection, ArrowLevel, ArrowTile } from './types';

const TILE_PALETTE = [
  Colors.cyan,
  Colors.coral,
  Colors.mint,
  Colors.yellow,
  Colors.pink,
  Colors.orange,
  Colors.purpleLight,
];

function makeArrow(
  id: string,
  row: number,
  col: number,
  direction: ArrowDirection,
  colorIdx: number
): ArrowTile {
  return {
    id,
    row,
    col,
    direction,
    color: TILE_PALETTE[colorIdx % TILE_PALETTE.length],
  };
}

export const ARROW_ESCAPE_LEVELS: ArrowLevel[] = [
  {
    id: 1,
    name: 'First Steps',
    gridSize: 3,
    maxMistakes: 3,
    baseCoins: 20,
    obstacles: [],
    arrows: [
      makeArrow('1a', 0, 1, 'up', 0),
      makeArrow('1b', 1, 1, 'up', 1),
      makeArrow('1c', 1, 2, 'right', 2),
      makeArrow('1d', 2, 1, 'left', 3),
    ],
  },
  {
    id: 2,
    name: 'Crossroads',
    gridSize: 3,
    maxMistakes: 3,
    baseCoins: 25,
    obstacles: [{ row: 1, col: 1 }],
    arrows: [
      makeArrow('2a', 0, 0, 'right', 0),
      makeArrow('2b', 0, 2, 'up', 1),
      makeArrow('2c', 2, 0, 'up', 2),
      makeArrow('2d', 2, 2, 'left', 4),
      makeArrow('2e', 1, 0, 'left', 5),
    ],
  },
  {
    id: 3,
    name: 'Crystal Gate',
    gridSize: 4,
    maxMistakes: 3,
    baseCoins: 30,
    obstacles: [
      { row: 1, col: 1 },
      { row: 2, col: 2 },
    ],
    arrows: [
      makeArrow('3a', 0, 1, 'right', 0),
      makeArrow('3b', 0, 2, 'up', 1),
      makeArrow('3c', 1, 2, 'up', 2),
      makeArrow('3d', 2, 1, 'down', 3),
      makeArrow('3e', 3, 1, 'left', 4),
      makeArrow('3f', 3, 3, 'up', 5),
    ],
  },
  {
    id: 4,
    name: 'Domino Chain',
    gridSize: 4,
    maxMistakes: 3,
    baseCoins: 35,
    obstacles: [{ row: 0, col: 0 }],
    arrows: [
      makeArrow('4a', 0, 3, 'right', 0),
      makeArrow('4b', 0, 2, 'right', 1),
      makeArrow('4c', 1, 2, 'up', 2),
      makeArrow('4d', 1, 1, 'right', 3),
      makeArrow('4e', 2, 1, 'up', 4),
      makeArrow('4f', 2, 0, 'right', 5),
      makeArrow('4g', 3, 0, 'left', 6),
    ],
  },
  {
    id: 5,
    name: 'Twin Pillars',
    gridSize: 4,
    maxMistakes: 3,
    baseCoins: 40,
    obstacles: [
      { row: 1, col: 1 },
      { row: 1, col: 2 },
    ],
    arrows: [
      makeArrow('5a', 0, 1, 'left', 0),
      makeArrow('5b', 0, 0, 'down', 1),
      makeArrow('5c', 2, 0, 'down', 2),
      makeArrow('5d', 3, 0, 'right', 3),
      makeArrow('5e', 3, 2, 'down', 4),
      makeArrow('5f', 2, 2, 'down', 5),
      makeArrow('5g', 2, 3, 'left', 6),
      makeArrow('5h', 0, 3, 'down', 0),
    ],
  },
  {
    id: 6,
    name: 'Spiral Escape',
    gridSize: 4,
    maxMistakes: 3,
    baseCoins: 45,
    obstacles: [
      { row: 0, col: 3 },
      { row: 3, col: 0 },
    ],
    arrows: [
      makeArrow('6a', 0, 1, 'up', 0),
      makeArrow('6b', 1, 1, 'up', 1),
      makeArrow('6c', 1, 2, 'left', 2),
      makeArrow('6d', 2, 2, 'up', 3),
      makeArrow('6e', 2, 3, 'left', 4),
      makeArrow('6f', 3, 3, 'right', 5),
      makeArrow('6g', 3, 2, 'right', 6),
      makeArrow('6h', 1, 0, 'up', 1),
      makeArrow('6i', 2, 0, 'up', 2),
    ],
  },
  {
    id: 7,
    name: 'Nebula Grid',
    gridSize: 5,
    maxMistakes: 3,
    baseCoins: 50,
    obstacles: [
      { row: 2, col: 2 },
      { row: 0, col: 2 },
      { row: 4, col: 2 },
    ],
    arrows: [
      makeArrow('7a', 0, 4, 'right', 0),
      makeArrow('7b', 0, 3, 'right', 1),
      makeArrow('7c', 1, 3, 'up', 2),
      makeArrow('7d', 1, 1, 'right', 3),
      makeArrow('7e', 1, 0, 'right', 4),
      makeArrow('7f', 2, 0, 'up', 5),
      makeArrow('7g', 3, 0, 'up', 6),
      makeArrow('7h', 3, 1, 'left', 0),
      makeArrow('7i', 4, 1, 'up', 1),
      makeArrow('7j', 3, 4, 'right', 2),
      makeArrow('7k', 4, 4, 'up', 3),
    ],
  },
  {
    id: 8,
    name: 'Pinwheel',
    gridSize: 5,
    maxMistakes: 3,
    baseCoins: 55,
    obstacles: [
      { row: 1, col: 1 },
      { row: 1, col: 3 },
      { row: 3, col: 1 },
      { row: 3, col: 3 },
    ],
    arrows: [
      makeArrow('8a', 0, 2, 'up', 0),
      makeArrow('8b', 2, 2, 'up', 1),
      makeArrow('8c', 2, 4, 'right', 2),
      makeArrow('8d', 2, 3, 'right', 3),
      makeArrow('8e', 2, 0, 'left', 4),
      makeArrow('8f', 2, 1, 'left', 5),
      makeArrow('8g', 4, 2, 'down', 6),
      makeArrow('8h', 3, 2, 'down', 0),
      makeArrow('8i', 0, 0, 'up', 1),
      makeArrow('8j', 0, 4, 'right', 2),
      makeArrow('8k', 4, 0, 'left', 3),
      makeArrow('8l', 4, 4, 'down', 4),
    ],
  },
  {
    id: 9,
    name: 'Crystal Maze',
    gridSize: 5,
    maxMistakes: 3,
    baseCoins: 65,
    obstacles: [
      { row: 0, col: 1 },
      { row: 2, col: 0 },
      { row: 2, col: 4 },
      { row: 4, col: 3 },
    ],
    arrows: [
      makeArrow('9a', 0, 0, 'left', 0),
      makeArrow('9b', 1, 0, 'up', 1),
      makeArrow('9c', 1, 2, 'up', 2),
      makeArrow('9d', 0, 2, 'up', 3),
      makeArrow('9e', 0, 3, 'right', 4),
      makeArrow('9f', 0, 4, 'right', 5),
      makeArrow('9g', 1, 4, 'up', 6),
      makeArrow('9h', 2, 2, 'up', 0),
      makeArrow('9i', 3, 2, 'up', 1),
      makeArrow('9j', 3, 1, 'right', 2),
      makeArrow('9k', 4, 1, 'left', 3),
      makeArrow('9l', 3, 3, 'up', 4),
      makeArrow('9m', 4, 4, 'right', 5),
    ],
  },
  {
    id: 10,
    name: 'Grand Finale',
    gridSize: 6,
    maxMistakes: 3,
    baseCoins: 80,
    obstacles: [
      { row: 1, col: 1 },
      { row: 1, col: 4 },
      { row: 4, col: 1 },
      { row: 4, col: 4 },
      { row: 2, col: 2 },
    ],
    arrows: [
      makeArrow('10a', 0, 2, 'up', 0),
      makeArrow('10b', 0, 3, 'up', 1),
      makeArrow('10c', 1, 2, 'up', 2),
      makeArrow('10d', 1, 3, 'up', 3),
      makeArrow('10e', 2, 3, 'up', 4),
      makeArrow('10f', 2, 4, 'right', 5),
      makeArrow('10g', 2, 5, 'up', 6),
      makeArrow('10h', 3, 5, 'up', 0),
      makeArrow('10i', 3, 3, 'right', 1),
      makeArrow('10j', 3, 2, 'right', 2),
      makeArrow('10k', 3, 1, 'right', 3),
      makeArrow('10l', 3, 0, 'right', 4),
      makeArrow('10m', 4, 0, 'up', 5),
      makeArrow('10n', 5, 0, 'up', 6),
      makeArrow('10o', 5, 2, 'down', 0),
      makeArrow('10p', 4, 2, 'down', 1),
      makeArrow('10q', 4, 3, 'down', 2),
      makeArrow('10r', 5, 3, 'down', 3),
    ],
  },
];

function mulberry32AE(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const EXTRA_NAMES = [
  'Spiral Gate',
  'Crosswind',
  'Twin Lock',
  'Orbit Shift',
  'Cipher Grid',
  'Prism Turn',
  'Apex Maze',
  'Horizon',
  'Vault Path',
  'Starfield',
];

const ALL_DIRS: ArrowDirection[] = ['up', 'right', 'down', 'left'];
const DIR_VEC: Record<ArrowDirection, { dr: number; dc: number }> = {
  up: { dr: -1, dc: 0 },
  right: { dr: 0, dc: 1 },
  down: { dr: 1, dc: 0 },
  left: { dr: 0, dc: -1 },
};

// Deterministically generate guaranteed-solvable Levels 11..100
for (let lvlId = 11; lvlId <= 100; lvlId++) {
  const rand = mulberry32AE(lvlId * 9311 + 401);
  const gridSize = lvlId <= 30 ? 4 : lvlId <= 65 ? 5 : 6;
  const targetArrows = Math.min(
    gridSize * gridSize - 4,
    gridSize === 4 ? 9 + Math.floor(rand() * 3) : gridSize === 5 ? 14 + Math.floor(rand() * 4) : 19 + Math.floor(rand() * 6)
  );
  const obstacleCount = gridSize === 4 ? 1 + (lvlId % 2) : gridSize === 5 ? 2 + (lvlId % 2) : 3 + (lvlId % 3);

  const occupied = Array.from({ length: gridSize }, () => Array(gridSize).fill(false));
  const obstacles: Array<{ row: number; col: number }> = [];

  for (let i = 0; i < obstacleCount * 6 && obstacles.length < obstacleCount; i++) {
    const r = Math.floor(rand() * gridSize);
    const c = Math.floor(rand() * gridSize);
    if (occupied[r][c]) continue;
    occupied[r][c] = true;
    obstacles.push({ row: r, col: c });
  }

  // Place arrows one by one only where their ray to the edge is currently clear
  // (reverse removal order is guaranteed 100% solvable!)
  const arrows: ArrowTile[] = [];
  for (let attempt = 0; attempt < gridSize * gridSize * 12 && arrows.length < targetArrows; attempt++) {
    const r = Math.floor(rand() * gridSize);
    const c = Math.floor(rand() * gridSize);
    if (occupied[r][c]) continue;

    const dirs = [...ALL_DIRS].sort(() => rand() - 0.5);
    let pickedDir: ArrowDirection | null = null;
    for (const d of dirs) {
      const { dr, dc } = DIR_VEC[d];
      let rr = r + dr;
      let cc = c + dc;
      let clear = true;
      while (rr >= 0 && rr < gridSize && cc >= 0 && cc < gridSize) {
        if (occupied[rr][cc]) {
          clear = false;
          break;
        }
        rr += dr;
        cc += dc;
      }
      if (clear) {
        pickedDir = d;
        break;
      }
    }
    if (!pickedDir) continue;

    occupied[r][c] = true;
    arrows.push(makeArrow(`${lvlId}_${arrows.length}`, r, c, pickedDir, arrows.length + lvlId));
  }

  ARROW_ESCAPE_LEVELS.push({
    id: lvlId,
    name: `${EXTRA_NAMES[(lvlId - 11) % EXTRA_NAMES.length]} ${Math.floor((lvlId - 1) / 10) + 1}`,
    gridSize,
    maxMistakes: 3,
    baseCoins: 25 + Math.floor(lvlId / 5) * 5,
    obstacles,
    arrows,
  });
}
