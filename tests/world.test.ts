import test from 'node:test';
import assert from 'node:assert/strict';
import { newActivity } from '../src/core/activity.ts';
import { buildWorldState } from '../src/core/world.ts';
import { DOMAIN_ATTRIBUTES, DOMAIN_MAP, CURRENT_SEASON } from '../src/data/domains.ts';
import { COMBAT_NODES, COMBAT_NODE_MAP } from '../src/data/trees/combat.ts';

const today = '2026-11-30';

test('world state derives totals from activities and quests', () => {
  const activities = [
    newActivity({
      id: 'mma-1',
      startedAt: '2026-11-29T18:00:00+03:00',
      durationMin: 60,
      domainId: 'mma',
      nodeIds: ['combat.base.stance'],
    }),
    newActivity({
      id: 'reading-1',
      startedAt: '2026-11-30T09:00:00+03:00',
      durationMin: 60,
      domainId: 'reading',
    }),
  ];

  const world = buildWorldState({
    activities,
    completedQuests: [{ day: today, domainId: 'cyber', xp: 40 }],
    domains: DOMAIN_MAP,
    season: CURRENT_SEASON,
    domainAttributes: DOMAIN_ATTRIBUTES,
    nodes: COMBAT_NODES,
    today,
  });

  const activityXp = [...world.dayCloses.values()].reduce((sum, close) => sum + close.totalXp, 0);
  assert.ok(Math.abs(world.character.totalXp - (activityXp + 40)) < 0.01);

  const attributeTotal = Object.values(world.character.attributeXp).reduce((sum, xp) => sum + xp, 0);
  assert.ok(Math.abs(attributeTotal - world.character.totalXp) < 0.05);

  assert.equal(world.character.activityCount, 2);
  assert.equal(world.character.questCount, 1);
  assert.equal(world.character.activeDays, 2);
  assert.equal(world.lastActivityDay.mma, '2026-11-29');
  assert.equal(world.sessionsLast7d.mma, 1);
  assert.equal(world.sessionsLast7d.reading, 1);

  const stance = COMBAT_NODE_MAP.get('combat.base.stance');
  assert.ok(stance);
  assert.equal(world.nodeProgress.get(stance.id)?.value, 1);
  assert.equal(world.nodeProgress.get(stance.id)?.status, 'active');
});

test('world state ignores activities outside the 7 day window for freshness', () => {
  const old = newActivity({
    id: 'old',
    startedAt: '2026-10-01T10:00:00+03:00',
    durationMin: 30,
    domainId: 'mma',
  });
  const recent = newActivity({
    id: 'recent',
    startedAt: '2026-11-30T10:00:00+03:00',
    durationMin: 30,
    domainId: 'cyber',
  });

  const world = buildWorldState({
    activities: [old, recent],
    domains: DOMAIN_MAP,
    season: CURRENT_SEASON,
    domainAttributes: DOMAIN_ATTRIBUTES,
    nodes: COMBAT_NODES,
    today,
  });

  assert.equal(world.sessionsLast7d.mma, undefined);
  assert.equal(world.sessionsLast7d.cyber, 1);
  assert.equal(world.lastActivityDay.mma, '2026-10-01');
  assert.equal(world.character.activeDays, 2);
});

test('world state is deterministic for the same input', () => {
  const activities = [
    newActivity({
      id: 'a',
      startedAt: '2026-11-30T10:00:00+03:00',
      durationMin: 45,
      domainId: 'programming',
    }),
  ];

  const input = {
    activities,
    completedQuests: [{ day: today, domainId: 'mma', xp: 25 }],
    domains: DOMAIN_MAP,
    season: CURRENT_SEASON,
    domainAttributes: DOMAIN_ATTRIBUTES,
    nodes: COMBAT_NODES,
    today,
  } as const;

  const first = buildWorldState(input);
  const second = buildWorldState(input);

  assert.equal(first.character.totalXp, second.character.totalXp);
  assert.equal(first.character.totalGold, second.character.totalGold);
  assert.deepEqual(first.character.attributeXp, second.character.attributeXp);
});
