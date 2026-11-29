import test from 'node:test';
import assert from 'node:assert/strict';
import { COMBAT_EDGES, COMBAT_NODES, COMBAT_TREE } from '../src/data/trees/combat.ts';
import { CURRENT_SEASON, DOMAINS, DOMAIN_ATTRIBUTES, DOMAIN_MAP } from '../src/data/domains.ts';
import { QUEST_TEMPLATES } from '../src/data/quests.ts';
import { assertWeightsSumToOne } from '../src/core/xp.ts';

test('combat tree has unique ids and a valid tree id', () => {
  const ids = COMBAT_NODES.map((node) => node.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(COMBAT_NODES.every((node) => node.treeId === COMBAT_TREE.id));
  assert.ok(COMBAT_NODES.every((node) => node.target > 0));
  assert.ok(COMBAT_NODES.every((node) => node.xpReward > 0));
});

test('every unlock rule points at a real node', () => {
  const ids = new Set(COMBAT_NODES.map((node) => node.id));
  for (const edge of COMBAT_EDGES) {
    assert.ok(ids.has(edge.fromNode), `unknown prerequisite ${edge.fromNode}`);
    assert.ok(ids.has(edge.toNode), `unknown dependent ${edge.toNode}`);
  }
});

test('edges never point backwards in tiers and the graph is acyclic', () => {
  const byId = new Map(COMBAT_NODES.map((node) => [node.id, node]));
  for (const edge of COMBAT_EDGES) {
    const from = byId.get(edge.fromNode);
    const to = byId.get(edge.toNode);
    assert.ok(from && to);
    assert.ok(from.tier <= to.tier, `${edge.fromNode} (tier ${from.tier}) -> ${edge.toNode} (tier ${to.tier})`);
  }

  // DFS cycle check. Same-tier chains are allowed (jab -> cross -> hook).
  const outgoing = new Map<string, string[]>();
  for (const edge of COMBAT_EDGES) {
    const list = outgoing.get(edge.fromNode) ?? [];
    list.push(edge.toNode);
    outgoing.set(edge.fromNode, list);
  }

  const visiting = new Set<string>();
  const done = new Set<string>();

  function visit(nodeId: string): void {
    if (done.has(nodeId)) return;
    assert.ok(!visiting.has(nodeId), `cycle through ${nodeId}`);
    visiting.add(nodeId);
    for (const next of outgoing.get(nodeId) ?? []) visit(next);
    visiting.delete(nodeId);
    done.add(nodeId);
  }

  for (const node of COMBAT_NODES) visit(node.id);
});

test('every non-root node is reachable from a tier 0 node', () => {
  const outgoing = new Map<string, string[]>();
  for (const edge of COMBAT_EDGES) {
    const list = outgoing.get(edge.fromNode) ?? [];
    list.push(edge.toNode);
    outgoing.set(edge.fromNode, list);
  }

  const reached = new Set<string>(COMBAT_NODES.filter((node) => node.tier === 0).map((node) => node.id));
  const queue = [...reached];
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) continue;
    for (const next of outgoing.get(current) ?? []) {
      if (reached.has(next)) continue;
      reached.add(next);
      queue.push(next);
    }
  }

  assert.equal(reached.size, COMBAT_NODES.length, `unreachable: ${COMBAT_NODES.filter((node) => !reached.has(node.id)).map((node) => node.id).join(', ')}`);
});

test('attribute weights sum to one for every XP-bearing domain', () => {
  for (const domain of DOMAINS) {
    if (domain.xpWeight <= 0) continue;
    const weights = DOMAIN_ATTRIBUTES.filter((weight) => weight.domainId === domain.id);
    assert.ok(weights.length > 0, `domain ${domain.id} has no attributes`);
    assertWeightsSumToOne(domain.id, weights);
  }
});

test('domain attributes reference real domains and attributes', () => {
  for (const weight of DOMAIN_ATTRIBUTES) {
    assert.ok(DOMAIN_MAP.has(weight.domainId), `unknown domain ${weight.domainId}`);
    assert.ok(weight.weight >= 0 && weight.weight <= 1);
  }
});

test('season focus domains exist and are active', () => {
  for (const domainId of CURRENT_SEASON.focusDomains) {
    const domain = DOMAIN_MAP.get(domainId);
    assert.ok(domain, `unknown focus domain ${domainId}`);
    assert.notEqual(domain?.status, 'archived');
  }
  assert.ok(CURRENT_SEASON.startsOn < CURRENT_SEASON.endsOn);
});

test('quest templates reference valid domains and nodes', () => {
  const nodeIds = new Set(COMBAT_NODES.map((node) => node.id));
  const ids = new Set(QUEST_TEMPLATES.map((template) => template.id));
  assert.equal(ids.size, QUEST_TEMPLATES.length);

  for (const template of QUEST_TEMPLATES) {
    assert.ok(DOMAIN_MAP.has(template.domainId), `unknown domain on ${template.id}`);
    if (template.nodeId) assert.ok(nodeIds.has(template.nodeId), `unknown node on ${template.id}`);
    assert.ok(template.timeCost > 0);
    assert.ok(template.xpBase > 0);
    assert.ok(template.cooldownDays >= 0);
  }
});
