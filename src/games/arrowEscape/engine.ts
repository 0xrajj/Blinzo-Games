import { ArrowDirection, ArrowLevel, ArrowTile, GridCoord } from './types';

const DIRECTION_DELTAS: Record<ArrowDirection, GridCoord> = {
  up: { row: -1, col: 0 },
  down: { row: 1, col: 0 },
  left: { row: 0, col: -1 },
  right: { row: 0, col: 1 },
};

export interface PathCheckResult {
  clear: boolean;
  blocker?: GridCoord;
}

export function checkArrowPath(
  tile: ArrowTile,
  activeArrows: ArrowTile[],
  obstacles: GridCoord[],
  gridSize: number
): PathCheckResult {
  const delta = DIRECTION_DELTAS[tile.direction];
  let r = tile.row + delta.row;
  let c = tile.col + delta.col;

  while (r >= 0 && r < gridSize && c >= 0 && c < gridSize) {
    const hasObstacle = obstacles.some((obs) => obs.row === r && obs.col === c);
    if (hasObstacle) {
      return { clear: false, blocker: { row: r, col: c } };
    }
    const hasArrow = activeArrows.some(
      (other) => other.id !== tile.id && other.row === r && other.col === c
    );
    if (hasArrow) {
      return { clear: false, blocker: { row: r, col: c } };
    }
    r += delta.row;
    c += delta.col;
  }

  return { clear: true };
}

export function findHintArrowId(
  activeArrows: ArrowTile[],
  obstacles: GridCoord[],
  gridSize: number
): string | null {
  for (const arrow of activeArrows) {
    const res = checkArrowPath(arrow, activeArrows, obstacles, gridSize);
    if (res.clear) return arrow.id;
  }
  return null;
}

/**
 * Verifies that a level can be completely cleared by repeatedly removing clear arrows.
 * Since removing any clear arrow only frees more paths (monotonicity), greedy = exact solvability.
 */
export function isLevelSolvable(level: ArrowLevel): boolean {
  let remaining = [...level.arrows];
  while (remaining.length > 0) {
    const clearId = findHintArrowId(remaining, level.obstacles, level.gridSize);
    if (!clearId) return false;
    remaining = remaining.filter((a) => a.id !== clearId);
  }
  return true;
}

export function calculateLevelScore(
  level: ArrowLevel,
  mistakes: number,
  hintsUsed: number,
  maxCombo: number
): number {
  const base = level.id * 120 + level.arrows.length * 25;
  const comboBonus = maxCombo * 15;
  const penalty = mistakes * 35 + hintsUsed * 20;
  return Math.max(50, base + comboBonus - penalty);
}
