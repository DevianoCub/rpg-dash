import type { AttributeId, NodeStatus, UnlockRule } from './types.ts';

const STATUS_RANK: Record<NodeStatus, number> = {
  locked: 0,
  archived: 0,
  available: 1,
  active: 2,
  mastered: 3,
};

export interface UnlockContext {
  nodeStatus(nodeId: string): NodeStatus;
  attributeScore(attributeId: AttributeId): number;
  domainMinutes(domainId: string): number;
  achievements: ReadonlySet<string>;
}

export function evaluateUnlock(rule: UnlockRule | undefined, ctx: UnlockContext): boolean {
  if (!rule) return true;

  if ('all' in rule) return rule.all.every((child) => evaluateUnlock(child, ctx));
  if ('any' in rule) return rule.any.some((child) => evaluateUnlock(child, ctx));

  if ('node' in rule) {
    const required = rule.status ?? 'mastered';
    return STATUS_RANK[ctx.nodeStatus(rule.node)] >= STATUS_RANK[required];
  }

  if ('attr' in rule) return ctx.attributeScore(rule.attr) >= rule.min;
  if ('domainMinutes' in rule) return ctx.domainMinutes(rule.domainMinutes.domain) >= rule.domainMinutes.total;
  if ('achievement' in rule) return ctx.achievements.has(rule.achievement);

  return false;
}

/**
 * 0..1 "how close is this rule to being satisfied".
 * Used for the 80% visibility rule: a node is revealed before it unlocks.
 * This is a heuristic for the UI, never for awarding XP.
 */
export function unlockProgress(rule: UnlockRule | undefined, ctx: UnlockContext): number {
  if (!rule) return 1;

  if ('all' in rule) {
    if (rule.all.length === 0) return 1;
    const total = rule.all.reduce((sum, child) => sum + unlockProgress(child, ctx), 0);
    return clamp01(total / rule.all.length);
  }

  if ('any' in rule) {
    if (rule.any.length === 0) return 0;
    return clamp01(Math.max(...rule.any.map((child) => unlockProgress(child, ctx))));
  }

  if ('node' in rule) {
    const required = rule.status ?? 'mastered';
    const requiredRank = STATUS_RANK[required];
    if (requiredRank === 0) return 1;
    return clamp01(STATUS_RANK[ctx.nodeStatus(rule.node)] / requiredRank);
  }

  if ('attr' in rule) {
    if (rule.min <= 0) return 1;
    return clamp01(ctx.attributeScore(rule.attr) / rule.min);
  }

  if ('domainMinutes' in rule) {
    if (rule.domainMinutes.total <= 0) return 1;
    return clamp01(ctx.domainMinutes(rule.domainMinutes.domain) / rule.domainMinutes.total);
  }

  if ('achievement' in rule) return ctx.achievements.has(rule.achievement) ? 1 : 0;

  return 0;
}

export function requiredNodeIds(rule: UnlockRule | undefined): string[] {
  if (!rule) return [];
  if ('all' in rule) return rule.all.flatMap(requiredNodeIds);
  if ('any' in rule) return rule.any.flatMap(requiredNodeIds);
  if ('node' in rule) return [rule.node];
  return [];
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}
