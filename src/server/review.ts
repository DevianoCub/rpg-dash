import type { DatabaseSync } from 'node:sqlite';
import type {
  ReviewAttributeView,
  ReviewDomainView,
  ReviewTreeView,
  ReviewWeekView,
  SeasonReview,
} from '../shared/api.ts';
import { ATTRIBUTES, CURRENT_SEASON, DOMAINS, DOMAIN_ATTRIBUTES, DOMAIN_MAP } from '../data/domains.ts';
import { buildWorldState } from '../core/world.ts';
import { consistency } from '../core/analytics.ts';
import { treeRank } from '../core/rank.ts';
import { daysBetween } from '../core/quests.ts';
import { addDays, dayRange, todayKey } from '../core/time.ts';
import { getSetting, listActivities, listAllQuestCompletions } from '../db/store.ts';
import { loadEffectiveTrees } from './trees.ts';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function buildSeasonReview(db: DatabaseSync, requestedSeasonId?: string): SeasonReview {
  const season = CURRENT_SEASON;
  if (requestedSeasonId && requestedSeasonId !== season.id) {
    throw new Error(`Unknown season: ${requestedSeasonId}`);
  }

  const today = todayKey();
  const start = season.startsOn;
  const end = today < start ? start : today > season.endsOn ? season.endsOn : today;

  const activities = listActivities(db);
  const completions = listAllQuestCompletions(db);
  const effective = loadEffectiveTrees(db);

  const world = buildWorldState({
    activities,
    completedQuests: completions.map((quest) => ({
      day: quest.day,
      domainId: quest.domainId,
      xp: quest.xp,
    })),
    domains: DOMAIN_MAP,
    season,
    domainAttributes: DOMAIN_ATTRIBUTES,
    nodes: effective.nodes,
    today: end,
  });

  const seasonDays = dayRange(start, end);
  const seasonSet = new Set(seasonDays);
  const seasonActivities = activities.filter((activity) => seasonSet.has(activity.day));
  const seasonCompletions = completions.filter((quest) => seasonSet.has(quest.day));

  const domainStats = new Map<string, { xp: number; minutes: number; sessions: number }>();
  const ensureDomain = (domainId: string) => {
    const current = domainStats.get(domainId) ?? { xp: 0, minutes: 0, sessions: 0 };
    domainStats.set(domainId, current);
    return current;
  };

  let totalXp = 0;
  let totalGold = 0;
  let minutes = 0;

  for (const day of seasonDays) {
    const close = world.dayCloses.get(day);
    if (!close) continue;
    totalXp += close.totalXp;
    totalGold += close.totalGold;
    for (const entry of close.entries) {
      ensureDomain(entry.domainId).xp += entry.xp;
    }
    for (const [domainId, value] of Object.entries(close.minutesByDomain)) {
      ensureDomain(domainId).minutes += value;
      minutes += value;
    }
  }

  for (const activity of seasonActivities) {
    ensureDomain(activity.domainId).sessions += 1;
  }

  for (const quest of seasonCompletions) {
    ensureDomain(quest.domainId).xp += quest.xp;
    totalXp += quest.xp;
    totalGold += quest.gold;
  }

  const domains: ReviewDomainView[] = [...domainStats.entries()]
    .filter(([, stat]) => stat.xp > 0 || stat.minutes > 0 || stat.sessions > 0)
    .map(([domainId, stat]) => {
      const domain = DOMAIN_MAP.get(domainId);
      return {
        domainId,
        name: domain?.name ?? domainId,
        color: domain?.color ?? '#8b8f9a',
        xp: round1(stat.xp),
        minutes: Math.round(stat.minutes),
        sessions: stat.sessions,
        share: totalXp > 0 ? round4(stat.xp / totalXp) : 0,
      };
    })
    .sort((a, b) => b.xp - a.xp);

  const weeks = buildWeeks(seasonDays, world.dayCloses, seasonCompletions);
  const attributes = buildAttributes(activities, completions, start, world.character.attributeScores);
  const trees = buildTrees(effective.trees, world.nodeProgress);

  const activeSeasonDays = seasonDays.filter((day) => world.activeDays.has(day));
  const daysElapsed = clamp(daysBetween(start, today) + 1, 0, seasonDays.length);
  const questDays = new Set(seasonCompletions.map((quest) => quest.day)).size;

  return {
    season,
    day: end,
    start,
    end: season.endsOn,
    daysElapsed,
    daysTotal: daysBetween(start, season.endsOn) + 1,
    daysRemaining: Math.max(0, daysBetween(end, season.endsOn)),
    level: world.character.level.level,
    title: world.character.level.title,
    totalXp: round1(totalXp),
    totalGold: round1(totalGold),
    sessions: seasonActivities.length,
    minutes: Math.round(minutes),
    activeDays: activeSeasonDays.length,
    consistency: consistency(activeSeasonDays.length, Math.max(1, daysElapsed)),
    longestStreak: longestStreak(seasonDays, world.activeDays),
    questsCompleted: seasonCompletions.length,
    questDays,
    domains,
    weeks,
    attributes,
    trees,
    note: getSetting(db, `season_note:${season.id}`) ?? '',
  };
}

