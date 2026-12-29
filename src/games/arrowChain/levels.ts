export type ChainDir = 'up' | 'right' | 'down' | 'left';

export interface ChainCell {
  id: string;
  r: number;
  c: number;
  dir: ChainDir;
  color: string;
  kind: 'arrow' | 'gold' | 'blocker';
  /** Number of hits required to launch (1 = normal, 2 = armored, 3 = heavy core) */
  hp: number;
  maxHp: number;
}

export interface ArrowChainLevel {
  level: number;
  size: number;
  cells: ChainCell[];
  totalArrows: number;
  maxTaps: number;
  bestStartId: string | null;
}

export const TOTAL_ARROW_CHAIN_LEVELS = 500;

export const DIR_DELTA: Record<ChainDir, { dr: number; dc: number; deg: number }> = {
  up: { dr: -1, dc: 0, deg: -90 },
  right: { dr: 0, dc: 1, deg: 0 },
  down: { dr: 1, dc: 0, deg: 90 },
  left: { dr: 0, dc: -1, deg: 180 },
};

const ARROW_PALETTE = [
  '#0EA5E9', // Sky Blue
  '#10B981', // Emerald
  '#F59E0B', // Amber
  '#F43F5E', // Coral Rose
  '#06B6D4', // Cyan
  '#F97316', // Sunset Orange
  '#3B82F6', // Royal Blue
  '#14B8A6', // Teal
] as const;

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

/**
 * Simulates how many arrows a single tap on `startId` triggers via raycast domino chains.
 */
export function simulateChainCount(
  cells: ChainCell[],
  size: number,
  startId: string
): number {
  const hpMap = new Map<string, number>();
  const byPos = new Map<string, ChainCell>();
  for (const cell of cells) {
    byPos.set(`${cell.r},${cell.c}`, cell);
    hpMap.set(cell.id, cell.hp);
  }
  const launched = new Set<string>([startId]);
  const queue: string[] = [startId];
  let hits = 1;

  while (queue.length > 0) {
    const curId = queue.shift()!;
    const cur = cells.find((it) => it.id === curId);
    if (!cur || cur.kind === 'blocker') continue;
    const { dr, dc } = DIR_DELTA[cur.dir];
    let r = cur.r + dr;
    let c = cur.c + dc;
    while (r >= 0 && r < size && c >= 0 && c < size) {
      const target = byPos.get(`${r},${c}`);
      if (target) {
        if (target.kind === 'blocker') break;
        const left = (hpMap.get(target.id) ?? 1) - 1;
        hpMap.set(target.id, left);
        hits++;
        if (left <= 0 && !launched.has(target.id)) {
          launched.add(target.id);
          queue.push(target.id);
        }
      }
      r += dr;
      c += dc;
    }
  }
  return hits;
}

/**
 * Finds the best remaining arrow to tap for the largest chain reaction (used by Hint).
 */
export function findBestChainStart(cells: ChainCell[], size: number): string | null {
  return findBestChainInfo(cells, size).bestId;
}

/**
 * Returns both the best starting arrow ID and the projected chain hit count.
 */
export function findBestChainInfo(
  cells: ChainCell[],
  size: number
): { bestId: string | null; hitCount: number } {
  let bestId: string | null = null;
  let bestScore = -1;
  for (const cell of cells) {
    if (cell.kind === 'blocker') continue;
    const count = simulateChainCount(cells, size, cell.id);
    if (count > bestScore) {
      bestScore = count;
      bestId = cell.id;
    }
  }
  return { bestId, hitCount: Math.max(0, bestScore) };
}

/**
 * Generates one of 500 progressively tougher Arrow Chain levels.
 * Bigger grids (7x7 -> 12x12), multi-hit armored arrows (2x / 3x), gold bonus arrows & stone blockers!
 */
const cache = new Map<number, ArrowChainLevel>();

