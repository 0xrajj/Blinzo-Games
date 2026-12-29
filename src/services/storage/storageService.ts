import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  Achievement,
  AppSettings,
  CosmeticReward,
  DailyChallengesState,
  GameId,
  GameProgressMap,
  HighScoreMap,
} from '@/types';
import { Colors } from '@/theme';
import { STORAGE_KEYS } from './storageKeys';

export const DEFAULT_SETTINGS: AppSettings = {
  soundEnabled: true,
  musicEnabled: true,
  hapticsEnabled: true,
  graphicsQuality: 'full_hd',
  targetFps: 60,
  themeMode: 'light',
};

export const DEFAULT_HIGH_SCORES: HighScoreMap = {
  arrowEscape: 0,
  twoHands: 0,
  perfectStack: 0,
  colorSwitch: 0,
  drawSolve: 0,
  ballRush: 0,
  fruitMerge: 0,
  orbitHop: 0,
  fruitSlice: 0,
  bubblePop: 0,
  tileFlip: 0,
  laserBounce: 0,
  chess: 0,
  mathSprint: 0,
  memoryMatch: 0,
  patternSeq: 0,
  numberOrder: 0,
  wordScramble: 0,
  oddOneOut: 0,
  candy2048: 0,
  brickBreaker: 0,
  whackSparky: 0,
  ticTacToe: 0,
  gravityFlip: 0,
  pulseLock: 0,
  hexaChain: 0,
  tennis2p: 0,
  pool2p: 0,
  penalty2p: 0,
  redHands2p: 0,
  tugOfWar2p: 0,
  rps2p: 0,
  spinWar2p: 0,
  barrierDash: 0,
  unoClassic: 0,
  snakeArena: 0,
  arrowOut: 0,
  waterSort: 0,
  oneLine: 0,
  flowConnect: 0,
  trafficJam: 0,
  blockFit: 0,
  boltOut: 0,
  helixDrop: 0,
  zooDoku: 0,
  arrowChain: 0,
  targetHit: 0,
  shadowStitch: 0,
  magnetSplit: 0,
  gemCannon: 0,
};

const makeDefaultProgress = (gameId: GameId) => ({
  gameId,
  unlockedLevel: 1,
  maxLevelReached: 1,
  gamesPlayed: 0,
  bestScore: 0,
  totalCoinsEarned: 0,
  lastPlayedAt: null,
});

export const createDefaultGameProgress = (): GameProgressMap => ({
  arrowEscape: makeDefaultProgress('arrowEscape'),
  twoHands: makeDefaultProgress('twoHands'),
  perfectStack: makeDefaultProgress('perfectStack'),
  colorSwitch: makeDefaultProgress('colorSwitch'),
  drawSolve: makeDefaultProgress('drawSolve'),
  ballRush: makeDefaultProgress('ballRush'),
  fruitMerge: makeDefaultProgress('fruitMerge'),
  orbitHop: makeDefaultProgress('orbitHop'),
  fruitSlice: makeDefaultProgress('fruitSlice'),
  bubblePop: makeDefaultProgress('bubblePop'),
  tileFlip: makeDefaultProgress('tileFlip'),
  laserBounce: makeDefaultProgress('laserBounce'),
  chess: makeDefaultProgress('chess'),
  mathSprint: makeDefaultProgress('mathSprint'),
  memoryMatch: makeDefaultProgress('memoryMatch'),
  patternSeq: makeDefaultProgress('patternSeq'),
  numberOrder: makeDefaultProgress('numberOrder'),
  wordScramble: makeDefaultProgress('wordScramble'),
  oddOneOut: makeDefaultProgress('oddOneOut'),
  candy2048: makeDefaultProgress('candy2048'),
  brickBreaker: makeDefaultProgress('brickBreaker'),
  whackSparky: makeDefaultProgress('whackSparky'),
  ticTacToe: makeDefaultProgress('ticTacToe'),
  gravityFlip: makeDefaultProgress('gravityFlip'),
  pulseLock: makeDefaultProgress('pulseLock'),
  hexaChain: makeDefaultProgress('hexaChain'),
  tennis2p: makeDefaultProgress('tennis2p'),
  pool2p: makeDefaultProgress('pool2p'),
  penalty2p: makeDefaultProgress('penalty2p'),
  redHands2p: makeDefaultProgress('redHands2p'),
  tugOfWar2p: makeDefaultProgress('tugOfWar2p'),
  rps2p: makeDefaultProgress('rps2p'),
  spinWar2p: makeDefaultProgress('spinWar2p'),
  barrierDash: makeDefaultProgress('barrierDash'),
  unoClassic: makeDefaultProgress('unoClassic'),
  snakeArena: makeDefaultProgress('snakeArena'),
  arrowOut: makeDefaultProgress('arrowOut'),
  waterSort: makeDefaultProgress('waterSort'),
  oneLine: makeDefaultProgress('oneLine'),
  flowConnect: makeDefaultProgress('flowConnect'),
  trafficJam: makeDefaultProgress('trafficJam'),
  blockFit: makeDefaultProgress('blockFit'),
  boltOut: makeDefaultProgress('boltOut'),
  helixDrop: makeDefaultProgress('helixDrop'),
  zooDoku: makeDefaultProgress('zooDoku'),
  arrowChain: makeDefaultProgress('arrowChain'),
  targetHit: makeDefaultProgress('targetHit'),
  shadowStitch: makeDefaultProgress('shadowStitch'),
  magnetSplit: makeDefaultProgress('magnetSplit'),
  gemCannon: makeDefaultProgress('gemCannon'),
});

