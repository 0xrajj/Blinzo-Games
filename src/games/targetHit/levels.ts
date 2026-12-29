export const TOTAL_TARGET_HIT_LEVELS = 100;

export type RotationPattern = 'steady' | 'reverse' | 'burst' | 'stutter' | 'pendulum';

export type TargetThemeId = 'wood' | 'watermelon' | 'cheese' | 'vault' | 'neon' | 'crown';

export interface TargetTheme {
  id: TargetThemeId;
  name: string;
  outerRing: string;
  face: string;
  innerRing: string;
  core: string;
  accent: string;
  splinterColor: string;
}

export const TARGET_THEMES: Record<TargetThemeId, TargetTheme> = {
  wood: {
    id: 'wood',
    name: 'Oak Log',
    outerRing: '#78350F',
    face: '#D97706',
    innerRing: '#B45309',
    core: '#FDE68A',
    accent: '#FEF3C7',
    splinterColor: '#F59E0B',
  },
  watermelon: {
    id: 'watermelon',
    name: 'Melon Core',
    outerRing: '#15803D',
    face: '#F43F5E',
    innerRing: '#FB7185',
    core: '#FDA4AF',
    accent: '#86EFAC',
    splinterColor: '#FB7185',
  },
  cheese: {
    id: 'cheese',
    name: 'Swiss Wheel',
    outerRing: '#CA8A04',
    face: '#FACC15',
    innerRing: '#EAB308',
    core: '#FEF08A',
    accent: '#FFFBEB',
    splinterColor: '#FDE047',
  },
  vault: {
    id: 'vault',
    name: 'Iron Vault',
    outerRing: '#1E293B',
    face: '#475569',
    innerRing: '#334155',
    core: '#0EA5E9',
    accent: '#CBD5E1',
    splinterColor: '#94A3B8',
  },
  neon: {
    id: 'neon',
    name: 'Cyber Core',
    outerRing: '#0E7490',
    face: '#0F172A',
    innerRing: '#164E63',
    core: '#22D3EE',
    accent: '#34D399',
    splinterColor: '#22D3EE',
  },
  crown: {
    id: 'crown',
    name: 'Solar Crown',
    outerRing: '#92400E',
    face: '#F59E0B',
    innerRing: '#D97706',
    core: '#FFFBEB',
    accent: '#FDE047',
    splinterColor: '#FDE047',
  },
};

export interface PinSkin {
  id: string;
  name: string;
  cost: number;
  bladeColor: string;
  shaftColor: string;
  handleColor: string;
  accentColor: string;
}

export const PIN_SKINS: PinSkin[] = [
  {
    id: 'steel',
    name: 'Steel Dart',
    cost: 0,
    bladeColor: '#E2E8F0',
    shaftColor: '#94A3B8',
    handleColor: '#0EA5E9',
    accentColor: '#38BDF8',
  },
  {
    id: 'neon',
    name: 'Neon Kunai',
    cost: 120,
    bladeColor: '#22D3EE',
    shaftColor: '#0E7490',
    handleColor: '#10B981',
    accentColor: '#67E8F9',
  },
  {
    id: 'gold',
    name: 'Golden Spear',
    cost: 240,
    bladeColor: '#FEF08A',
    shaftColor: '#F59E0B',
    handleColor: '#B45309',
    accentColor: '#FFFBEB',
  },
  {
    id: 'candy',
    name: 'Candy Blade',
    cost: 320,
    bladeColor: '#FDA4AF',
    shaftColor: '#F43F5E',
    handleColor: '#FDE047',
    accentColor: '#FFFFFF',
  },
  {
    id: 'obsidian',
    name: 'Obsidian Edge',
    cost: 450,
    bladeColor: '#64748B',
    shaftColor: '#1E293B',
    handleColor: '#F97316',
    accentColor: '#FB923C',
  },
];

export interface ShieldArc {
  angleDeg: number; // center angle on wheel local coords
  halfWidthDeg: number;
}

export interface TargetHitLevel {
  level: number;
  isBoss: boolean;
  bossTitle?: string;
  theme: TargetTheme;
  pinsToStick: number;
  prePins: number[]; // local angles in degrees (0..360)
  shields: ShieldArc[];
  gems: number[]; // local angles in degrees (0..360)
  bonusZoneDeg: number | null; // center angle of golden bonus wedge
  baseSpeed: number; // deg/sec
  pattern: RotationPattern;
  rewardCoins: number;
}

const BOSS_NAMES = [
  'OAK TITAN',
  'MELON KING',
  'CHEESE WHEEL',
  'IRON VAULT',
  'CYBER CORE',
  'SOLAR CROWN',
  'STORM GEAR',
  'FROST GUARD',
  'EMERALD DISC',
  'APEX CORE',
];

const NORMAL_THEMES: TargetThemeId[] = ['wood', 'wood', 'watermelon', 'cheese', 'neon'];
const BOSS_THEMES: TargetThemeId[] = ['watermelon', 'cheese', 'vault', 'neon', 'crown'];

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

/** Shortest signed angle difference between two angles in degrees (-180..180]. */
export function angleDiffDeg(a: number, b: number): number {
  let d = ((a - b + 540) % 360) - 180;
  if (d <= -180) d += 360;
  return d;
}

