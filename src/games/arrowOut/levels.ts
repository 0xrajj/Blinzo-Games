export type ArrowDir = 'U' | 'D' | 'L' | 'R';

export interface GridPoint {
  r: number;
  c: number;
}

export interface ArrowEntity {
  id: string;
  /** Ordered from tail (index 0) to head (last index). Adjacent points differ by 1 step. */
  cells: GridPoint[];
  /** Exit direction the arrowhead points toward. */
  dir: ArrowDir;
}

export type ShapeName =
  | 'Square'
  | 'Diamond'
  | 'Cross'
  | 'Circle'
  | 'Heart'
  | 'Triangle'
  | 'Ring'
  | 'Arrow'
  | 'Star'
  | 'Hexagon'
  | 'Hourglass'
  | 'Shield'
  | 'Butterfly'
  | 'Crown'
  | 'Castle'
  | 'Labyrinth';

export interface ArrowOutLevel {
  level: number;
  rows: number;
  cols: number;
  shape: ShapeName;
  arrows: ArrowEntity[];
}

export const TOTAL_ARROW_OUT_LEVELS = 200;

export const DIR_DELTA: Record<ArrowDir, GridPoint> = {
  U: { r: -1, c: 0 },
  D: { r: 1, c: 0 },
  L: { r: 0, c: -1 },
  R: { r: 0, c: 1 },
};

const ALL_DIRS: ArrowDir[] = ['U', 'D', 'L', 'R'];

const SHAPE_SEQUENCE: ShapeName[] = [
  'Square',
  'Diamond',
  'Cross',
  'Circle',
  'Heart',
  'Triangle',
  'Ring',
  'Arrow',
  'Star',
  'Hexagon',
  'Hourglass',
  'Shield',
  'Butterfly',
  'Crown',
  'Castle',
  'Labyrinth',
];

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

/** Returns true if normalized cell (r, c) lies inside the given silhouette shape. */
function isInsideShape(shape: ShapeName, r: number, c: number, rows: number, cols: number): boolean {
  const ny = ((r + 0.5) / rows) * 2 - 1; // -1..1 top to bottom
  const nx = ((c + 0.5) / cols) * 2 - 1; // -1..1 left to right
  const ax = Math.abs(nx);
  const ay = Math.abs(ny);

  switch (shape) {
    case 'Square':
      return true;
    case 'Diamond':
      return ax + ay <= 1.06;
    case 'Cross':
      return ax <= 0.42 || ay <= 0.42;
    case 'Circle':
      return nx * nx + ny * ny <= 0.96;
    case 'Heart': {
      const hx = nx * 1.15;
      const hy = -ny * 1.15 + 0.18;
      const a = hx * hx + hy * hy - 0.72;
      return a * a * a - hx * hx * hy * hy * hy <= 0.04;
    }
    case 'Triangle':
      return ny >= -0.88 && ax <= (ny + 1.02) * 0.58;
    case 'Ring': {
      const d2 = nx * nx + ny * ny;
      return d2 <= 1.02 && d2 >= 0.13;
    }
    case 'Arrow': {
      // Wide upward arrow silhouette
      const inHead = ny <= 0.1 && ax <= (ny + 1.05) * 0.95;
      const inShaft = ny >= 0.0 && ax <= 0.36;
      return inHead || inShaft;
    }
    case 'Star': {
      const angle = Math.atan2(ny, nx);
      const radius = Math.sqrt(nx * nx + ny * ny);
      const limit = 0.68 + 0.34 * Math.cos(5 * (angle - Math.PI / 2));
      return radius <= limit;
    }
    case 'Hexagon':
      return ay <= 0.9 && ax * 0.866 + ay * 0.5 <= 0.92;
    case 'Hourglass':
      return ax <= 0.28 + ay * 0.72;
    case 'Shield': {
      if (ny < 0.08) return ax <= 0.88;
      return ax <= (1 - (ny - 0.08) / 0.98) * 0.92;
    }
    case 'Butterfly': {
      const wing = ax >= 0.12 && ay <= 0.86 && Math.pow(ax - 0.52, 2) + Math.pow(ay * 1.15, 2) <= 0.58;
      const body = ax <= 0.16 && ay <= 0.78;
      return wing || body;
    }
    case 'Crown': {
      if (ny >= 0.12) return ax <= 0.92 && ny <= 0.85;
      const leftPeak = Math.abs(nx + 0.68) <= (ny + 0.95) * 0.38;
      const centerPeak = Math.abs(nx) <= (ny + 0.95) * 0.34;
      const rightPeak = Math.abs(nx - 0.68) <= (ny + 0.95) * 0.38;
      return leftPeak || centerPeak || rightPeak;
    }
    case 'Castle': {
      if (ny >= -0.25) return ax <= 0.92;
      const crenel =
        (nx >= -0.92 && nx <= -0.52) ||
        (nx >= -0.22 && nx <= 0.22) ||
        (nx >= 0.52 && nx <= 0.92);
      return crenel && ny >= -0.82;
    }
    case 'Labyrinth': {
      // Rounded organic silhouette with notched corners like the reference screenshot
      const d2 = nx * nx + ny * ny;
      if (d2 > 1.08) return false;
      if (ax > 0.78 && ay > 0.78) return false;
      return true;
    }
  }
}

