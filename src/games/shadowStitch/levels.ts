export const TOTAL_SHADOW_STITCH_LEVELS = 400;

export type ShadowShapeKind = 'circle' | 'rect' | 'diamond' | 'pill';

export interface FloatingShape {
  id: string;
  kind: ShadowShapeKind;
  /** Local object coordinates in normalized board space (-0.75..0.75) */
  x: number;
  y: number;
  /** Depth in front of the wall (0.2 = close, 0.7 = far -> bigger parallax!) */
  z: number;
  w: number;
  h: number;
  rotDeg: number;
  paperColor: string;
}

export interface LightPos {
  x: number; // -0.9..0.9
  y: number; // -0.9..0.9
}

export interface ProjectedShape {
  id: string;
  kind: ShadowShapeKind;
  x: number;
  y: number;
  w: number;
  h: number;
  rotDeg: number;
}

export interface LightPhase {
  solutionLight: LightPos;
  targetColor: string;
}

export interface ShadowStitchLevel {
  level: number;
  title: string;
  isBoss: boolean;
  shapes: FloatingShape[];
  startLight: LightPos;
  phases: LightPhase[];
  solutionLight: LightPos;
  targetThreshold: number; // 0.90..0.96
  wallBgLight: string;
  wallBgDark: string;
  accentColor: string;
  rewardCoins: number;
}

const SCULPTURE_NAMES = [
  'Paper Moon',
  'Floating Arch',
  'Twin Peaks',
  'Star Lantern',
  'Mini Rocket',
  'Studio Cat',
  'Solar Crown',
  'Clockwork Owl',
  'Origami Boat',
  'Prism Key',
  'Echo Heart',
  'Neon House',
];

const PAPER_COLORS = [
  '#F8FAFC',
  '#E0F2FE',
  '#FEF3C7',
  '#FFE4E6',
  '#D1FAE5',
  '#EDE9FE',
];