export function normDeg(a: number): number {
  return ((a % 360) + 360) % 360;
}

const cache = new Map<number, TargetHitLevel>();

export function getTargetHitLevel(level: number): TargetHitLevel {
  const clamped = Math.max(1, Math.min(TOTAL_TARGET_HIT_LEVELS, level));
  const hit = cache.get(clamped);
  if (hit) return hit;

  const rand = mulberry32(clamped * 9173 + 4409);
  const isBoss = clamped % 5 === 0;
  const progress = (clamped - 1) / (TOTAL_TARGET_HIT_LEVELS - 1);

  const themeId = isBoss
    ? BOSS_THEMES[(Math.floor(clamped / 5) - 1) % BOSS_THEMES.length]
    : NORMAL_THEMES[Math.floor((clamped - 1) / 5) % NORMAL_THEMES.length];

  const pinsToStick = isBoss
    ? Math.min(16, 10 + Math.floor(progress * 6))
    : Math.min(13, 6 + Math.floor(progress * 7));

  const patterns: RotationPattern[] = ['steady', 'reverse', 'burst', 'stutter', 'pendulum'];
  let pattern: RotationPattern = 'steady';
  if (clamped <= 2) pattern = 'steady';
  else if (isBoss) pattern = patterns[1 + ((Math.floor(clamped / 5) + 1) % 4)];
  else if (clamped <= 8) pattern = rand() < 0.65 ? 'steady' : 'reverse';
  else pattern = patterns[Math.floor(rand() * patterns.length)];

  const baseSpeed = isBoss
    ? 88 + progress * 70
    : 64 + progress * 68;

  // Pre-embedded pins well-spaced (>= 28 deg apart)
  const preCount =
    clamped === 1 ? 0 : isBoss ? Math.min(4, 2 + Math.floor(progress * 2)) : Math.min(3, Math.floor(progress * 3));
  const prePins: number[] = [];
  let guard = 0;
  while (prePins.length < preCount && guard < 80) {
    guard++;
    const deg = Math.round(rand() * 360);
    if (prePins.every((p) => Math.abs(angleDiffDeg(p, deg)) >= 34)) {
      prePins.push(normDeg(deg));
    }
  }

  // Steel shield arcs on bosses and higher levels
  const shields: ShieldArc[] = [];
  const shieldCount = isBoss ? (clamped >= 15 ? 2 : 1) : clamped >= 12 && rand() < 0.45 ? 1 : 0;
  guard = 0;
  while (shields.length < shieldCount && guard < 80) {
    guard++;
    const angleDeg = normDeg(Math.round(rand() * 360));
    const halfWidthDeg = isBoss ? 18 : 15;
    const clearPins = prePins.every((p) => Math.abs(angleDiffDeg(p, angleDeg)) >= halfWidthDeg + 22);
    const clearShields = shields.every(
      (s) => Math.abs(angleDiffDeg(s.angleDeg, angleDeg)) >= halfWidthDeg + s.halfWidthDeg + 42
    );
    if (clearPins && clearShields) {
      shields.push({ angleDeg, halfWidthDeg });
    }
  }

  // Bonus gems on the rim (risk/reward!)
  const gemCount = isBoss ? 3 : rand() < 0.7 ? 1 + (clamped >= 6 ? 1 : 0) : 0;
  const gems: number[] = [];
  guard = 0;
  while (gems.length < gemCount && guard < 80) {
    guard++;
    const deg = normDeg(Math.round(rand() * 360));
    const clearPins = prePins.every((p) => Math.abs(angleDiffDeg(p, deg)) >= 24);
    const clearShields = shields.every(
      (s) => Math.abs(angleDiffDeg(s.angleDeg, deg)) >= s.halfWidthDeg + 18
    );
    const clearGems = gems.every((g) => Math.abs(angleDiffDeg(g, deg)) >= 40);
    if (clearPins && clearShields && clearGems) {
      gems.push(deg);
    }
  }

  // Golden precision bonus wedge on non-trivial levels
  let bonusZoneDeg: number | null = null;
  if (clamped >= 3) {
    for (let i = 0; i < 40; i++) {
      const deg = normDeg(Math.round(rand() * 360));
      const clearPins = prePins.every((p) => Math.abs(angleDiffDeg(p, deg)) >= 26);
      const clearShields = shields.every(
        (s) => Math.abs(angleDiffDeg(s.angleDeg, deg)) >= s.halfWidthDeg + 20
      );
      if (clearPins && clearShields) {
        bonusZoneDeg = deg;
        break;
      }
    }
  }

  const rewardCoins = isBoss ? 45 + Math.floor(clamped / 5) * 4 : 14 + Math.floor(clamped / 4);
  const bossTitle = isBoss
    ? BOSS_NAMES[(Math.floor(clamped / 5) - 1) % BOSS_NAMES.length]
    : undefined;

  const built: TargetHitLevel = {
    level: clamped,
    isBoss,
    bossTitle,
    theme: TARGET_THEMES[themeId],
    pinsToStick,
    prePins,
    shields,
    gems,
    bonusZoneDeg,
    baseSpeed,
    pattern,
    rewardCoins,
  };
  cache.set(clamped, built);
  return built;
}