function buildWeeks(
  seasonDays: readonly string[],
  dayCloses: ReadonlyMap<string, { totalXp: number; minutesByDomain: Record<string, number> }>,
  completions: ReadonlyArray<{ day: string; xp: number }>,
): ReviewWeekView[] {
  const buckets = new Map<string, { xp: number; minutes: number }>();

  for (const day of seasonDays) {
    const weekStart = startOfWeek(day);
    const bucket = buckets.get(weekStart) ?? { xp: 0, minutes: 0 };
    const close = dayCloses.get(day);
    if (close) {
      bucket.xp += close.totalXp;
      bucket.minutes += Object.values(close.minutesByDomain).reduce((sum, value) => sum + value, 0);
    }
    buckets.set(weekStart, bucket);
  }

  for (const quest of completions) {
    const weekStart = startOfWeek(quest.day);
    const bucket = buckets.get(weekStart) ?? { xp: 0, minutes: 0 };
    bucket.xp += quest.xp;
    buckets.set(weekStart, bucket);
  }

  return [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([weekStart, bucket]) => ({
      weekStart,
      label: weekLabel(weekStart),
      xp: round1(bucket.xp),
      minutes: Math.round(bucket.minutes),
    }));
}

function buildAttributes(
  activities: ReturnType<typeof listActivities>,
  completions: ReturnType<typeof listAllQuestCompletions>,
  start: string,
  endScores: Record<(typeof ATTRIBUTES)[number]['id'], number>,
): ReviewAttributeView[] {
  const baseline = buildWorldState({
    activities: activities.filter((activity) => activity.day < start),
    completedQuests: completions
      .filter((quest) => quest.day < start)
      .map((quest) => ({ day: quest.day, domainId: quest.domainId, xp: quest.xp })),
    domains: DOMAIN_MAP,
    season: CURRENT_SEASON,
    domainAttributes: DOMAIN_ATTRIBUTES,
    today: addDays(start, -1),
  });

  return ATTRIBUTES.map((attribute) => {
    const startScore = round1(baseline.character.attributeScores[attribute.id]);
    const endScore = round1(endScores[attribute.id]);
    return {
      id: attribute.id,
      name: attribute.name,
      start: startScore,
      end: endScore,
      delta: round1(endScore - startScore),
    };
  });
}

function buildTrees(
  trees: ReadonlyArray<{ tree: { id: string; name: string; domainId: string }; nodes: ReadonlyArray<{ id: string; target: number }> }>,
  progress: ReadonlyMap<string, { status: string; value: number }>,
): ReviewTreeView[] {
  return trees.map((entry) => {
    const domain = DOMAIN_MAP.get(entry.tree.domainId);
    let mastered = 0;
    let ratio = 0;

    for (const node of entry.nodes) {
      const state = progress.get(node.id);
      if (state?.status === 'mastered') mastered += 1;
      ratio += Math.min(1, (state?.value ?? 0) / node.target);
    }

    const completion = entry.nodes.length > 0 ? ratio / entry.nodes.length : 0;
    return {
      treeId: entry.tree.id,
      name: entry.tree.name,
      domainId: entry.tree.domainId,
      color: domain?.color ?? '#8b8f9a',
      mastered,
      total: entry.nodes.length,
      progress: round4(completion),
      rank: treeRank({ mastered, total: entry.nodes.length, completion }),
    };
  });
}

function longestStreak(days: readonly string[], activeDays: ReadonlySet<string>): number {
  let best = 0;
  let current = 0;
  for (const day of days) {
    if (activeDays.has(day)) {
      current += 1;
      best = Math.max(best, current);
    } else {
      current = 0;
    }
  }
  return best;
}

function startOfWeek(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  const offset = (date.getUTCDay() + 6) % 7;
  return addDays(day, -offset);
}

function weekLabel(weekStart: string): string {
  const date = new Date(`${weekStart}T00:00:00Z`);
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
