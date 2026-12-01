import type { DatabaseSync } from 'node:sqlite';
import type { AppState, QuestView, TreeNodeView, TreeView } from '../shared/api.ts';
import type { NodeStatus, QuestTemplate, SkillNode } from '../core/types.ts';
import { ATTRIBUTES, CURRENT_SEASON, DOMAINS, DOMAIN_ATTRIBUTES, DOMAIN_MAP } from '../data/domains.ts';
import { QUEST_TEMPLATES, QUEST_TEMPLATE_MAP } from '../data/quests.ts';
import { loadEffectiveTrees } from './trees.ts';
import { buildWorldState } from '../core/world.ts';
import type { WorldState } from '../core/world.ts';
import { buildDailyQuests, daysBetween } from '../core/quests.ts';
import { nextBestNodes } from '../core/progress.ts';
import { balanceIndex, consistency, focusRatio, inputOutputRatio, regretFlags } from '../core/analytics.ts';
import { overallRank, rankFromScore, treeRank } from '../core/rank.ts';
import { buildSuggestions } from './suggestions.ts';
import { buildUsageReport } from './usage.ts';
import { addDays, dayRange, isDayKey, todayKey } from '../core/time.ts';
import {
  countInboxEvents,
  getSetting,
  listActivities,
  listAllQuestCompletions,
  listQuestCompletions,
} from '../db/store.ts';

const WINDOW_DAYS = 28;

