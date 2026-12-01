import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSuggestions } from '../src/server/suggestions.ts';
import type { SkillNode } from '../src/core/types.ts';
import type { UsageReport } from '../src/shared/api.ts';

function node(overrides: Partial<SkillNode> & Pick<SkillNode, 'id' | 'treeId' | 'title'>): SkillNode {
  return {
    tier: 0,
    kind: 'drill',
    unit: 'sessions',
    target: 6,
    xpReward: 40,
    evidence: 'manual',
    posX: 0,
    posY: 0,
    ...overrides,
  };
}

const treeOfNode = new Map([
  ['mma.a', { treeId: 'combat', treeName: 'Combat', domainId: 'mma' }],
  ['mma.b', { treeId: 'combat', treeName: 'Combat', domainId: 'mma' }],
  ['mma.c', { treeId: 'combat', treeName: 'Combat', domainId: 'mma' }],
  ['guitar.root', { treeId: 'custom-guitar', treeName: 'Guitar', domainId: 'social' }],
]);

test('available nodes become explainable suggestions', () => {
  const nodes = [
    node({ id: 'mma.a', treeId: 'combat', title: 'Jab mechanics', tier: 2, xpReward: 80 }),
    node({ id: 'mma.b', treeId: 'combat', title: 'Footwork ladder', tier: 1 }),
  ];
  const progress = new Map([
    ['mma.a', { status: 'available' as const, value: 0 }],
    ['mma.b', { status: 'locked' as const, value: 0 }],
  ]);

  const suggestions = buildSuggestions({
    level: 3,
    nodes,
    progress,
    treeOfNode,
    focusDomains: ['mma'],
  });

  const jab = suggestions.find((entry) => entry.nodeId === 'mma.a');
  assert.ok(jab, 'available node was not suggested');
  assert.equal(jab.source, 'node');
  assert.equal(jab.domainId, 'mma');
  assert.match(jab.reason, /Open node in Combat/);
  assert.match(jab.reason, /Season focus/);
  assert.ok(!suggestions.some((entry) => entry.nodeId === 'mma.b'), 'locked node leaked in');
  assert.ok(suggestions.length <= 6);
});

test('suggestions stay diverse across domains and trees', () => {
  const nodes = Array.from({ length: 6 }, (_, index) =>
    node({ id: `mma.${index}`, treeId: 'combat', title: `Drill ${index}`, tier: index }),
  );
  const progress = new Map(nodes.map((entry) => [entry.id, { status: 'available' as const, value: 0 }]));

  const suggestions = buildSuggestions({
    level: 5,
    nodes,
    progress,
    treeOfNode,
    focusDomains: [],
    limit: 12,
  });

  const combat = suggestions.filter((entry) => entry.domainId === 'mma');
  assert.ok(combat.length <= 2, `combat was over-represented: ${combat.length}`);
  assert.ok(suggestions.length > 0);
});

test('nodes from user-built hobby trees are suggested too', () => {
  const nodes = [
    node({ id: 'guitar.root', treeId: 'custom-guitar', title: 'Open chords', kind: 'habit' }),
  ];
  const progress = new Map([['guitar.root', { status: 'available' as const, value: 0 }]]);

  const suggestions = buildSuggestions({
    level: 1,
    nodes,
    progress,
    treeOfNode,
    focusDomains: [],
  });

  const guitar = suggestions.find((entry) => entry.nodeId === 'guitar.root');
  assert.ok(guitar);
  assert.equal(guitar.treeId, 'custom-guitar');
  assert.equal(guitar.domainId, 'social');
  assert.equal(guitar.kind, 'practice');
});

test('heavy distraction screen time boosts anti-scroll suggestions', () => {
  const usage: UsageReport = {
    fromDay: '2026-11-24',
    toDay: '2026-12-01',
    days: 8,
    totalMinutes: 600,
    dailyAverage: 75,
    activeDays: 8,
    apps: [
      { app: 'YouTube', minutes: 360, share: 0.6, category: 'video' },
      { app: 'Code', minutes: 120, share: 0.2, category: 'coding' },
    ],
    daily: [],
    categories: [
      { category: 'video', minutes: 360, share: 0.6 },
      { category: 'social', minutes: 120, share: 0.2 },
      { category: 'coding', minutes: 120, share: 0.2 },
    ],
    sources: ['activitywatch'],
  };

  const base = buildSuggestions({
    level: 3,
    nodes: [],
    progress: new Map(),
    treeOfNode,
    focusDomains: [],
    limit: 12,
  });
  const withUsage = buildSuggestions({
    level: 3,
    nodes: [],
    progress: new Map(),
    treeOfNode,
    focusDomains: [],
    usage,
    limit: 12,
  });

  const id = 'catalog:screen.replace_scroll';
  const before = base.find((entry) => entry.id === id);
  const after = withUsage.find((entry) => entry.id === id);
  assert.ok(after, 'anti-scroll suggestion disappeared');
  assert.ok(after.score > (before?.score ?? Number.NEGATIVE_INFINITY));
  assert.match(after.reason, /Screen time heavy/);
});
