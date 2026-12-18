export interface ObstacleSpec {
  x: number;
  z: number;
  width: number;
  height: number;
}

export interface CoinSpec {
  x: number;
  z: number;
}

export interface BallRushLevel {
  id: number;
  name: string;
  speed: number;
  finishZ: number;
  trackColor: number;
  obstacles: ObstacleSpec[];
  coins: CoinSpec[];
  baseCoins: number;
}

const LANES = [-1.8, 0, 1.8];

function generateCourse(
  seed: number,
  finishZ: number,
  obstacleCount: number,
  coinCount: number
): { obstacles: ObstacleSpec[]; coins: CoinSpec[] } {
  const obstacles: ObstacleSpec[] = [];
  const coins: CoinSpec[] = [];

  const stepZ = (finishZ - 24) / obstacleCount;
  for (let i = 0; i < obstacleCount; i++) {
    const z = -(18 + i * stepZ);
    const laneIdx = (i * 7 + seed * 3) % 3;
    const isLowBar = (i + seed) % 4 === 3;
    obstacles.push({
      x: isLowBar ? 0 : LANES[laneIdx],
      z,
      width: isLowBar ? 4.4 : 1.35,
      height: isLowBar ? 0.55 : 1.15,
    });
  }

  const coinStep = (finishZ - 20) / coinCount;
  for (let i = 0; i < coinCount; i++) {
    const z = -(12 + i * coinStep);
    const laneIdx = (i * 5 + seed) % 3;
    coins.push({
      x: LANES[laneIdx],
      z,
    });
  }

  return { obstacles, coins };
}

export const BALL_RUSH_LEVELS: BallRushLevel[] = [
  {
    id: 1,
    name: 'Skyway Sprint',
    speed: 0.24,
    finishZ: 110,
    trackColor: 0x38bdf8,
    baseCoins: 30,
    ...generateCourse(1, 110, 10, 12),
  },
  {
    id: 2,
    name: 'Emerald Slalom',
    speed: 0.29,
    finishZ: 145,
    trackColor: 0x10b981,
    baseCoins: 40,
    ...generateCourse(2, 145, 15, 15),
  },
  {
    id: 3,
    name: 'Sunset Turbo',
    speed: 0.34,
    finishZ: 180,
    trackColor: 0xf59e0b,
    baseCoins: 50,
    ...generateCourse(3, 180, 20, 18),
  },
  {
    id: 4,
    name: 'Champion Run',
    speed: 0.39,
    finishZ: 215,
    trackColor: 0xf43f5e,
    baseCoins: 65,
    ...generateCourse(4, 215, 26, 22),
  },
];
