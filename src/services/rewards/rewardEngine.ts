import { Colors } from '@/theme';
import { GameMasteryInfo, GameProgress, MasteryRank } from '@/types';

const RANK_THRESHOLDS: Array<{ rank: MasteryRank; minScore: number; color: string; bonus: number }> = [
  { rank: 'Unranked', minScore: 0, color: Colors.textMuted, bonus: 0 },
  { rank: 'Bronze', minScore: 1, color: '#D97706', bonus: 25 },
  { rank: 'Silver', minScore: 100, color: '#94A3B8', bonus: 40 },
  { rank: 'Gold', minScore: 250, color: '#FFC800', bonus: 80 },
  { rank: 'Diamond', minScore: 500, color: '#06B6D4', bonus: 150 },
];

export function getGameMastery(progress: GameProgress): GameMasteryInfo {
  const effectiveScore = Math.max(progress.bestScore, progress.gamesPlayed > 0 ? 1 : 0);

  let currentIdx = 0;
  for (let i = 0; i < RANK_THRESHOLDS.length; i++) {
    if (effectiveScore >= RANK_THRESHOLDS[i].minScore) {
      currentIdx = i;
    }
  }

  const current = RANK_THRESHOLDS[currentIdx];
  const next = RANK_THRESHOLDS[currentIdx + 1] ?? null;

  if (!next) {
    return {
      rank: current.rank,
      rankColor: current.color,
      nextRank: null,
      nextScoreTarget: current.minScore,
      progress: 1,
    };
  }

  const span = Math.max(1, next.minScore - current.minScore);
  const ratio = Math.max(0, Math.min(1, (effectiveScore - current.minScore) / span));

  return {
    rank: current.rank,
    rankColor: current.color,
    nextRank: next.rank,
    nextScoreTarget: next.minScore,
    progress: ratio,
  };
}

export function calculateAutoBonusCoins(
  prevProgress: GameProgress,
  newScore: number
): {
  firstPlayBonus: number;
  newBestBonus: number;
  rankUpBonus: number;
} {
  const firstPlayBonus = prevProgress.gamesPlayed === 0 ? 25 : 0;
  const newBestBonus =
    prevProgress.bestScore > 0 && newScore > prevProgress.bestScore ? 15 : 0;

  const prevRank = getGameMastery(prevProgress).rank;
  const nextProgress: GameProgress = {
    ...prevProgress,
    gamesPlayed: prevProgress.gamesPlayed + 1,
    bestScore: Math.max(prevProgress.bestScore, newScore),
  };
  const nextRank = getGameMastery(nextProgress).rank;

  let rankUpBonus = 0;
  if (nextRank !== prevRank) {
    const spec = RANK_THRESHOLDS.find((r) => r.rank === nextRank);
    rankUpBonus = spec?.bonus ?? 0;
  }

  return { firstPlayBonus, newBestBonus, rankUpBonus };
}
