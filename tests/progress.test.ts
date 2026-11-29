import test from 'node:test';
import assert from 'node:assert/strict';
import { newActivity } from '../src/core/activity.ts';
import {
  applyActivity,
  buildUnlockContext,
  incrementFor,
  nextBestNodes,
  resolveAvailability,
} from '../src/core/progress.ts';
import { emptyAttributeXp } from '../src/core/types.ts';
import type { NodeProgress, SkillNode } from '../src/core/types.ts';
import { COMBAT_NODES, COMBAT_NODE_MAP } from '../src/data/trees/combat.ts';

function freshContext(progress: Map<string, NodeProgress>, minutesByDomain: Record<string, number> = {}) {
  return buildUnlockContext({ progress, attributeXp: emptyAttributeXp(), minutesByDomain });
}

test('only tier 0 nodes start available', () => {
  const progress = new Map<string, NodeProgress>();
  resolveAvailability(COMBAT_NODES, progress, freshContext(progress));

  for (const node of COMBAT_NODES) {
    const status = progress.get(node.id)?.status;
    assert.equal(status, node.tier === 0 ? 'available' : 'locked', node.id);
  }
});

test('a node is mastered at its target and unlocks its child', () => {
  const progress = new Map<string, NodeProgress>();
  resolveAvailability(COMBAT_NODES, progress, freshContext(progress));

  const stance = COMBAT_NODE_MAP.get('combat.base.stance');
  assert.ok(stance);

  for (let index = 0; index < stance.target; index++) {
    const activity = newActivity({
      id: `stance-${index}`,
      startedAt: '2026-11-30T10:00:00+03:00',
      durationMin: 60,
      domainId: 'mma',
      nodeIds: [stance.id],
    });
    applyActivity(activity, COMBAT_NODE_MAP, progress);
  }

  assert.equal(progress.get(stance.id)?.status, 'mastered');
  assert.equal(progress.get(stance.id)?.value, stance.target);

  resolveAvailability(COMBAT_NODES, progress, freshContext(progress));
  assert.equal(progress.get('combat.striking.jab')?.status, 'available');
});

test('locked nodes never progress', () => {
  const progress = new Map<string, NodeProgress>();
  resolveAvailability(COMBAT_NODES, progress, freshContext(progress));

  const activity = newActivity({
    id: 'early',
    startedAt: '2026-11-30T10:00:00+03:00',
    durationMin: 60,
    domainId: 'mma',
    nodeIds: ['combat.capstone.spar_30'],
  });
  applyActivity(activity, COMBAT_NODE_MAP, progress);

  assert.equal(progress.get('combat.capstone.spar_30')?.status, 'locked');
  assert.equal(progress.get('combat.capstone.spar_30')?.value, 0);
});

test('unknown node ids are ignored', () => {
  const progress = new Map<string, NodeProgress>();
  resolveAvailability(COMBAT_NODES, progress, freshContext(progress));
  const activity = newActivity({
    id: 'typo',
    startedAt: '2026-11-30T10:00:00+03:00',
    durationMin: 60,
    domainId: 'mma',
    nodeIds: ['combat.does.not.exist'],
  });
  assert.doesNotThrow(() => applyActivity(activity, COMBAT_NODE_MAP, progress));
});

test('incrementFor understands every unit', () => {
  const activity = newActivity({
    id: 'units',
    startedAt: '2026-11-30T10:00:00+03:00',
    durationMin: 45,
    domainId: 'mma',
    metrics: { rounds: 5, reps: 120, pages: 18, percent: 40 },
  });

  const base = {
    id: 'x',
    treeId: 'combat',
    title: 'x',
    tier: 0,
    kind: 'drill' as const,
    target: 10,
    xpReward: 1,
    evidence: 'manual' as const,
    posX: 0,
    posY: 0,
  };

  assert.equal(incrementFor({ ...base, unit: 'sessions' }, activity), 1);
  assert.equal(incrementFor({ ...base, unit: 'rounds' }, activity), 5);
  assert.equal(incrementFor({ ...base, unit: 'minutes' }, activity), 45);
  assert.equal(incrementFor({ ...base, unit: 'reps' }, activity), 120);
  assert.equal(incrementFor({ ...base, unit: 'pages' }, activity), 18);
  assert.equal(incrementFor({ ...base, unit: 'percent' }, activity), 40);
  assert.equal(incrementFor({ ...base, unit: 'binary' }, activity), 1);
});

test('nextBestNodes returns the lowest tier available nodes', () => {
  const progress = new Map<string, NodeProgress>();
  resolveAvailability(COMBAT_NODES, progress, freshContext(progress));
  const next = nextBestNodes(COMBAT_NODES, progress, 3);
  assert.equal(next.length, 3);
  assert.ok(next.every((node) => node.tier === 0));
});

test('a node without a rule but with a higher tier is still locked', () => {
  const node: SkillNode = {
    id: 'orphan',
    treeId: 'combat',
    title: 'Orphan',
    tier: 3,
    kind: 'drill',
    unit: 'sessions',
    target: 1,
    xpReward: 1,
    evidence: 'manual',
    posX: 0,
    posY: 0,
  };
  const progress = new Map<string, NodeProgress>();
  resolveAvailability([node], progress, freshContext(progress));
  assert.equal(progress.get('orphan')?.status, 'available');
});
