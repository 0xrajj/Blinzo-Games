export const TOTAL_GEM_CANNON_LEVELS = 100;

export type PegKind = 'target' | 'blue' | 'gold' | 'bumper';

export interface GemPeg {
  id: string;
  /** Normalized board coords (x: 0.1..0.9, y: 0.24..0.78) */
  nx: number;
  ny: number;
  kind: PegKind;
  lit: boolean;
  cleared: boolean;
}

export interface GemCannonLevel {
  level: number;
  isBoss: boolean;
  pegs: GemPeg[];
  targetCount: number;
  ballsAllowed: number;
  rewardCoins: number;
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

const cache = new Map<number, GemCannonLevel>();

export function getGemCannonLevel(level: number): GemCannonLevel {
  const clamped = Math.max(1, Math.min(TOTAL_GEM_CANNON_LEVELS, level));
  const hit = cache.get(clamped);
  if (hit) return { ...hit, pegs: hit.pegs.map((p) => ({ ...p })) };

  const rand = mulberry32(clamped * 6733 + 1201);
  const isBoss = clamped % 10 === 0;
  const progress = (clamped - 1) / Math.max(1, TOTAL_GEM_CANNON_LEVELS - 1);

  const layout = clamped % 4; // Rotating fun geometric formations!
  const pegs: GemPeg[] = [];
  let uid = 1;

  const rows = Math.min(7, 4 + Math.floor(progress * 3));
  const cols = Math.min(7, 5 + (clamped >= 15 ? 1 : 0) + (clamped >= 50 ? 1 : 0));

  for (let r = 0; r < rows; r++) {
    const ny = 0.25 + (r / Math.max(1, rows - 1)) * 0.5;
    const rowShift = r % 2 === 1 ? 0.045 : 0;
    for (let c = 0; c < cols; c++) {
      let nx = 0.14 + (c / Math.max(1, cols - 1)) * 0.72 + (rowShift * (c < cols - 1 ? 1 : -0.6));
      if (layout === 1 && r === 0 && (c === 0 || c === cols - 1)) continue;
      if (layout === 2 && r === Math.floor(rows / 2) && c === Math.floor(cols / 2)) continue;
      if (layout === 3 && Math.abs(c - (cols - 1) / 2) + Math.abs(r - (rows - 1) / 2) > rows * 0.85) continue;

      nx = Math.max(0.11, Math.min(0.89, nx));
      pegs.push({
        id: `p-${clamped}-${uid++}`,
        nx: Number(nx.toFixed(3)),
        ny: Number(ny.toFixed(3)),
        kind: 'blue',
        lit: false,
        cleared: false,
      });
    }
  }

  // Assign target orange/coral gems (must clear all to win!)
  const desiredTargets = Math.min(
    pegs.length - 3,
    isBoss ? 14 + Math.floor(progress * 6) : 8 + Math.floor(progress * 10)
  );
  const indices = pegs.map((_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  for (let k = 0; k < desiredTargets && k < indices.length; k++) {
    pegs[indices[k]].kind = 'target';
  }
  // 2 golden bonus pegs!
  for (let k = desiredTargets; k < desiredTargets + 2 && k < indices.length; k++) {
    pegs[indices[k]].kind = 'gold';
  }
  // Optional sturdy bumpers on higher levels
  const bumperCount = clamped < 8 ? 0 : Math.min(3, 1 + Math.floor(progress * 2));
  for (let k = desiredTargets + 2; k < desiredTargets + 2 + bumperCount && k < indices.length; k++) {
    pegs[indices[k]].kind = 'bumper';
  }

  const targetCount = pegs.filter((p) => p.kind === 'target').length;
  const ballsAllowed = Math.max(7, Math.min(12, 10 + (isBoss ? 2 : 0) - Math.floor(progress * 2)));

  const built: GemCannonLevel = {
    level: clamped,
    isBoss,
    pegs,
    targetCount,
    ballsAllowed,
    rewardCoins: isBoss ? 50 + Math.floor(clamped / 10) * 5 : 18 + Math.floor(clamped / 8) * 3,
  };
  cache.set(clamped, built);
  return { ...built, pegs: built.pegs.map((p) => ({ ...p })) };
}
