import type { AttributeId } from './types.ts';
import { attributeScore } from './xp.ts';

/**
 * A deliberately granular ladder: six letters with three subdivisions each,
 * plus a capstone SS rank. It is based on a 0..100 score so attributes,
 * trees and the character all share one vocabulary.
 *
 * SS starts at 90, which is roughly 20k attribute XP (~200 focused sessions).
 * A couple of good months should get you to B/A in one area, not to the top.
 */
export const RANK_THRESHOLDS = [
  { tier: 'E3', label: 'E III', at: 0 },
  { tier: 'E2', label: 'E II', at: 5 },
  { tier: 'E1', label: 'E I', at: 10 },
  { tier: 'D3', label: 'D III', at: 15 },
  { tier: 'D2', label: 'D II', at: 20 },
  { tier: 'D1', label: 'D I', at: 25 },
  { tier: 'C3', label: 'C III', at: 30 },
  { tier: 'C2', label: 'C II', at: 35 },
  { tier: 'C1', label: 'C I', at: 40 },
  { tier: 'B3', label: 'B III', at: 45 },
  { tier: 'B2', label: 'B II', at: 50 },
  { tier: 'B1', label: 'B I', at: 55 },
  { tier: 'A3', label: 'A III', at: 60 },
  { tier: 'A2', label: 'A II', at: 65 },
  { tier: 'A1', label: 'A I', at: 70 },
  { tier: 'S3', label: 'S III', at: 75 },
  { tier: 'S2', label: 'S II', at: 80 },
  { tier: 'S1', label: 'S I', at: 85 },
  { tier: 'SS', label: 'SS', at: 90 },
] as const;

export type RankTier = (typeof RANK_THRESHOLDS)[number]['tier'];
export type RankLetter = 'E' | 'D' | 'C' | 'B' | 'A' | 'S';

export interface RankInfo {
  tier: RankTier;
  label: string;
  /** 0..100 score this rank is derived from. */
  score: number;
  /** Lower bound of the current rank. */
  at: number;
  /** Next rank lower bound, or null at SS. */
  nextAt: number | null;
  /** 0..1 progress inside the current rank. 1 at SS. */
  progress: number;
}

export interface OverallRankInput {
  attributeScores: Record<AttributeId, number>;
  mastered: number;
  totalNodes: number;
}

export function rankFromScore(rawScore: number): RankInfo {
  const score = clamp(rawScore, 0, 100);
  let index = 0;
  for (let cursor = 0; cursor < RANK_THRESHOLDS.length; cursor++) {
    const threshold = RANK_THRESHOLDS[cursor];
    if (threshold && score >= threshold.at) index = cursor;
  }

  const current = RANK_THRESHOLDS[index]!;
  const next = RANK_THRESHOLDS[index + 1];
  const nextAt = next ? next.at : null;
  const progress =
    nextAt === null ? 1 : clamp((score - current.at) / Math.max(0.0001, nextAt - current.at), 0, 1);

  return {
    tier: current.tier,
    label: current.label,
    score: round1(score),
    at: current.at,
    nextAt,
    progress: round4(progress),
  };
}

export function rankFromXp(xp: number): RankInfo {
  return rankFromScore(attributeScore(Math.max(0, xp)));
}

/**
 * Overall rank rewards both breadth (all attributes) and depth (tree mastery),
 * so grinding one stat cannot produce a top rank on its own.
 */
export function overallRank(input: OverallRankInput): RankInfo {
  const scores = Object.values(input.attributeScores);
  const breadth = scores.length > 0 ? scores.reduce((sum, value) => sum + value, 0) / scores.length : 0;
  const mastery = input.totalNodes > 0 ? (input.mastered / input.totalNodes) * 100 : 0;
  return rankFromScore(breadth * 0.65 + mastery * 0.35);
}

/** Tree rank blends mastered nodes with the average completion of every node. */
export function treeRank(input: { mastered: number; total: number; completion: number }): RankInfo {
  if (input.total <= 0) return rankFromScore(0);
  const mastered = (input.mastered / input.total) * 100;
  const completion = clamp(input.completion, 0, 1) * 100;
  return rankFromScore(mastered * 0.6 + completion * 0.4);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}