function getLevelConfig(level: number): {
  rows: number;
  cols: number;
  shape: ShapeName;
  minLen: number;
  maxLen: number;
  targetFillRatio: number;
} {
  const clamped = Math.max(1, Math.min(TOTAL_ARROW_OUT_LEVELS, level));
  // Smoothly scale grid size & winding complexity across all 200 levels
  let size = 16;
  if (clamped <= 15) size = 16;
  else if (clamped <= 35) size = 17;
  else if (clamped <= 60) size = 18;
  else if (clamped <= 82) size = 19;
  else if (clamped <= 100) size = 20;
  else if (clamped <= 125) size = 21;
  else if (clamped <= 150) size = 22;
  else if (clamped <= 175) size = 23;
  else size = 24;

  // Cycle through all 16 shapes so consecutive levels look distinct
  const shape =
    clamped === 1
      ? 'Labyrinth'
      : clamped === 2
        ? 'Diamond'
        : clamped === 3
          ? 'Heart'
          : SHAPE_SEQUENCE[(clamped - 1) % SHAPE_SEQUENCE.length];

  const minLen = clamped > 140 ? 3 : 2;
  const maxLen = Math.min(14, 4 + Math.floor(clamped / 16));
  const targetFillRatio = clamped <= 100 ? 0.96 : clamped <= 150 ? 0.97 : 0.98;

  return { rows: size, cols: size, shape, minLen, maxLen, targetFillRatio };
}

function cellKey(r: number, c: number): number {
  return r * 64 + c;
}

/**
 * Checks whether the ray starting strictly after `head` along `dir` hits any
 * occupied cell in `occupied` (excluding `ignoreKeys`).
 */
export function isRayClear(
  head: GridPoint,
  dir: ArrowDir,
  rows: number,
  cols: number,
  occupied: Set<number>,
  ignoreKeys?: Set<number>
): boolean {
  const d = DIR_DELTA[dir];
  let r = head.r + d.r;
  let c = head.c + d.c;
  while (r >= 0 && r < rows && c >= 0 && c < cols) {
    const k = cellKey(r, c);
    if (occupied.has(k) && !(ignoreKeys && ignoreKeys.has(k))) {
      return false;
    }
    r += d.r;
    c += d.c;
  }
  return true;
}

/**
 * Finds the first blocking arrow ID along `arrow`'s exit ray, or null if clear.
 */
export function findBlocker(
  arrow: ArrowEntity,
  remaining: ArrowEntity[],
  rows: number,
  cols: number
): { blockerId: string; hitPoint: GridPoint; stepsToHit: number } | null {
  const head = arrow.cells[arrow.cells.length - 1];
  const d = DIR_DELTA[arrow.dir];

  const cellOwner = new Map<number, string>();
  for (const other of remaining) {
    if (other.id === arrow.id) continue;
    for (const pt of other.cells) {
      cellOwner.set(cellKey(pt.r, pt.c), other.id);
    }
  }

  let r = head.r + d.r;
  let c = head.c + d.c;
  let steps = 1;
  while (r >= 0 && r < rows && c >= 0 && c < cols) {
    const owner = cellOwner.get(cellKey(r, c));
    if (owner) {
      return { blockerId: owner, hitPoint: { r, c }, stepsToHit: steps };
    }
    r += d.r;
    c += d.c;
    steps += 1;
  }
  return null;
}

/**
 * Generates a deterministic, guaranteed-solvable Arrow Out level (1..100).
 *
 * Uses reverse-construction peeling: each newly added arrow's exit ray is
 * guaranteed clear of all previously placed arrows, so the puzzle can always
 * be peeled back to empty without deadlocks.
 */
const levelCache = new Map<number, ArrowOutLevel>();