export function getArrowChainLevel(level: number): ArrowChainLevel {
  const clamped = Math.max(1, Math.min(TOTAL_ARROW_CHAIN_LEVELS, level));
  const hit = cache.get(clamped);
  if (hit) return hit;

  const rand = mulberry32(clamped * 6173 + 19037);
  let size = 7;
  if (clamped <= 20) size = 7;
  else if (clamped <= 50) size = 8;
  else if (clamped <= 80) size = 9;
  else if (clamped <= 115) size = 10;
  else if (clamped <= 155) size = 11;
  else size = 12;

  const allDirs: ChainDir[] = ['up', 'right', 'down', 'left'];

  const progress = (clamped - 1) / Math.max(1, TOTAL_ARROW_CHAIN_LEVELS - 1); // 0.0 -> 1.0

  // Stone blockers ramp steadily from Level 1 to Level 500
  const blockerCount =
    clamped <= 5 ? 1 : Math.min(16, 1 + Math.floor(progress * 15));
  const blockerKeys = new Set<string>();
  let guard = 0;
  while (blockerKeys.size < blockerCount && guard < 120) {
    guard++;
    const br = 1 + Math.floor(rand() * (size - 2));
    const bc = 1 + Math.floor(rand() * (size - 2));
    blockerKeys.add(`${br},${bc}`);
  }

  // Smooth 1 -> 500 difficulty curve: more armored 2x/3x blocks & slightly fewer gold bonuses
  const armor2Chance = Math.min(0.52, 0.12 + progress * 0.4);
  const armor3Chance = clamped < 25 ? 0 : Math.min(0.34, ((clamped - 25) / 475) * 0.34);
  const goldChance = Math.max(0.06, 0.12 - progress * 0.06);

  const cells: ChainCell[] = [];
  let uid = 1;

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (blockerKeys.has(`${r},${c}`)) {
        cells.push({
          id: `b-${uid++}`,
          r,
          c,
          dir: 'right',
          color: '#64748B',
          kind: 'blocker',
          hp: 99,
          maxHp: 99,
        });
        continue;
      }

      const candidates: ChainDir[] = [];
      if (r > 0) candidates.push('up');
      if (r < size - 1) candidates.push('down');
      if (c > 0) candidates.push('left');
      if (c < size - 1) candidates.push('right');
      // Slightly fewer inward-pointing arrows at higher levels -> trickier chain planning
      const inwardBias = Math.max(0.62, 0.84 - progress * 0.22);
      const pool = rand() < inwardBias && candidates.length > 0 ? candidates : allDirs;
      const dir = pool[Math.floor(rand() * pool.length)];

      const isGold = rand() < goldChance;
      const hpRoll = rand();
      let hp = 1;
      if (!isGold) {
        if (hpRoll < armor3Chance) hp = 3;
        else if (hpRoll < armor3Chance + armor2Chance) hp = 2;
      }

      const color = isGold
        ? '#FACC15'
        : ARROW_PALETTE[(r + c + Math.floor(rand() * ARROW_PALETTE.length)) % ARROW_PALETTE.length];

      cells.push({
        id: `a-${uid++}`,
        r,
        c,
        dir,
        color,
        kind: isGold ? 'gold' : 'arrow',
        hp,
        maxHp: hp,
      });
    }
  }

  const totalArrows = cells.filter((c) => c.kind !== 'blocker').length;
  const bestStartId = findBestChainStart(cells, size);
  // Tap budget tightens steadily from forgiving (Lv 1: 25%) to master (Lv 500: 12%)
  const tapRatio = Math.max(0.12, 0.25 - progress * 0.13);
  const maxTaps = Math.max(7, Math.min(24, Math.round(totalArrows * tapRatio)));

  const built: ArrowChainLevel = {
    level: clamped,
    size,
    cells,
    totalArrows,
    maxTaps,
    bestStartId,
  };
  cache.set(clamped, built);
  return built;
}