export const DEFAULT_ACHIEVEMENTS: Achievement[] = [
  {
    id: 'first_launch',
    title: 'Welcome Explorer',
    description: 'Enter the Blinzo universe for the first time.',
    rewardCoins: 50,
    unlocked: true,
    unlockedAt: new Date().toISOString(),
    progress: 1,
    target: 1,
    accentColor: Colors.mint,
  },
  {
    id: 'play_3_games',
    title: 'Arcade Hopper',
    description: 'Play 3 different mini-games.',
    rewardCoins: 100,
    unlocked: false,
    unlockedAt: null,
    progress: 0,
    target: 3,
    accentColor: Colors.electricBlue,
  },
  {
    id: 'arrow_master',
    title: 'Arrow Tactician',
    description: 'Complete 5 levels in Arrow Escape.',
    rewardCoins: 150,
    unlocked: false,
    unlockedAt: null,
    progress: 0,
    target: 5,
    accentColor: Colors.purple,
  },
  {
    id: 'coin_collector',
    title: 'Treasure Hunter',
    description: 'Collect 500 PlayCoins across all games.',
    rewardCoins: 200,
    unlocked: false,
    unlockedAt: null,
    progress: 0,
    target: 500,
    accentColor: Colors.yellow,
  },
  {
    id: 'kids_genius',
    title: 'Brain Mania Star',
    description: 'Play 3 different Kids & Brain Zone games.',
    rewardCoins: 120,
    unlocked: false,
    unlockedAt: null,
    progress: 0,
    target: 3,
    accentColor: Colors.mint,
  },
  {
    id: 'master_10_games',
    title: 'Universe Explorer',
    description: 'Play 10 different Blinzo mini-games.',
    rewardCoins: 250,
    unlocked: false,
    unlockedAt: null,
    progress: 0,
    target: 10,
    accentColor: Colors.coral,
  },
];

export const DEFAULT_COSMETICS: CosmeticReward[] = [
  {
    id: 'avatar_sparky',
    name: 'Sparky Bot',
    description: 'Default Blinzo cosmic mascot.',
    cost: 0,
    unlocked: true,
    equipped: true,
    previewColor: Colors.cyan,
    type: 'avatar',
  },
  {
    id: 'avatar_blaze',
    name: 'Blaze Comet',
    description: 'Fiery coral & orange arcade racer.',
    cost: 150,
    unlocked: false,
    equipped: false,
    previewColor: Colors.coral,
    type: 'avatar',
  },
  {
    id: 'avatar_astro',
    name: 'Brainy Owl',
    description: 'Unlocks automatically after 3 Kids & Brain games or 180 Coins.',
    cost: 180,
    unlocked: false,
    equipped: false,
    previewColor: Colors.electricBlue,
    type: 'avatar',
  },
  {
    id: 'trail_rainbow',
    name: 'Prism Trail',
    description: 'Glowing rainbow sparks on ball games.',
    cost: 250,
    unlocked: false,
    equipped: false,
    previewColor: Colors.pink,
    type: 'trail',
  },
  {
    id: 'theme_mint',
    name: 'Mint Nebula',
    description: 'Fresh mint & cyan profile badge.',
    cost: 300,
    unlocked: false,
    equipped: false,
    previewColor: Colors.mint,
    type: 'theme',
  },
  {
    id: 'theme_gold',
    name: 'Champion Gold',
    description: 'Unlocks automatically at Gold Rank in any game or 400 Coins.',
    cost: 400,
    unlocked: false,
    equipped: false,
    previewColor: Colors.yellow,
    type: 'theme',
  },
];

export function getTodayDateKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

