import { GameId } from './game';

export type GraphicsQuality = 'hd' | 'full_hd' | 'ultra_hd';
export type TargetFps = 60 | 90 | 120;
export type ThemeMode = 'light' | 'dark';

export interface AppSettings {
  soundEnabled: boolean;
  musicEnabled: boolean;
  hapticsEnabled: boolean;
  graphicsQuality: GraphicsQuality;
  targetFps: TargetFps;
  themeMode?: ThemeMode;
}

export interface DailyChallenge {
  id: string;
  title: string;
  description: string;
  gameId: GameId;
  targetCount: number;
  currentCount: number;
  rewardCoins: number;
  completed: boolean;
  claimed: boolean;
}

export interface DailyChallengesState {
  dateKey: string;
  challenges: DailyChallenge[];
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  rewardCoins: number;
  unlocked: boolean;
  unlockedAt: string | null;
  progress: number;
  target: number;
  accentColor: string;
}

export interface CosmeticReward {
  id: string;
  name: string;
  description: string;
  cost: number;
  unlocked: boolean;
  equipped: boolean;
  previewColor: string;
  type: 'avatar' | 'trail' | 'theme';
}

export type MasteryRank = 'Unranked' | 'Bronze' | 'Silver' | 'Gold' | 'Diamond';

export interface GameMasteryInfo {
  rank: MasteryRank;
  rankColor: string;
  nextRank: MasteryRank | null;
  nextScoreTarget: number;
  progress: number;
}