export function buildAppState(db: DatabaseSync, requestedDay?: string): AppState {
  const today = todayKey();
  const day = requestedDay && isDayKey(requestedDay) ? requestedDay : today;

  const activities = listActivities(db);
  const allCompletions = listAllQuestCompletions(db);
  const completionsToday = listQuestCompletions(db, day);
  const effective = loadEffectiveTrees(db);

  const world = buildWorldState({
    activities,
    completedQuests: allCompletions.map((quest) => ({ day: quest.day, domainId: quest.domainId, xp: quest.xp })),
    domains: DOMAIN_MAP,
    season: CURRENT_SEASON,
    domainAttributes: DOMAIN_ATTRIBUTES,
    nodes: effective.nodes,
    today: day,
  });

  const completedIds = new Set(completionsToday.map((quest) => quest.templateId));
  const salt = getSetting(db, `quest_salt:${day}`) ?? '0';

  // Quests finished on earlier days stay on cooldown, but finishing one today
  // must not reshuffle today's board — it has to stay visible and ticked off.
  const cooldownIds = new Set<string>();
  for (const completion of allCompletions) {
    if (completion.day >= day) continue;
    const template = QUEST_TEMPLATE_MAP.get(completion.templateId);
    if (!template) continue;
    if (daysBetween(completion.day, day) < template.cooldownDays) {
      cooldownIds.add(completion.templateId);
    }
  }

  const daily = buildDailyQuests(
    QUEST_TEMPLATES,
    {
      day,
      level: world.character.level.level,
      season: CURRENT_SEASON,
      domains: DOMAIN_MAP,
      lastActivityDay: world.lastActivityDay,
      sessionsLast7d: world.sessionsLast7d,
      completedTemplateIds: cooldownIds,
      salt,
    },
    2,
  );

  const questViews: QuestView[] = [];
  if (daily.keystone) questViews.push(toQuestView(daily.keystone.template, true, completedIds));
  for (const template of daily.extras) questViews.push(toQuestView(template, false, completedIds));

  const xpByActivity = new Map<string, number>();
  for (const close of world.dayCloses.values()) {
    for (const entry of close.entries) xpByActivity.set(entry.entityId, entry.xp);
  }

  const dayActivities = activities
    .filter((activity) => activity.day === day)
    .map((activity) => {
      const domain = DOMAIN_MAP.get(activity.domainId);
      return {
        id: activity.id,
        startedAt: activity.startedAt,
        day: activity.day,
        durationMin: activity.durationMin,
        domainId: activity.domainId,
        domainName: domain?.name ?? activity.domainId,
        domainColor: domain?.color ?? '#8b8f9a',
        intensity: activity.intensity,
        note: activity.note,
        nodeIds: activity.nodeIds,
        xp: xpByActivity.get(activity.id) ?? 0,
      };
    })
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));

  const windowStart = addDays(day, -(WINDOW_DAYS - 1));
  const windowMinutes: Record<string, number> = {};
  const windowXp: Record<string, number> = {};
  for (const [closeDay, close] of world.dayCloses) {
    if (closeDay < windowStart || closeDay > day) continue;
    for (const [domainId, minutes] of Object.entries(close.minutesByDomain)) {
      windowMinutes[domainId] = (windowMinutes[domainId] ?? 0) + minutes;
    }
    for (const entry of close.entries) {
      windowXp[entry.domainId] = (windowXp[entry.domainId] ?? 0) + entry.xp;
    }
  }

  const activeDaysInWindow = [...world.activeDays].filter((activeDay) => activeDay >= windowStart && activeDay <= day).length;

  const timeLedger = Object.entries(windowMinutes)
    .filter(([, minutes]) => minutes > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([domainId, minutes]) => {
      const domain = DOMAIN_MAP.get(domainId);
      return {
        domainId,
        name: domain?.name ?? domainId,
        color: domain?.color ?? '#8b8f9a',
        minutes,
        xp: Math.round((windowXp[domainId] ?? 0) * 10) / 10,
      };
    });

  const trees: TreeView[] = effective.trees.map((entry) => {
    const nodes = entry.nodes.map((node) => toNodeView(node, world, effective.customized));
    const mastered = nodes.filter((node) => node.status === 'mastered').length;
    const completion = completionRatio(entry.nodes, world.nodeProgress);
    return {
      id: entry.tree.id,
      domainId: entry.tree.domainId,
      name: entry.tree.name,
      description: entry.tree.description,
      version: entry.tree.version,
      custom: entry.custom ?? false,
      nodes,
      edges: entry.edges,
      summary: {
        mastered,
        active: nodes.filter((node) => node.status === 'active').length,
        available: nodes.filter((node) => node.status === 'available').length,
        locked: nodes.filter((node) => node.status === 'locked').length,
      },
      rank: treeRank({ mastered, total: entry.nodes.length, completion }),
    };
  });

  const masteredNodes = trees.reduce((sum, tree) => sum + tree.summary.mastered, 0);
  const totalNodes = trees.reduce((sum, tree) => sum + tree.nodes.length, 0);
  const characterRank = overallRank({
    attributeScores: world.character.attributeScores,
    mastered: masteredNodes,
    totalNodes,
  });

  const treeOfNode = new Map<string, { treeId: string; treeName: string; domainId: string }>();
  for (const entry of effective.trees) {
    for (const node of entry.nodes) {
      treeOfNode.set(node.id, {
        treeId: entry.tree.id,
        treeName: entry.tree.name,
        domainId: entry.tree.domainId,
      });
    }
  }

  const days = dayRange(windowStart, day).map((cursor) => {
    const close = world.dayCloses.get(cursor);
    const minutes = close ? Object.values(close.minutesByDomain).reduce((sum, value) => sum + value, 0) : 0;
    return { day: cursor, xp: close?.totalXp ?? 0, minutes };
  });

  const regrets = regretFlags(DOMAINS, world.lastActivityDay, day, 14, 4);
  const usage = buildUsageReport(db, { days: WINDOW_DAYS, toDay: day });
  const suggestions = buildSuggestions({
    level: world.character.level.level,
    nodes: effective.nodes,
    progress: world.nodeProgress,
    treeOfNode,
    focusDomains: CURRENT_SEASON.focusDomains,
    usage,
    neglect: regrets.map((flag) => ({
      domainId: flag.domainId,
      daysSince: flag.daysSince,
      never: flag.never,
    })),
  });

  return {
    day,
    today,
    character: {
      totalXp: world.character.totalXp,
      totalGold: world.character.totalGold,
      level: world.character.level.level,
      title: world.character.level.title,
      rank: characterRank,
      xpIntoLevel: world.character.level.xpIntoLevel,
      xpForNext: world.character.level.xpForNext,
      progress: world.character.level.progress,
      attributes: ATTRIBUTES.map((attribute) => ({
        id: attribute.id,
        name: attribute.name,
        score: world.character.attributeScores[attribute.id],
        xp: world.character.attributeXp[attribute.id],
        rank: rankFromScore(world.character.attributeScores[attribute.id]),
      })),
      activityCount: world.character.activityCount,
      questCount: world.character.questCount,
      activeDays: world.character.activeDays,
    },
    season: CURRENT_SEASON,
    domains: DOMAINS,
    quests: {
      keystone: questViews.find((quest) => quest.keystone) ?? null,
      extras: questViews.filter((quest) => !quest.keystone),
    },
    activities: dayActivities,
    days,
    trees,
    suggestions,
    usage,
    inboxPending: countInboxEvents(db),
    analytics: {
      focusRatio: focusRatio(windowMinutes, CURRENT_SEASON.focusDomains),
      balance: balanceIndex(windowMinutes),
      consistency: consistency(activeDaysInWindow, WINDOW_DAYS),
      inputOutput: inputOutputRatio(windowMinutes, DOMAIN_MAP),
      timeLedger,
      regrets: regrets.map((flag) => ({
        domainId: flag.domainId,
        name: DOMAIN_MAP.get(flag.domainId)?.name ?? flag.domainId,
        priority: flag.priority,
        daysSince: flag.daysSince,
        never: flag.never,
      })),
      windowDays: WINDOW_DAYS,
    },
    nextUnlocks: nextBestNodes(effective.nodes, world.nodeProgress, 3).map((node) => {
      const tree = treeOfNode.get(node.id);
      return {
        id: node.id,
        title: node.title,
        tier: node.tier,
        xpReward: node.xpReward,
        treeId: tree?.treeId ?? '',
        treeName: tree?.treeName ?? '',
        domainId: tree?.domainId ?? '',
      };
    }),
  };
}

