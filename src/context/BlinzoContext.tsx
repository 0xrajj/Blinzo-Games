import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  Achievement,
  AppSettings,
  CosmeticReward,
  DailyChallengesState,
  GameId,
  GameProgressMap,
  HighScoreMap,
} from '@/types';
import {
  createDefaultDailyChallenges,
  createDefaultGameProgress,
  DEFAULT_ACHIEVEMENTS,
  DEFAULT_COSMETICS,
  DEFAULT_HIGH_SCORES,
  DEFAULT_SETTINGS,
  StorageService,
} from '@/services/storage/storageService';
import { AudioService } from '@/services/audio/audioService';
import { calculateAutoBonusCoins, getGameMastery } from '@/services/rewards/rewardEngine';
import { GAMES_REGISTRY } from '@/games/registry';

export type DifficultyLevel = 'easy' | 'medium' | 'hard';

interface GameResultPayload {
  gameId: GameId;
  score: number;
  coinsEarned: number;
  levelCompleted?: number;
  won?: boolean;
}

interface BlinzoContextValue {
  isReady: boolean;
  isDark: boolean;
  settings: AppSettings;
  coins: number;
  highScores: HighScoreMap;
  gameProgress: GameProgressMap;
  recentGames: GameId[];
  dailyChallenges: DailyChallengesState;
  achievements: Achievement[];
  cosmetics: CosmeticReward[];
  selectedPlayMode: 'bot' | 'friend';
  selectedDifficulty: DifficultyLevel;
  pendingLaunchGameId: GameId | null;
  setSelectedPlayMode: (mode: 'bot' | 'friend') => void;
  setSelectedDifficulty: (level: DifficultyLevel) => void;
  requestLaunchGame: (gameId: GameId) => void;
  cancelLaunchGame: () => void;
  updateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  addCoins: (amount: number) => Promise<void>;
  markGameOpened: (gameId: GameId) => Promise<void>;
  recordGameResult: (result: GameResultPayload) => Promise<void>;
  claimDailyChallenge: (challengeId: string) => Promise<void>;
  unlockOrEquipCosmetic: (cosmeticId: string) => Promise<boolean>;
  resetAllData: () => Promise<void>;
}

const BlinzoContext = createContext<BlinzoContextValue | null>(null);

