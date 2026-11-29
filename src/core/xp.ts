import type {
  Activity,
  AttributeId,
  Condition,
  DayCloseResult,
  Domain,
  DomainAttributeWeight,
  Intensity,
  LedgerEntry,
  Season,
  XpBreakdown,
} from './types.ts';
import { ATTRIBUTE_IDS, emptyAttributeXp } from './types.ts';
import { conditionMultiplier } from './conditions.ts';

/** Bump when any multiplier below changes. Stored on every ledger row. */
export const FORMULA_VERSION = 1;

/** A "day" ends at 04:00 local time, so a late-night session belongs to the day before. */
export const DAY_CUTOFF_HOUR = 4;

export const INTENSITY_MULT: Record<Intensity, number> = {
  recovery: 0.5,
  light: 0.8,
  normal: 1.0,
  hard: 1.4,
  max: 1.8,
};

export const STATUS_MULT: Record<Domain['status'], number> = {
  active: 1.0,
  passive: 0.6,
  archived: 0,
};

export const SOURCE_MULT = { verified: 1.15, manual: 1.0 } as const;

export const FOCUS_MULT = { focus: 1.0, nonFocus: 0.8 } as const;

/** Minutes above the daily cap still count, but only at 30%. */
export const OVER_CAP_MULT = 0.3;

export const GOLD_PER_XP = 0.2;

/** Sources that are collected automatically and therefore trusted a bit more. */
export const AUTO_SOURCES: ReadonlySet<string> = new Set([
  'github',
  'wakatime',
  'activitywatch',
  'htb',
  'health',
]);

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Local day key for a timestamp, using the 04:00 cutoff.
 * Works on the wall-clock part of the ISO string, so the result does not
 * depend on the machine's own timezone.
 */
export function dayKey(startedAt: string, cutoffHour = DAY_CUTOFF_HOUR): string {
  const match = ISO_RE.exec(startedAt);
  if (!match) throw new Error(`Invalid ISO-8601 timestamp with offset: ${startedAt}`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);

  const shiftedMinutes = hour * 60 + minute - cutoffHour * 60;
  const dayOffset = Math.floor(shiftedMinutes / 1440);
  const date = new Date(Date.UTC(year, month - 1, day) + dayOffset * 86_400_000);
  return date.toISOString().slice(0, 10);
}

export function isVerifiedSource(source: string): boolean {
  return AUTO_SOURCES.has(source);
}

export function isFocusDomain(season: Season, domainId: string): boolean {
  return season.focusDomains.includes(domainId);
}

export interface ActivityXpResult {
  xp: number;
  breakdown: XpBreakdown;
}

/**
 * The one and only XP formula.
 *
 *   xp = effectiveMinutes
 *      * intensity
 *      * domain weight
 *      * source trust
 *      * season focus
 *      * domain status
 *      * active condition modifiers
 */
export function activityXp(
  activity: Activity,
  domain: Domain,
  season: Season,
  conditions: readonly Condition[] = [],
): ActivityXpResult {
  const overCap = Math.max(0, activity.durationMin - domain.dailyCapMin);
  const effectiveMinutes = Math.min(activity.durationMin, domain.dailyCapMin) + overCap * OVER_CAP_MULT;
  const intensity = INTENSITY_MULT[activity.intensity];
  const domainWeight = domain.xpWeight;
  const source = activity.verified ? SOURCE_MULT.verified : SOURCE_MULT.manual;
  const focus = isFocusDomain(season, domain.id) ? FOCUS_MULT.focus : FOCUS_MULT.nonFocus;
  const status = STATUS_MULT[domain.status];
  const condition = conditionMultiplier(conditions, domain.id, activity.day);

  const raw = effectiveMinutes * intensity * domainWeight * source * focus * status * condition;

  return {
    xp: round2(raw),
    breakdown: {
      effectiveMinutes: round2(effectiveMinutes),
      intensity,
      domainWeight,
      source,
      focus,
      status,
      condition,
      formulaVersion: FORMULA_VERSION,
    },
  };
}

/** Splits a domain's XP across attributes using the domain's weight table. */
export function attributeSplit(xp: number, weights: readonly DomainAttributeWeight[]): Record<AttributeId, number> {
  const result = emptyAttributeXp();
  for (const weight of weights) {
    result[weight.attributeId] += xp * weight.weight;
  }
  return result;
}

/** Attribute score is bounded by 100: 1k XP -> 20, 4k -> 40, 9k -> 60, 25k -> 100. */
export function attributeScore(attributeXp: number): number {
  if (attributeXp <= 0) return 0;
  return Math.min(100, round2(20 * Math.sqrt(attributeXp / 1000)));
}

export function assertWeightsSumToOne(domainId: string, weights: readonly DomainAttributeWeight[]): void {
  const sum = weights.reduce((acc, weight) => acc + weight.weight, 0);
  if (Math.abs(sum - 1) > 1e-6) {
    throw new Error(`Attribute weights for domain "${domainId}" must sum to 1.0, got ${sum}`);
  }
}

export interface CloseDayContext {
  domains: ReadonlyMap<string, Domain>;
  season: Season;
  domainAttributes: readonly DomainAttributeWeight[];
  conditions?: readonly Condition[];
}

/**
 * Turns a day of activities into immutable ledger rows plus attribute XP.
 * Called by the nightly job at 04:00 and by the demo/test harness.
 */
export function closeDay(
  day: string,
  activities: readonly Activity[],
  ctx: CloseDayContext,
): DayCloseResult {
  const entries: LedgerEntry[] = [];
  const attributeXp = emptyAttributeXp();
  const minutesByDomain: Record<string, number> = {};
  let totalXp = 0;
  let totalGold = 0;

  for (const activity of activities) {
    if (activity.day !== day) continue;

    const domain = ctx.domains.get(activity.domainId);
    if (!domain) throw new Error(`Unknown domain "${activity.domainId}" on activity ${activity.id}`);

    const { xp, breakdown } = activityXp(activity, domain, ctx.season, ctx.conditions ?? []);
    if (xp <= 0) continue;

    const weights = ctx.domainAttributes.filter((weight) => weight.domainId === domain.id);
    const split = attributeSplit(xp, weights);
    for (const attributeId of ATTRIBUTE_IDS) {
      attributeXp[attributeId] += split[attributeId];
    }

    const gold = round2(xp * GOLD_PER_XP);
    entries.push({
      day,
      entityType: 'activity',
      entityId: activity.id,
      domainId: domain.id,
      xp,
      gold,
      breakdown,
      formulaVersion: FORMULA_VERSION,
    });

    totalXp += xp;
    totalGold += gold;
    minutesByDomain[domain.id] = (minutesByDomain[domain.id] ?? 0) + activity.durationMin;
  }

  for (const attributeId of ATTRIBUTE_IDS) {
    attributeXp[attributeId] = round2(attributeXp[attributeId]);
  }

  return {
    day,
    totalXp: round2(totalXp),
    totalGold: round2(totalGold),
    entries,
    attributeXp,
    minutesByDomain,
  };
}