export function createDefaultDailyChallenges(): DailyChallengesState {
  return {
    dateKey: getTodayDateKey(),
    challenges: [
      {
        id: 'daily_arrow',
        title: 'Clear the Board',
        description: 'Complete 2 rounds of Arrow Escape.',
        gameId: 'arrowEscape',
        targetCount: 2,
        currentCount: 0,
        rewardCoins: 60,
        completed: false,
        claimed: false,
      },
      {
        id: 'daily_stack',
        title: 'Skyline Builder',
        description: 'Reach a score of 15 in Perfect Stack.',
        gameId: 'perfectStack',
        targetCount: 15,
        currentCount: 0,
        rewardCoins: 80,
        completed: false,
        claimed: false,
      },
      {
        id: 'daily_rush',
        title: '3D Speedster',
        description: 'Finish 1 run in Ball Rush.',
        gameId: 'ballRush',
        targetCount: 1,
        currentCount: 0,
        rewardCoins: 100,
        completed: false,
        claimed: false,
      },
    ],
  };
}

async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    if (parsed === null || typeof parsed !== typeof fallback) {
      return fallback;
    }
    return parsed;
  } catch {
    return fallback;
  }
}

async function writeJson<T>(key: string, value: T): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage failures are non-fatal; keep app responsive offline.
  }
}

export const StorageService = {
  getSettings: () => readJson<AppSettings>(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS),
  saveSettings: (settings: AppSettings) => writeJson(STORAGE_KEYS.SETTINGS, settings),

  getHighScores: async (): Promise<HighScoreMap> => ({
    ...DEFAULT_HIGH_SCORES,
    ...(await readJson<Partial<HighScoreMap>>(STORAGE_KEYS.HIGH_SCORES, DEFAULT_HIGH_SCORES)),
  }),
  saveHighScores: (scores: HighScoreMap) => writeJson(STORAGE_KEYS.HIGH_SCORES, scores),

  getGameProgress: async (): Promise<GameProgressMap> => ({
    ...createDefaultGameProgress(),
    ...(await readJson<Partial<GameProgressMap>>(
      STORAGE_KEYS.GAME_PROGRESS,
      createDefaultGameProgress()
    )),
  }),
  saveGameProgress: (progress: GameProgressMap) =>
    writeJson(STORAGE_KEYS.GAME_PROGRESS, progress),

  getCoins: async (): Promise<number> => {
    const val = await readJson<number>(STORAGE_KEYS.COINS, 120);
    return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? val : 120;
  },
  saveCoins: (coins: number) => writeJson(STORAGE_KEYS.COINS, Math.max(0, Math.floor(coins))),

  getRecentGames: () => readJson<GameId[]>(STORAGE_KEYS.RECENT_GAMES, []),
  saveRecentGames: (games: GameId[]) => writeJson(STORAGE_KEYS.RECENT_GAMES, games),

  getAchievements: async (): Promise<Achievement[]> => {
    const stored = await readJson<Achievement[]>(STORAGE_KEYS.ACHIEVEMENTS, DEFAULT_ACHIEVEMENTS);
    const byId = new Map(stored.map((a) => [a.id, a]));
    return DEFAULT_ACHIEVEMENTS.map((def) => byId.get(def.id) ?? def);
  },
  saveAchievements: (achievements: Achievement[]) =>
    writeJson(STORAGE_KEYS.ACHIEVEMENTS, achievements),

  getCosmetics: async (): Promise<CosmeticReward[]> => {
    const stored = await readJson<CosmeticReward[]>(STORAGE_KEYS.COSMETICS, DEFAULT_COSMETICS);
    const byId = new Map(stored.map((c) => [c.id, c]));
    return DEFAULT_COSMETICS.map((def) => byId.get(def.id) ?? def);
  },
  saveCosmetics: (cosmetics: CosmeticReward[]) =>
    writeJson(STORAGE_KEYS.COSMETICS, cosmetics),

  getDailyChallenges: async (): Promise<DailyChallengesState> => {
    const today = getTodayDateKey();
    const stored = await readJson<DailyChallengesState>(
      STORAGE_KEYS.DAILY_CHALLENGES,
      createDefaultDailyChallenges()
    );
    if (!stored || stored.dateKey !== today || !Array.isArray(stored.challenges)) {
      const fresh = createDefaultDailyChallenges();
      await writeJson(STORAGE_KEYS.DAILY_CHALLENGES, fresh);
      return fresh;
    }
    return stored;
  },
  saveDailyChallenges: (state: DailyChallengesState) =>
    writeJson(STORAGE_KEYS.DAILY_CHALLENGES, state),

  clearAllProgress: async (): Promise<void> => {
    try {
      await AsyncStorage.multiRemove([
        STORAGE_KEYS.GAME_PROGRESS,
        STORAGE_KEYS.HIGH_SCORES,
        STORAGE_KEYS.ACHIEVEMENTS,
        STORAGE_KEYS.COINS,
        STORAGE_KEYS.DAILY_CHALLENGES,
        STORAGE_KEYS.RECENT_GAMES,
        STORAGE_KEYS.COSMETICS,
      ]);
    } catch {
      // Safe fallback
    }
  },
};