const WALL_THEMES = [
  { light: '#EFF6FF', dark: '#0E1920', accent: '#0EA5E9' },
  { light: '#FFFBEB', dark: '#1B1710', accent: '#F59E0B' },
  { light: '#ECFDF5', dark: '#0D1E19', accent: '#10B981' },
  { light: '#FFF1F2', dark: '#1F1216', accent: '#F43F5E' },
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

/**
 * Exact parallax shadow projection onto the wall behind the floating shapes.
 */
export function projectShape(shape: FloatingShape, light: LightPos): ProjectedShape {
  const parallax = shape.z * 0.72;
  const sx = shape.x + (shape.x - light.x) * parallax;
  const sy = shape.y + (shape.y - light.y) * parallax;
  const scale = 1 + shape.z * 0.3;
  return {
    id: shape.id,
    kind: shape.kind,
    x: sx,
    y: sy,
    w: shape.w * scale,
    h: shape.h * scale,
    rotDeg: shape.rotDeg,
  };
}

/**
 * Smooth 0..1 alignment accuracy between current light position and exact target shadows.
 */
export function computeShadowMatch(
  shapes: FloatingShape[],
  currentLight: LightPos,
  solutionLight: LightPos
): number {
  if (shapes.length === 0) return 0;
  let totalErr = 0;
  for (const s of shapes) {
    const cur = projectShape(s, currentLight);
    const tgt = projectShape(s, solutionLight);
    totalErr += Math.hypot(cur.x - tgt.x, cur.y - tgt.y);
  }
  const avgErr = totalErr / shapes.length;
  // Normalize against a comfortable drag radius
  const score = 1 - Math.min(1, avgErr / 0.52);
  return Math.max(0, Math.min(1, score));
}

const cache = new Map<number, ShadowStitchLevel>();

export function getShadowStitchLevel(level: number): ShadowStitchLevel {
  const clamped = Math.max(1, Math.min(TOTAL_SHADOW_STITCH_LEVELS, level));
  const hit = cache.get(clamped);
  if (hit) return hit;

  const rand = mulberry32(clamped * 7919 + 3323);
  const isBoss = clamped % 5 === 0;
  const progress = (clamped - 1) / Math.max(1, TOTAL_SHADOW_STITCH_LEVELS - 1);
  const theme = WALL_THEMES[(Math.floor((clamped - 1) / 5)) % WALL_THEMES.length];

  const shapeCount =
    clamped <= 8
      ? 2
      : clamped <= 45
        ? 3
        : clamped <= 120
          ? 4
          : clamped <= 240
            ? 5
            : isBoss
              ? 7
              : 6;

  const phaseCount =
    clamped <= 8
      ? 2
      : clamped <= 60
        ? 3
        : clamped <= 200
          ? isBoss
            ? 4
            : 4
          : isBoss
            ? 5
            : 5;
  const phasePalette = ['#0EA5E9', '#10B981', '#F59E0B', '#F43F5E', '#6366F1'];
  const phases: LightPhase[] = [];
  const minPhaseDist = Math.min(0.82, 0.62 + progress * 0.2);
  for (let p = 0; p < phaseCount; p++) {
    let px = 0;
    let py = 0;
    for (let guard = 0; guard < 36; guard++) {
      const candX = Number(((rand() - 0.5) * 1.42).toFixed(2));
      const candY = Number(((rand() - 0.5) * 1.42).toFixed(2));
      const farEnough = phases.every(
        (prev) => Math.hypot(candX - prev.solutionLight.x, candY - prev.solutionLight.y) >= minPhaseDist
      );
      px = candX;
      py = candY;
      if (farEnough) break;
    }
    phases.push({
      solutionLight: { x: px, y: py },
      targetColor: phasePalette[(p + clamped) % phasePalette.length],
    });
  }
  const solX = phases[0].solutionLight.x;
  const solY = phases[0].solutionLight.y;

  // Start light guaranteed far from phase 1 solution so every phase takes real discovery!
  const offsetAng = rand() * Math.PI * 2;
  const offsetDist = 0.8 + rand() * 0.35;
  const startX = Math.max(-0.84, Math.min(0.84, solX + Math.cos(offsetAng) * offsetDist));
  const startY = Math.max(-0.84, Math.min(0.84, solY + Math.sin(offsetAng) * offsetDist));

  const kinds: ShadowShapeKind[] = ['circle', 'rect', 'diamond', 'pill'];
  const shapes: FloatingShape[] = [];

  for (let i = 0; i < shapeCount; i++) {
    const kind = kinds[Math.floor(rand() * kinds.length)];
    // Deeper parallax range at higher levels -> smaller light moves create bigger shadow shifts!
    const zMin = Math.max(0.2, 0.28 - progress * 0.08);
    const zSpan = Math.min(0.62, 0.4 + progress * 0.22);
    const z = Number((zMin + (i / Math.max(1, shapeCount - 1)) * zSpan).toFixed(2));
    const angle = (Math.PI * 2 * i) / shapeCount + rand() * 0.5;
    const radius = shapeCount <= 2 ? 0.25 : 0.25 + rand() * (0.14 + progress * 0.06);
    const x = Number((Math.cos(angle) * radius).toFixed(2));
    const y = Number((Math.sin(angle) * radius).toFixed(2));
    // Larger, bolder sculptural shapes
    const baseSize = shapeCount >= 6 ? 0.22 + rand() * 0.09 : 0.26 + rand() * 0.12;
    const w = kind === 'pill' ? baseSize * 1.48 : baseSize;
    const h = kind === 'pill' ? baseSize * 0.66 : kind === 'rect' ? baseSize * (0.82 + rand() * 0.44) : baseSize;
    const rotDeg = kind === 'circle' ? 0 : Math.round((rand() - 0.5) * (90 + progress * 50));

    shapes.push({
      id: `sh-${clamped}-${i}`,
      kind,
      x,
      y,
      z,
      w,
      h,
      rotDeg,
      paperColor: PAPER_COLORS[(i + clamped) % PAPER_COLORS.length],
    });
  }

  // Smooth precision ramp: forgiving 89% at Lv 1 -> surgical 96.8% at Lv 400
  const targetThreshold = Number(Math.min(0.968, 0.89 + progress * 0.078).toFixed(3));
  const title = isBoss
    ? `MASTER: ${SCULPTURE_NAMES[(Math.floor(clamped / 5) - 1) % SCULPTURE_NAMES.length]}`
    : SCULPTURE_NAMES[(clamped - 1) % SCULPTURE_NAMES.length];

  const built: ShadowStitchLevel = {
    level: clamped,
    title,
    isBoss,
    shapes,
    startLight: { x: Number(startX.toFixed(2)), y: Number(startY.toFixed(2)) },
    phases,
    solutionLight: { x: solX, y: solY },
    targetThreshold,
    wallBgLight: theme.light,
    wallBgDark: theme.dark,
    accentColor: theme.accent,
    rewardCoins: isBoss ? 48 + Math.floor(clamped / 10) * 6 : 20 + Math.floor(clamped / 12) * 3,
  };
  cache.set(clamped, built);
  return built;
}
