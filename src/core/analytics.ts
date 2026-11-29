import type { Domain } from './types.ts';
import { daysBetween } from './quests.ts';

/**
 * Normalized Shannon entropy of how time is spread across domains.
 * 0 = everything in one domain, 1 = perfectly even across the domains you touched.
 */
export function balanceIndex(minutesByDomain: Readonly<Record<string, number>>): number {
  const values = Object.values(minutesByDomain).filter((minutes) => minutes > 0);
  if (values.length <= 1) return 0;

  const total = values.reduce((sum, minutes) => sum + minutes, 0);
  if (total <= 0) return 0;

  let entropy = 0;
  for (const minutes of values) {
    const share = minutes / total;
    entropy -= share * Math.log(share);
  }
  return entropy / Math.log(values.length);
}

export function focusRatio(
  minutesByDomain: Readonly<Record<string, number>>,
  focusDomains: readonly string[],
): number {
  let total = 0;
  let focused = 0;
  for (const [domainId, minutes] of Object.entries(minutesByDomain)) {
    total += minutes;
    if (focusDomains.includes(domainId)) focused += minutes;
  }
  return total > 0 ? focused / total : 0;
}

export function consistency(activeDays: number, periodDays: number): number {
  if (periodDays <= 0) return 0;
  return Math.min(1, Math.max(0, activeDays / periodDays));
}

export interface RegretFlag {
  domainId: string;
  priority: number;
  daysSince: number;
  never: boolean;
}

/**
 * Domains you declared important but have not touched. This is the honest
 * counterpart to the XP bar: it measures the gap between intent and behaviour.
 */
export function regretFlags(
  domains: readonly Domain[],
  lastActivityDay: Readonly<Record<string, string | undefined>>,
  today: string,
  thresholdDays = 30,
  minPriority = 4,
): RegretFlag[] {
  const flags: RegretFlag[] = [];
  for (const domain of domains) {
    if (domain.status === 'archived') continue;
    if (domain.priority < minPriority) continue;
    const last = lastActivityDay[domain.id];
    if (!last) {
      flags.push({ domainId: domain.id, priority: domain.priority, daysSince: Number.POSITIVE_INFINITY, never: true });
      continue;
    }
    const daysSince = Math.max(0, daysBetween(last, today));
    if (daysSince >= thresholdDays) {
      flags.push({ domainId: domain.id, priority: domain.priority, daysSince, never: false });
    }
  }
  return flags.sort((a, b) => b.priority - a.priority || b.daysSince - a.daysSince);
}

/** Input (reading, courses) vs output (code, writing, competitions). */
export function inputOutputRatio(
  minutesByDomain: Readonly<Record<string, number>>,
  domains: ReadonlyMap<string, Domain>,
): number | null {
  let input = 0;
  let output = 0;
  for (const [domainId, minutes] of Object.entries(minutesByDomain)) {
    const role = domains.get(domainId)?.ioRole;
    if (role === 'input') input += minutes;
    if (role === 'output') output += minutes;
  }
  if (input === 0 && output === 0) return null;
  if (output === 0) return Number.POSITIVE_INFINITY;
  return input / output;
}

export function spearman(xs: readonly number[], ys: readonly number[]): number | null {
  if (xs.length !== ys.length || xs.length < 3) return null;
  return pearson(rank(xs), rank(ys));
}

export function pearson(xs: readonly number[], ys: readonly number[]): number | null {
  if (xs.length !== ys.length || xs.length < 3) return null;

  const n = xs.length;
  const meanX = xs.reduce((sum, value) => sum + value, 0) / n;
  const meanY = ys.reduce((sum, value) => sum + value, 0) / n;

  let numerator = 0;
  let varianceX = 0;
  let varianceY = 0;

  for (let index = 0; index < n; index++) {
    const dx = (xs[index] ?? 0) - meanX;
    const dy = (ys[index] ?? 0) - meanY;
    numerator += dx * dy;
    varianceX += dx * dx;
    varianceY += dy * dy;
  }

  if (varianceX === 0 || varianceY === 0) return null;
  return numerator / Math.sqrt(varianceX * varianceY);
}

/** Ranks with average ties, required for Spearman. */
function rank(values: readonly number[]): number[] {
  const indexed = values.map((value, index) => ({ value, index }));
  indexed.sort((a, b) => a.value - b.value);

  const ranks = new Array<number>(values.length).fill(0);
  let position = 0;
  while (position < indexed.length) {
    let end = position;
    while (end + 1 < indexed.length && indexed[end + 1]?.value === indexed[position]?.value) end += 1;
    const averageRank = (position + end) / 2 + 1;
    for (let cursor = position; cursor <= end; cursor++) {
      const entry = indexed[cursor];
      if (entry) ranks[entry.index] = averageRank;
    }
    position = end + 1;
  }
  return ranks;
}
