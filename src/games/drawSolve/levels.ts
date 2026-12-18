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