function completionRatio(
  nodes: readonly SkillNode[],
  progress: ReadonlyMap<string, { value: number }>,
): number {
  if (nodes.length === 0) return 0;
  let sum = 0;
  for (const node of nodes) {
    const value = progress.get(node.id)?.value ?? 0;
    sum += Math.min(1, value / node.target);
  }
  return sum / nodes.length;
}

function toNodeView(node: SkillNode, world: WorldState, customized: ReadonlySet<string>): TreeNodeView {
  const progress = world.nodeProgress.get(node.id);
  return {
    id: node.id,
    treeId: node.treeId,
    title: node.title,
    description: node.description,
    tier: node.tier,
    kind: node.kind,
    unit: node.unit,
    target: node.target,
    xpReward: node.xpReward,
    evidence: node.evidence,
    posX: node.posX,
    posY: node.posY,
    status: (progress?.status ?? 'locked') as NodeStatus,
    value: progress?.value ?? 0,
    unlockRule: node.unlockRule,
    customized: customized.has(node.id),
  };
}

function toQuestView(template: QuestTemplate, keystone: boolean, completedIds: ReadonlySet<string>): QuestView {
  const domain = DOMAIN_MAP.get(template.domainId);
  return {
    id: template.id,
    title: template.title,
    detail: template.detail,
    domainId: template.domainId,
    domainName: domain?.name ?? template.domainId,
    domainColor: domain?.color ?? '#8b8f9a',
    scope: template.scope,
    xp: template.xpBase,
    timeCost: template.timeCost,
    difficulty: template.difficulty,
    completed: completedIds.has(template.id),
    keystone,
  };
}
