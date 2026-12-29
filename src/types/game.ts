export type GameId =
  | 'arrowEscape'
  | 'twoHands'
  | 'perfectStack'
  | 'colorSwitch'
  | 'drawSolve'
  | 'ballRush'
  | 'fruitMerge'
  | 'orbitHop'
  | 'fruitSlice'
  | 'bubblePop'
  | 'tileFlip'
  | 'laserBounce'
  | 'chess'
  | 'mathSprint'
  | 'memoryMatch'
  | 'patternSeq'
  | 'numberOrder'
  | 'wordScramble'
  | 'oddOneOut'
  | 'candy2048'
  | 'brickBreaker'
  | 'whackSparky'
  | 'ticTacToe'
  | 'gravityFlip'
  | 'pulseLock'
  | 'hexaChain'
  | 'tennis2p'
  | 'pool2p'
  | 'penalty2p'
  | 'redHands2p'
  | 'tugOfWar2p'
  | 'rps2p'
  | 'spinWar2p'
  | 'barrierDash'
  | 'unoClassic'
  | 'snakeArena'
  | 'arrowOut'
  | 'waterSort'
  | 'oneLine'
  | 'flowConnect'
  | 'trafficJam'
  | 'blockFit'
  | 'boltOut'
  | 'helixDrop'
  | 'zooDoku'
  | 'arrowChain'
  | 'targetHit'
  | 'shadowStitch'
  | 'magnetSplit'
  | 'gemCannon';

export type GameCategory = 'Puzzle' | 'Arcade' | 'Reflex' | '3D Action';

export type GameDifficulty = 'Easy' | 'Medium' | 'Hard';

export interface GameDefinition {
  id: GameId;
  title: string;
  tagline: string;
  description: string;
  category: GameCategory;
  difficulty: GameDifficulty;
  primaryColor: string;
  secondaryColor: string;
  gradientColors: readonly [string, string];
  accentColor: string;
  isFeatured?: boolean;
  isPopular?: boolean;
  isKids?: boolean;
  isTwoPlayer?: boolean;
  is3D?: boolean;
  route: `/game/${GameId}`;
}

export interface GameProgress {
  gameId: GameId;
  unlockedLevel: number;
  maxLevelReached: number;
  gamesPlayed: number;
  bestScore: number;
  totalCoinsEarned: number;
  lastPlayedAt: string | null;
}

export type GameProgressMap = Record<GameId, GameProgress>;

export type HighScoreMap = Record<GameId, number>;
