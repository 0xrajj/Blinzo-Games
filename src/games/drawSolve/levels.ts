export interface Point2D {
  x: number;
  y: number;
}

export interface StaticWall {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface DrawSolveLevel {
  id: number;
  name: string;
  start: Point2D;
  goal: Point2D;
  walls: StaticWall[];
  baseCoins: number;
}

export const DRAW_SOLVE_LEVELS: DrawSolveLevel[] = [
  {
    id: 1,
    name: 'Bridge the Gap',
    start: { x: 65, y: 70 },
    goal: { x: 270, y: 260 },
    walls: [
      { x1: 20, y1: 150, x2: 120, y2: 165 },
      { x1: 220, y1: 295, x2: 315, y2: 295 },
    ],
    baseCoins: 25,
  },
  {
    id: 2,
    name: 'Over the Wall',
    start: { x: 60, y: 80 },
    goal: { x: 275, y: 310 },
    walls: [
      { x1: 165, y1: 170, x2: 165, y2: 340 },
      { x1: 220, y1: 345, x2: 320, y2: 345 },
    ],
    baseCoins: 30,
  },
  {
    id: 3,
    name: 'Zig-Zag Drop',
    start: { x: 275, y: 60 },
    goal: { x: 70, y: 330 },
    walls: [
      { x1: 160, y1: 150, x2: 320, y2: 170 },
      { x1: 20, y1: 250, x2: 185, y2: 270 },
    ],
    baseCoins: 35,
  },
  {
    id: 4,
    name: 'Pinball Ramp',
    start: { x: 70, y: 60 },
    goal: { x: 265, y: 120 },
    walls: [
      { x1: 155, y1: 60, x2: 155, y2: 220 },
      { x1: 225, y1: 155, x2: 315, y2: 155 },
    ],
    baseCoins: 40,
  },
  {
    id: 5,
    name: 'Twin Cliffs',
    start: { x: 55, y: 70 },
    goal: { x: 280, y: 220 },
    walls: [
      { x1: 15, y1: 130, x2: 95, y2: 130 },
      { x1: 140, y1: 220, x2: 210, y2: 220 },
      { x1: 240, y1: 255, x2: 325, y2: 255 },
    ],
    baseCoins: 45,
  },
  {
    id: 6,
    name: 'Master Sketch',
    start: { x: 165, y: 55 },
    goal: { x: 65, y: 335 },
    walls: [
      { x1: 100, y1: 145, x2: 230, y2: 145 },
      { x1: 180, y1: 240, x2: 315, y2: 240 },
      { x1: 20, y1: 370, x2: 120, y2: 370 },
    ],
    baseCoins: 55,
  },
];

function mulberry32DS(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DS_NAMES = [
  'Sky Ramp',
  'Canyon Hop',
  'Twin Bounce',
  'Glass Chute',
  'Iron Divider',
  'Valley Curve',
  'Step Shelf',
  'Deflector Arc',
  'Bridge Run',
  'Apex Drop',
];

// Expand Draw & Solve deterministically to 50 varied physics levels
for (let id = 7; id <= 50; id++) {
  const rand = mulberry32DS(id * 6133 + 881);
  const leftStart = id % 2 === 1;
  const start: Point2D = {
    x: leftStart ? 52 + Math.floor(rand() * 48) : 240 + Math.floor(rand() * 48),
    y: 52 + Math.floor(rand() * 34),
  };
  const goal: Point2D = {
    x: leftStart ? 235 + Math.floor(rand() * 55) : 50 + Math.floor(rand() * 55),
    y: 235 + Math.floor(rand() * 100),
  };

  const walls: StaticWall[] = [];
  // Catch shelf directly under the goal so landing feels fair and rewarding
  walls.push({
    x1: Math.max(15, goal.x - 45),
    y1: Math.min(380, goal.y + 34),
    x2: Math.min(325, goal.x + 45),
    y2: Math.min(380, goal.y + 34),
  });

  // Add 1 to 3 mid-air obstacles between start and goal
  const extraWalls = Math.min(3, 1 + Math.floor(id / 16));
  for (let w = 0; w < extraWalls; w++) {
    const isVert = w === 0 && id % 3 === 0;
    if (isVert) {
      const vx = 140 + Math.floor(rand() * 60);
      const vy = 125 + Math.floor(rand() * 75);
      walls.push({ x1: vx, y1: vy, x2: vx, y2: Math.min(340, vy + 95 + Math.floor(rand() * 50)) });
    } else {
      const hy = 125 + w * 62 + Math.floor(rand() * 24);
      const hx = 30 + Math.floor(rand() * 165);
      const span = 65 + Math.floor(rand() * 65);
      const tilt = Math.floor((rand() - 0.5) * 28);
      walls.push({
        x1: hx,
        y1: hy,
        x2: Math.min(315, hx + span),
        y2: Math.max(95, Math.min(345, hy + tilt)),
      });
    }
  }

  DRAW_SOLVE_LEVELS.push({
    id,
    name: `${DS_NAMES[(id - 7) % DS_NAMES.length]} ${Math.floor((id - 1) / 5) + 1}`,
    start,
    goal,
    walls,
    baseCoins: 25 + Math.floor(id / 5) * 6,
  });
}
