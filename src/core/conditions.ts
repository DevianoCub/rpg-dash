import type { AttributeId, Condition } from './types.ts';

/** A condition is active on `day` when the day falls inside its [start, end] window. */
export function isConditionActiveOn(condition: Condition, day: string): boolean {
  if (day < condition.startedOn) return false;
  if (condition.endedOn && day > condition.endedOn) return false;
  return true;
}

/**
 * Product of every active condition modifier for a domain.
 * Deloads usually set 0.6, injuries 0.3-0.5, travel 0.7. Clamped to [0, 1.5]
 * so a malformed config can never silently multiply XP into the stratosphere.
 */
export function conditionMultiplier(conditions: readonly Condition[], domainId: string, day: string): number {
  let multiplier = 1;
  for (const condition of conditions) {
    if (!isConditionActiveOn(condition, day)) continue;
    const modifier = condition.domainXpModifiers?.[domainId];
    if (typeof modifier === 'number' && Number.isFinite(modifier)) {
      multiplier *= modifier;
    }
  }
  return Math.min(1.5, Math.max(0, multiplier));
}

/** Attributes that are currently limited by an injury (used by the UI to grey out training). */
export function affectedAttributesOn(conditions: readonly Condition[], day: string): Set<AttributeId> {
  const result = new Set<AttributeId>();
  for (const condition of conditions) {
    if (!isConditionActiveOn(condition, day)) continue;
    for (const attribute of condition.affectedAttributes ?? []) result.add(attribute);
  }
  return result;
}