export const BlinzoProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isReady, setIsReady] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [coins, setCoins] = useState<number>(120);
  const [highScores, setHighScores] = useState<HighScoreMap>(DEFAULT_HIGH_SCORES);
  const [gameProgress, setGameProgress] = useState<GameProgressMap>(createDefaultGameProgress());
  const [recentGames, setRecentGames] = useState<GameId[]>([]);
  const [selectedPlayMode, setSelectedPlayMode] = useState<'bot' | 'friend'>('bot');
  const [selectedDifficulty, setSelectedDifficulty] = useState<DifficultyLevel>('medium');
  const [pendingLaunchGameId, setPendingLaunchGameId] = useState<GameId | null>(null);

  const requestLaunchGame = useCallback((gameId: GameId) => {
    AudioService.playEffect('tap');
    setPendingLaunchGameId(gameId);
  }, []);

  const cancelLaunchGame = useCallback(() => {
    setPendingLaunchGameId(null);
  }, []);
  const [dailyChallenges, setDailyChallenges] = useState<DailyChallengesState>(
    createDefaultDailyChallenges()
  );
  const [achievements, setAchievements] = useState<Achievement[]>(DEFAULT_ACHIEVEMENTS);
  const [cosmetics, setCosmetics] = useState<CosmeticReward[]>(DEFAULT_COSMETICS);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const [
        loadedSettings,
        loadedCoins,
        loadedScores,
        loadedProgress,
        loadedRecent,
        loadedChallenges,
        loadedAchievements,
        loadedCosmetics,
      ] = await Promise.all([
        StorageService.getSettings(),
        StorageService.getCoins(),
        StorageService.getHighScores(),
        StorageService.getGameProgress(),
        StorageService.getRecentGames(),
        StorageService.getDailyChallenges(),
        StorageService.getAchievements(),
        StorageService.getCosmetics(),
      ]);

      AudioService.updateSettings(loadedSettings);

      if (!mounted) return;
      setSettings(loadedSettings);
      setCoins(loadedCoins);
      setHighScores(loadedScores);
      setGameProgress(loadedProgress);
      setRecentGames(loadedRecent);
      setDailyChallenges(loadedChallenges);
      setAchievements(loadedAchievements);
      setCosmetics(loadedCosmetics);
      setIsReady(true);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const updateSettings = useCallback(
    async (partial: Partial<AppSettings>) => {
      const next = { ...settings, ...partial };
      setSettings(next);
      AudioService.updateSettings(next);
      await StorageService.saveSettings(next);
    },
    [settings]
  );

  const addCoins = useCallback(
    async (amount: number) => {
      const next = Math.max(0, coins + amount);
      setCoins(next);
      await StorageService.saveCoins(next);
    },
    [coins]
  );

  const markGameOpened = useCallback(
    async (gameId: GameId) => {
      const nextRecent = [gameId, ...recentGames.filter((id) => id !== gameId)].slice(0, 4);
      setRecentGames(nextRecent);
      await StorageService.saveRecentGames(nextRecent);
    },
    [recentGames]
  );

  const recordGameResult = useCallback(
    async ({ gameId, score, coinsEarned, levelCompleted, won }: GameResultPayload) => {
      const prevProg = gameProgress[gameId];
      const { firstPlayBonus, newBestBonus, rankUpBonus } = calculateAutoBonusCoins(
        prevProg,
        score
      );
      const totalRunCoins = coinsEarned + firstPlayBonus + newBestBonus + rankUpBonus;

      const prevBest = highScores[gameId] ?? 0;
      const nextBest = Math.max(prevBest, score);
      const nextHighScores: HighScoreMap = {
        ...highScores,
        [gameId]: nextBest,
      };
      setHighScores(nextHighScores);
      await StorageService.saveHighScores(nextHighScores);

      const nextUnlocked =
        won && levelCompleted
          ? Math.max(prevProg.unlockedLevel, levelCompleted + 1)
          : prevProg.unlockedLevel;
      const nextMaxLevel = levelCompleted
        ? Math.max(prevProg.maxLevelReached, levelCompleted)
        : prevProg.maxLevelReached;

      const nextProgress: GameProgressMap = {
        ...gameProgress,
        [gameId]: {
          ...prevProg,
          unlockedLevel: nextUnlocked,
          maxLevelReached: nextMaxLevel,
          gamesPlayed: prevProg.gamesPlayed + 1,
          bestScore: nextBest,
          totalCoinsEarned: prevProg.totalCoinsEarned + totalRunCoins,
          lastPlayedAt: new Date().toISOString(),
        },
      };
      setGameProgress(nextProgress);
      await StorageService.saveGameProgress(nextProgress);

      // Update daily challenges
      const updatedChallenges: DailyChallengesState = {
        ...dailyChallenges,
        challenges: dailyChallenges.challenges.map((ch) => {
          if (ch.gameId !== gameId || ch.completed) return ch;
          let nextCount = ch.currentCount;
          if (ch.id === 'daily_arrow' && won) {
            nextCount = Math.min(ch.targetCount, ch.currentCount + 1);
          } else if (ch.id === 'daily_stack') {
            nextCount = Math.min(ch.targetCount, Math.max(ch.currentCount, score));
          } else if (ch.id === 'daily_rush' && won) {
            nextCount = Math.min(ch.targetCount, ch.currentCount + 1);
          }
          return {
            ...ch,
            currentCount: nextCount,
            completed: nextCount >= ch.targetCount,
          };
        }),
      };
      setDailyChallenges(updatedChallenges);
      await StorageService.saveDailyChallenges(updatedChallenges);

      // Update achievements & collect automatic achievement coin payouts
      const distinctPlayed = Object.values(nextProgress).filter((p) => p.gamesPlayed > 0).length;
      const distinctKidsPlayed = GAMES_REGISTRY.filter(
        (g) => g.isKids && nextProgress[g.id]?.gamesPlayed > 0
      ).length;
      const arrowMax = nextProgress.arrowEscape.maxLevelReached;
      const totalCoinsAll = Object.values(nextProgress).reduce(
        (sum, p) => sum + p.totalCoinsEarned,
        0
      );

      let achievementBonusCoins = 0;
      const nextAchievements = achievements.map((ach) => {
        if (ach.unlocked) return ach;
        let progress = ach.progress;
        if (ach.id === 'play_3_games') progress = Math.min(ach.target, distinctPlayed);
        if (ach.id === 'arrow_master') progress = Math.min(ach.target, arrowMax);
        if (ach.id === 'coin_collector') progress = Math.min(ach.target, totalCoinsAll);
        if (ach.id === 'kids_genius') progress = Math.min(ach.target, distinctKidsPlayed);
        if (ach.id === 'master_10_games') progress = Math.min(ach.target, distinctPlayed);
        const unlocked = progress >= ach.target;
        if (unlocked) achievementBonusCoins += ach.rewardCoins;
        return {
          ...ach,
          progress,
          unlocked,
          unlockedAt: unlocked ? new Date().toISOString() : null,
        };
      });
      setAchievements(nextAchievements);
      await StorageService.saveAchievements(nextAchievements);

      // Automatic milestone cosmetic unlocks
      const hasAnyGoldOrDiamond = Object.values(nextProgress).some((p) => {
        const r = getGameMastery(p).rank;
        return r === 'Gold' || r === 'Diamond';
      });
      const nextCosmetics = cosmetics.map((c) => {
        if (c.unlocked) return c;
        if (c.id === 'avatar_astro' && distinctKidsPlayed >= 3) {
          return { ...c, unlocked: true };
        }
        if (c.id === 'theme_gold' && hasAnyGoldOrDiamond) {
          return { ...c, unlocked: true };
        }
        return c;
      });
      setCosmetics(nextCosmetics);
      await StorageService.saveCosmetics(nextCosmetics);

      const nextCoins = Math.max(0, coins + totalRunCoins + achievementBonusCoins);
      setCoins(nextCoins);
      await StorageService.saveCoins(nextCoins);
    },
    [coins, highScores, gameProgress, dailyChallenges, achievements, cosmetics]
  );

  const claimDailyChallenge = useCallback(
    async (challengeId: string) => {
      const target = dailyChallenges.challenges.find((c) => c.id === challengeId);
      if (!target || !target.completed || target.claimed) return;

      const updated: DailyChallengesState = {
        ...dailyChallenges,
        challenges: dailyChallenges.challenges.map((c) =>
          c.id === challengeId ? { ...c, claimed: true } : c
        ),
      };
      setDailyChallenges(updated);
      await StorageService.saveDailyChallenges(updated);
      await addCoins(target.rewardCoins);
      await AudioService.playEffect('coin');
    },
    [dailyChallenges, addCoins]
  );

  const unlockOrEquipCosmetic = useCallback(
    async (cosmeticId: string): Promise<boolean> => {
      const target = cosmetics.find((c) => c.id === cosmeticId);
      if (!target) return false;

      if (!target.unlocked) {
        if (coins < target.cost) return false;
        const remaining = coins - target.cost;
        setCoins(remaining);
        await StorageService.saveCoins(remaining);
      }

      const nextCosmetics = cosmetics.map((c) => {
        if (c.id === cosmeticId) {
          return { ...c, unlocked: true, equipped: true };
        }
        if (c.type === target.type) {
          return { ...c, equipped: false };
        }
        return c;
      });
      setCosmetics(nextCosmetics);
      await StorageService.saveCosmetics(nextCosmetics);
      await AudioService.playEffect('select');
      return true;
    },
    [cosmetics, coins]
  );

  const resetAllData = useCallback(async () => {
    await StorageService.clearAllProgress();
    const defaultProgress = createDefaultGameProgress();
    const defaultChallenges = createDefaultDailyChallenges();
    setCoins(120);
    setHighScores(DEFAULT_HIGH_SCORES);
    setGameProgress(defaultProgress);
    setRecentGames([]);
    setDailyChallenges(defaultChallenges);
    setAchievements(DEFAULT_ACHIEVEMENTS);
    setCosmetics(DEFAULT_COSMETICS);
  }, []);

  const isDark = settings.themeMode === 'dark';
  const contextValue = useMemo<BlinzoContextValue>(
    () => ({
      isReady,
      isDark,
      settings,
      coins,
      highScores,
      gameProgress,
      recentGames,
      dailyChallenges,
      achievements,
      cosmetics,
      selectedPlayMode,
      selectedDifficulty,
      pendingLaunchGameId,
      setSelectedPlayMode,
      setSelectedDifficulty,
      requestLaunchGame,
      cancelLaunchGame,
      updateSettings,
      addCoins,
      markGameOpened,
      recordGameResult,
      claimDailyChallenge,
      unlockOrEquipCosmetic,
      resetAllData,
    }),
    [
      isReady,
      isDark,
      settings,
      coins,
      highScores,
      gameProgress,
      recentGames,
      dailyChallenges,
      achievements,
      cosmetics,
      selectedPlayMode,
      selectedDifficulty,
      pendingLaunchGameId,
      requestLaunchGame,
      cancelLaunchGame,
      updateSettings,
      addCoins,
      markGameOpened,
      recordGameResult,
      claimDailyChallenge,
      unlockOrEquipCosmetic,
      resetAllData,
    ]
  );

  return (
    <BlinzoContext.Provider value={contextValue}>
      {children}
    </BlinzoContext.Provider>
  );
};

export function useBlinzo(): BlinzoContextValue {
  const ctx = useContext(BlinzoContext);
  if (!ctx) {
    throw new Error('useBlinzo must be used within a BlinzoProvider');
  }
  return ctx;
}
