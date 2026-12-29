export const TOTAL_MAGNET_SPLIT_LEVELS = 200;

export interface MagnetSplitLevel {
  level: number;
  isBoss: boolean;
  /** Target run duration in seconds (40s at Lv 1 -> 60s at Lv 200) */
  durationSec: number;
  /** Base scroll speed in px/sec */
  speed: number;
  /** Total canyon distance in px required to finish the level */
  targetDistance: number;
  /** Spacing between consecutive obstacle waves */
  waveGap: number;
  /** Chance of polarity-flip gate (0 at Lv 1-4 -> 0.24 at Lv 200) */
  flipChance: number;
  /** Duration of polarity inversion in seconds */
  flipDuration: number;
  /** Extra spike width multiplier (1.0 -> 1.48) */
  spikeScale: number;
  /** Side gate gap tightness ratio (higher = tighter) */
  gateTightness: number;
  /** Whether oscillating gates can appear (Lv 20+) */
  allowMovingGates: boolean;
  /** Bonus coin payout on clear */
  rewardCoins: number;
  /** Deterministic RNG seed for this level */
  seed: number;
}

const cache = new Map<number, MagnetSplitLevel>();

export function getMagnetSplitLevel(level: number): MagnetSplitLevel {
  const clamped = Math.max(1, Math.min(TOTAL_MAGNET_SPLIT_LEVELS, level));
  const hit = cache.get(clamped);
  if (hit) return hit;

  const progress = (clamped - 1) / Math.max(1, TOTAL_MAGNET_SPLIT_LEVELS - 1);
  const isBoss = clamped % 10 === 0;

  // Guaranteed ~40s at Lv 1 ramping smoothly up to ~60s at Lv 200
  const durationSec = Math.round(40 + progress * 20);
  const speed = Math.round(215 + progress * 145 + (isBoss ? 12 : 0));
  const targetDistance = speed * durationSec;

  const built: MagnetSplitLevel = {
    level: clamped,
    isBoss,
    durationSec,
    speed,
    targetDistance,
    waveGap: Math.round(Math.max(182, 265 - progress * 83)),
    flipChance: clamped < 5 ? 0 : Math.min(0.24, 0.08 + progress * 0.16),
    flipDuration: Number((4.0 + progress * 2.5).toFixed(1)),
    spikeScale: Number((1.0 + progress * 0.45).toFixed(2)),
    gateTightness: Number((progress * 0.065).toFixed(3)),
    allowMovingGates: clamped >= 20,
    rewardCoins: isBoss ? 50 + Math.floor(clamped / 10) * 5 : 18 + Math.floor(clamped / 10) * 2,
    seed: clamped * 8191 + 2713,
  };
  cache.set(clamped, built);
  return built;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
