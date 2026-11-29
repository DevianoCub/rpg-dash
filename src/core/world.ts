import type {
  Activity,
  AttributeId,
  AttributeXp,
  Condition,
  DayCloseResult,
  Domain,
  DomainAttributeWeight,
  NodeProgress,
  Season,
  SkillNode,
} from './types.ts';
import { ATTRIBUTE_IDS, emptyAttributeXp } from './types.ts';
import { attributeScore, attributeSplit, closeDay, GOLD_PER_XP, round2 } from './xp.ts';
import { levelFromXp, type LevelInfo } from './level.ts';
import { applyActivity, buildUnlockContext, resolveAvailability } from './progress.ts';
import { addDays } from './time.ts';

export interface CompletedQuestXp {
  day: string;
  domainId: string;
  xp: number;
}

export interface CharacterState {
  totalXp: number;
  totalGold: number;
  attributeXp: AttributeXp;
  attributeScores: Record<AttributeId, number>;
  level: LevelInfo;
  minutesByDomain: Record<string, number>;
  activeDays: number;
  activityCount: number;
  questCount: number;
}

export interface WorldState {
  character: CharacterState;
  nodeProgress: Map<string, NodeProgress>;
  dayCloses: Map<string, DayCloseResult>;
  activeDays: Set<string>;
  lastActivityDay: Record<string, string>;
  sessionsLast7d: Record<string, number>;
}

export interface WorldInput {
  activities: readonly Activity[];
  completedQuests?: readonly CompletedQuestXp[];
  domains: ReadonlyMap<string, Domain>;
  season: Season;
  domainAttributes: readonly DomainAttributeWeight[];
  nodes?: readonly SkillNode[];
  conditions?: readonly Condition[];
  today: string;
}

/**
 * The single aggregation entry point. Everything derived — XP, attributes,
 * level, node progress, streaks — is computed from immutable activities plus
 * completed quests, so the database can never drift out of sync.
 */
export function buildWorldState(input: WorldInput): WorldState {
  const { activities, domains, season, domainAttributes, nodes = [], conditions = [], today } = input;
  const completedQuests = input.completedQuests ?? [];

  const sorted = [...activities].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const nodeMap = new Map(nodes.map((node) => [node.id, node]));

  const byDay = new Map<string, Activity[]>();
  for (const activity of sorted) {
    const list = byDay.get(activity.day) ?? [];
    list.push(activity);
    byDay.set(activity.day, list);
  }

  const questsByDay = new Map<string, CompletedQuestXp[]>();
  for (const quest of completedQuests) {
    const list = questsByDay.get(quest.day) ?? [];
    list.push(quest);
    questsByDay.set(quest.day, list);
  }

  const progress = new Map<string, NodeProgress>();
  const dayCloses = new Map<string, DayCloseResult>();
  const activeDays = new Set<string>();
  const minutesByDomain: Record<string, number> = {};
  let attributeXp = emptyAttributeXp();
  let totalXp = 0;
  let totalGold = 0;
  let questCount = 0;

  const unlockContext = () => buildUnlockContext({ progress, attributeXp, minutesByDomain });
  if (nodes.length > 0) resolveAvailability(nodes, progress, unlockContext());

  const allDays = new Set<string>([...byDay.keys(), ...questsByDay.keys()]);
  const sortedDays = [...allDays].sort();

  for (const day of sortedDays) {
    const dayActivities = byDay.get(day) ?? [];

    if (nodes.length > 0) {
      for (const activity of dayActivities) applyActivity(activity, nodeMap, progress);
    }

    const close = closeDay(day, dayActivities, { domains, season, domainAttributes, conditions });
    dayCloses.set(day, close);
    totalXp += close.totalXp;
    totalGold += close.totalGold;

    for (const attributeId of ATTRIBUTE_IDS) {
      attributeXp[attributeId] += close.attributeXp[attributeId];
    }
    for (const [domainId, minutes] of Object.entries(close.minutesByDomain)) {
      minutesByDomain[domainId] = (minutesByDomain[domainId] ?? 0) + minutes;
    }
    if (dayActivities.length > 0) activeDays.add(day);

    for (const quest of questsByDay.get(day) ?? []) {
      totalXp += quest.xp;
      totalGold += quest.xp * GOLD_PER_XP;
      questCount += 1;
      const weights = domainAttributes.filter((weight) => weight.domainId === quest.domainId);
      const split = attributeSplit(quest.xp, weights);
      for (const attributeId of ATTRIBUTE_IDS) attributeXp[attributeId] += split[attributeId];
    }

    if (nodes.length > 0) resolveAvailability(nodes, progress, unlockContext());
  }

  for (const attributeId of ATTRIBUTE_IDS) {
    attributeXp[attributeId] = round2(attributeXp[attributeId]);
  }

  const attributeScores = {} as Record<AttributeId, number>;
  for (const attributeId of ATTRIBUTE_IDS) {
    attributeScores[attributeId] = attributeScore(attributeXp[attributeId]);
  }

  const lastActivityDay: Record<string, string> = {};
  for (const activity of sorted) {
    lastActivityDay[activity.domainId] = activity.day;
  }

  const weekStart = addDays(today, -6);
  const sessionsLast7d: Record<string, number> = {};
  for (const activity of sorted) {
    if (activity.day < weekStart || activity.day > today) continue;
    sessionsLast7d[activity.domainId] = (sessionsLast7d[activity.domainId] ?? 0) + 1;
  }

  return {
    character: {
      totalXp: round2(totalXp),
      totalGold: round2(totalGold),
      attributeXp,
      attributeScores,
      level: levelFromXp(totalXp),
      minutesByDomain,
      activeDays: activeDays.size,
      activityCount: activities.length,
      questCount,
    },
    nodeProgress: progress,
    dayCloses,
    activeDays,
    lastActivityDay,
    sessionsLast7d,
  };
}