export function getArrowOutLevel(level: number): ArrowOutLevel {
  const clamped = Math.max(1, Math.min(TOTAL_ARROW_OUT_LEVELS, level));
  const cached = levelCache.get(clamped);
  if (cached) return cached;

  const { rows, cols, shape, minLen, maxLen, targetFillRatio } = getLevelConfig(clamped);
  const rand = mulberry32(clamped * 7919 + 42197);

  const mask: boolean[][] = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => isInsideShape(shape, r, c, rows, cols))
  );

  // Build list of all valid cells in the silhouette
  const validCells: GridPoint[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (mask[r][c]) validCells.push({ r, c });
    }
  }

  const occupied = new Set<number>();
  const arrows: ArrowEntity[] = [];
  let arrowUid = 1;
  const maxCellsToFill = Math.floor(validCells.length * targetFillRatio);

  // Try to place winding non-overlapping arrows whose forward rays are clear of already-placed arrows
  const maxAttempts = validCells.length * 18;
  const freePool = new Set<number>(validCells.map((p) => cellKey(p.r, p.c)));

  for (let attempt = 0; attempt < maxAttempts && occupied.size < maxCellsToFill; attempt++) {
    if (freePool.size < minLen) break;

    const freeCells = validCells.filter((p) => freePool.has(cellKey(p.r, p.c)));
    if (freeCells.length < minLen) break;

    const head = freeCells[Math.floor(rand() * freeCells.length)];
    const headKey = cellKey(head.r, head.c);

    // Shuffle exit directions and find one whose ray is currently clear of placed arrows
    const dirOrder = [...ALL_DIRS].sort(() => rand() - 0.5);
    let chosenDir: ArrowDir | null = null;
    for (const d of dirOrder) {
      if (isRayClear(head, d, rows, cols, occupied)) {
        chosenDir = d;
        break;
      }
    }
    if (!chosenDir) continue;

    // Grow the snake backwards from `head`, starting one step opposite `chosenDir`
    const backDelta = DIR_DELTA[chosenDir];
    const neck: GridPoint = { r: head.r - backDelta.r, c: head.c - backDelta.c };
    if (
      neck.r < 0 ||
      neck.r >= rows ||
      neck.c < 0 ||
      neck.c >= cols ||
      !mask[neck.r][neck.c] ||
      occupied.has(cellKey(neck.r, neck.c))
    ) {
      continue;
    }

    // Build path from head backwards to tail
    const targetLen = minLen + Math.floor(rand() * (maxLen - minLen + 1));
    const revCells: GridPoint[] = [head, neck];
    const localSet = new Set<number>([headKey, cellKey(neck.r, neck.c)]);

    let currDir: ArrowDir =
      chosenDir === 'U' ? 'D' : chosenDir === 'D' ? 'U' : chosenDir === 'L' ? 'R' : 'L';

    while (revCells.length < targetLen) {
      const curr = revCells[revCells.length - 1];
      // Prefer turns at higher levels for winding labyrinth shapes
      const turnChance = 0.45 + Math.min(0.35, clamped * 0.004);
      const candidates = ALL_DIRS.filter((d) => {
        const nr = curr.r + DIR_DELTA[d].r;
        const nc = curr.c + DIR_DELTA[d].c;
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) return false;
        if (!mask[nr][nc]) return false;
        const nk = cellKey(nr, nc);
        if (occupied.has(nk) || localSet.has(nk)) return false;
        // Make sure body never sits in front of its OWN head ray (so arrow can exit cleanly)
        const hd = DIR_DELTA[chosenDir!];
        const dr = nr - head.r;
        const dc = nc - head.c;
        if (
          (hd.r !== 0 && dc === 0 && dr * hd.r > 0) ||
          (hd.c !== 0 && dr === 0 && dc * hd.c > 0)
        ) {
          return false;
        }
        return true;
      });

      if (candidates.length === 0) break;

      let nextDir: ArrowDir;
      const straightOk = candidates.includes(currDir);
      if (straightOk && rand() > turnChance) {
        nextDir = currDir;
      } else {
        const turning = candidates.filter((d) => d !== currDir);
        const pool = turning.length > 0 ? turning : candidates;
        nextDir = pool[Math.floor(rand() * pool.length)];
      }

      const nxt: GridPoint = {
        r: curr.r + DIR_DELTA[nextDir].r,
        c: curr.c + DIR_DELTA[nextDir].c,
      };
      revCells.push(nxt);
      localSet.add(cellKey(nxt.r, nxt.c));
      currDir = nextDir;
    }

    if (revCells.length < minLen) continue;

    // Reverse so index 0 is tail and last index is head
    const cells = revCells.reverse();
    for (const pt of cells) {
      const k = cellKey(pt.r, pt.c);
      occupied.add(k);
      freePool.delete(k);
    }

    arrows.push({
      id: `ao_${clamped}_${arrowUid++}`,
      cells,
      dir: chosenDir,
    });
  }

  // Pass 2: fill remaining free gaps with length-2 arrows whose forward rays are clear
  let added = true;
  while (added) {
    added = false;
    for (const p of validCells) {
      const pk = cellKey(p.r, p.c);
      if (occupied.has(pk)) continue;
      for (const d of ALL_DIRS) {
        if (!isRayClear(p, d, rows, cols, occupied)) continue;
        const back = { r: p.r - DIR_DELTA[d].r, c: p.c - DIR_DELTA[d].c };
        if (
          back.r >= 0 &&
          back.r < rows &&
          back.c >= 0 &&
          back.c < cols &&
          mask[back.r][back.c] &&
          !occupied.has(cellKey(back.r, back.c))
        ) {
          occupied.add(pk);
          occupied.add(cellKey(back.r, back.c));
          arrows.push({
            id: `ao_${clamped}_${arrowUid++}`,
            cells: [back, p],
            dir: d,
          });
          added = true;
          break;
        }
      }
    }
  }

  const built: ArrowOutLevel = {
    level: clamped,
    rows,
    cols,
    shape,
    arrows,
  };
  levelCache.set(clamped, built);
  return built;
}
