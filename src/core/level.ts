export const MAX_LEVEL = 99;

/**
 * XP needed to go from `level` to `level + 1`.
 * Deliberately slow: level 50 should mean "a decade of consistency", not a good month.
 */
export function xpToNext(level: number): number {
  if (level >= MAX_LEVEL) return Number.POSITIVE_INFINITY;
  if (level < 1) throw new Error(`Level must be >= 1, got ${level}`);
  return Math.round((100 * Math.pow(level, 1.3)) / 10) * 10;
}

/** Cumulative XP required to reach `level` from level 1. */
export function totalXpForLevel(level: number): number {
  if (level < 1) throw new Error(`Level must be >= 1, got ${level}`);
  let total = 0;
  for (let current = 1; current < Math.min(level, MAX_LEVEL); current++) {
    total += xpToNext(current);
  }
  return total;
}

export interface LevelInfo {
  level: number;
  totalXp: number;
  xpIntoLevel: number;
  xpForNext: number;
  /** 0..1, how far into the current level. 1 at max level. */
  progress: number;
  title: string;
}

export function levelFromXp(totalXp: number): LevelInfo {
  let remaining = Math.max(0, totalXp);
  let level = 1;

  while (level < MAX_LEVEL) {
    const needed = xpToNext(level);
    if (remaining < needed) break;
    remaining -= needed;
    level += 1;
  }

  const xpForNext = level >= MAX_LEVEL ? 0 : xpToNext(level);
  return {
    level,
    totalXp: Math.max(0, totalXp),
    xpIntoLevel: Math.round(remaining * 100) / 100,
    xpForNext,
    progress: level >= MAX_LEVEL ? 1 : Math.min(1, remaining / xpForNext),
    title: titleForLevel(level),
  };
}

export function titleForLevel(level: number): string {
  if (level >= 50) return 'Legend';
  if (level >= 35) return 'Elite';
  if (level >= 20) return 'Veteran';
  if (level >= 10) return 'Adept';
  if (level >= 5) return 'Apprentice';
  return 'Novice';
}
