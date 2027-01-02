export const WORLD_XP_PER_MINUTE = 1;
export const PRO_DRAW_XP_PER_MINUTE = 2;
export const NOTRI_XP_MULTIPLIER = 1.5;
export const NOTRI_PRO_XP_MULTIPLIER = 2;
export const MAX_ACCOUNT_LEVEL = 100;

export interface LevelProgress {
  level: number;
  totalXp: number;
  currentLevelStartXp: number;
  nextLevelXp: number;
  xpIntoLevel: number;
  xpNeededForNext: number;
  progressRatio: number;
  progressPct: number;
}

export function getXpMultiplier(flags?: {
  isNotri?: boolean;
  isNotriPro?: boolean;
}): number {
  if (flags?.isNotriPro) return NOTRI_PRO_XP_MULTIPLIER;
  if (flags?.isNotri) return NOTRI_XP_MULTIPLIER;
  return 1;
}

export function getXpGainPerMinute(options: {
  isProDrawing?: boolean;
  isNotri?: boolean;
  isNotriPro?: boolean;
}): number {
  const base = options.isProDrawing ? PRO_DRAW_XP_PER_MINUTE : WORLD_XP_PER_MINUTE;
  return base * getXpMultiplier(options);
}

/**
 * Returns the XP required to advance from `level` to `level + 1`:
 * - Level 1 -> 2: 25 XP
 * - Level L -> L+1 (L >= 2): totalXpToReach(L) + 50 * L
 */
export function getXpRequiredForNextLevel(level: number, totalXpAtLevel?: number): number {
  const safeLevel = Math.max(1, Math.floor(level));
  if (safeLevel === 1) return 25;
  const baseTotal =
    typeof totalXpAtLevel === 'number' && Number.isFinite(totalXpAtLevel)
      ? totalXpAtLevel
      : getTotalXpForLevel(safeLevel);
  return baseTotal + 50 * safeLevel;
}

/**
 * Returns the cumulative XP threshold required to reach `targetLevel` (Level 1 = 0 XP).
 */
export function getTotalXpForLevel(targetLevel: number): number {
  const safeTarget = Math.max(1, Math.min(MAX_ACCOUNT_LEVEL, Math.floor(targetLevel)));
  let total = 0;
  for (let lvl = 1; lvl < safeTarget; lvl += 1) {
    const needed = lvl === 1 ? 25 : total + 50 * lvl;
    total += needed;
  }
  return total;
}

export function computeLevelProgress(rawTotalXp: number | null | undefined): LevelProgress {
  const totalXp =
    typeof rawTotalXp === 'number' && Number.isFinite(rawTotalXp) && rawTotalXp > 0
      ? Math.round(rawTotalXp * 100) / 100
      : 0;

  let level = 1;
  let currentLevelStartXp = 0;
  let xpNeededForNext = 25;

  while (level < MAX_ACCOUNT_LEVEL && totalXp >= currentLevelStartXp + xpNeededForNext) {
    currentLevelStartXp += xpNeededForNext;
    level += 1;
    xpNeededForNext = currentLevelStartXp + 50 * level;
  }

  const xpIntoLevel = Math.max(0, Math.round((totalXp - currentLevelStartXp) * 100) / 100);
  const nextLevelXp = currentLevelStartXp + xpNeededForNext;
  const progressRatio =
    xpNeededForNext > 0 ? Math.max(0, Math.min(1, xpIntoLevel / xpNeededForNext)) : 1;
  const progressPct = Math.round(progressRatio * 100);

  return {
    level,
    totalXp,
    currentLevelStartXp,
    nextLevelXp,
    xpIntoLevel,
    xpNeededForNext,
    progressRatio,
    progressPct,
  };
}

export function formatXpNumber(xp: number): string {
  const safe = Number.isFinite(xp) && xp > 0 ? Math.round(xp * 10) / 10 : 0;
  if (Number.isInteger(safe)) {
    return safe.toLocaleString('en-US');
  }
  return safe.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}
