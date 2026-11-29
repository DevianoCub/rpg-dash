import type { Activity, AttributeXp, NodeProgress, SkillNode } from './types.ts';
import { attributeScore } from './xp.ts';
import { evaluateUnlock, type UnlockContext } from './unlock.ts';

export function buildUnlockContext(params: {
  progress: ReadonlyMap<string, NodeProgress>;
  attributeXp: AttributeXp;
  minutesByDomain: Readonly<Record<string, number>>;
  achievements?: Iterable<string>;
}): UnlockContext {
  const achievements = new Set(params.achievements ?? []);
  return {
    nodeStatus: (nodeId) => params.progress.get(nodeId)?.status ?? 'locked',
    attributeScore: (attributeId) => attributeScore(params.attributeXp[attributeId]),
    domainMinutes: (domainId) => params.minutesByDomain[domainId] ?? 0,
    achievements,
  };
}

/**
 * Recomputes locked/available for every node that has not been started.
 * Nodes are processed by tier, so a chain of two newly-unlocked nodes in the
 * same pass becomes available in one go.
 */
export function resolveAvailability(
  nodes: readonly SkillNode[],
  progress: Map<string, NodeProgress>,
  ctx: UnlockContext,
): void {
  const ordered = [...nodes].sort((a, b) => a.tier - b.tier || a.id.localeCompare(b.id));

  for (const node of ordered) {
    const current = progress.get(node.id);
    if (current && (current.status === 'mastered' || current.status === 'active' || current.status === 'archived')) {
      continue;
    }
    const available = evaluateUnlock(node.unlockRule, ctx);
    progress.set(node.id, {
      nodeId: node.id,
      status: available ? 'available' : 'locked',
      value: current?.value ?? 0,
      ...(current?.startedAt ? { startedAt: current.startedAt } : {}),
    });
  }
}

export function applyActivity(
  activity: Activity,
  nodes: ReadonlyMap<string, SkillNode>,
  progress: Map<string, NodeProgress>,
): void {
  for (const nodeId of activity.nodeIds ?? []) {
    const node = nodes.get(nodeId);
    const entry = progress.get(nodeId);
    if (!node || !entry) continue;
    if (entry.status === 'locked' || entry.status === 'archived') continue;

    const increment = incrementFor(node, activity);
    if (increment <= 0) continue;

    const value = Math.min(node.target, entry.value + increment);
    const mastered = value >= node.target;
    progress.set(nodeId, {
      nodeId,
      status: mastered ? 'mastered' : 'active',
      value,
      startedAt: entry.startedAt ?? activity.day,
      ...(mastered ? { masteredAt: entry.masteredAt ?? activity.day } : {}),
    });
  }
}

export function incrementFor(node: SkillNode, activity: Activity): number {
  switch (node.unit) {
    case 'sessions':
      return 1;
    case 'rounds':
      return metricNumber(activity, 'rounds') ?? 1;
    case 'minutes':
      return activity.durationMin;
    case 'reps':
      return metricNumber(activity, 'reps') ?? 0;
    case 'pages':
      return metricNumber(activity, 'pages') ?? 0;
    case 'percent':
      return metricNumber(activity, 'percent') ?? 0;
    case 'binary':
      return 1;
    default:
      return 0;
  }
}

/** The three best next steps: lowest tier first, then the biggest reward. */
export function nextBestNodes(
  nodes: readonly SkillNode[],
  progress: ReadonlyMap<string, NodeProgress>,
  limit = 3,
): SkillNode[] {
  return nodes
    .filter((node) => progress.get(node.id)?.status === 'available')
    .sort((a, b) => a.tier - b.tier || b.xpReward - a.xpReward || a.id.localeCompare(b.id))
    .slice(0, limit);
}

function metricNumber(activity: Activity, key: string): number | undefined {
  const value = activity.metrics?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}
