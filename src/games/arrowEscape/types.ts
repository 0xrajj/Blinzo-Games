export type ArrowDirection = 'up' | 'down' | 'left' | 'right';

export interface GridCoord {
  row: number;
  col: number;
}

export interface ArrowTile {
  id: string;
  row: number;
  col: number;
  direction: ArrowDirection;
  color: string;
}

export interface ArrowLevel {
  id: number;
  name: string;
  gridSize: number;
  arrows: ArrowTile[];
  obstacles: GridCoord[];
  maxMistakes: number;
  baseCoins: number;
}
