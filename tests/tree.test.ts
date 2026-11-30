import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_TREE_EDGES, ALL_TREE_NODES, TREES } from '../src/data/trees/index.ts';
import { CURRENT_SEASON, DOMAINS, DOMAIN_ATTRIBUTES, DOMAIN_MAP } from '../src/data/domains.ts';
import { QUEST_TEMPLATES } from '../src/data/quests.ts';
import { assertWeightsSumToOne } from '../src/core/xp.ts';

test('every tree has unique ids and consistent node ownership', () => {
  const treeIds = TREES.map((entry) => entry.tree.id);
  assert.equal(new Set(treeIds).size, treeIds.length);

  const nodeIds = ALL_TREE_NODES.map((node) => node.id);
  assert.equal(new Set(nodeIds).size, nodeIds.length, 'node ids must be unique across all trees');

  for (const { tree, nodes, edges } of TREES) {
    assert.ok(nodes.length > 0, `${tree.id} has no nodes`);
    assert.ok(DOMAIN_MAP.has(tree.domainId), `${tree.id} points at unknown domain ${tree.domainId}`);
    assert.ok(nodes.every((node) => node.treeId === tree.id), `${tree.id} has a node from another tree`);
    assert.ok(nodes.every((node) => node.target > 0), `${tree.id} has a node with no target`);
    assert.ok(nodes.every((node) => node.xpReward > 0), `${tree.id} has a node with no XP reward`);
    assert.ok(
      edges.every((edge) => edge.fromNode.startsWith(`${tree.id}.`) && edge.toNode.startsWith(`${tree.id}.`)),
      `${tree.id} has an edge crossing trees`,
    );
  }
});

test('every unlock rule points at a real node', () => {
  const ids = new Set(ALL_TREE_NODES.map((node) => node.id));
  for (const edge of ALL_TREE_EDGES) {
    assert.ok(ids.has(edge.fromNode), `unknown prerequisite ${edge.fromNode}`);
    assert.ok(ids.has(edge.toNode), `unknown dependent ${edge.toNode}`);
  }
});

test('edges never point backwards in tiers and each tree is acyclic', () => {
  const byId = new Map(ALL_TREE_NODES.map((node) => [node.id, node]));
  for (const edge of ALL_TREE_EDGES) {
    const from = byId.get(edge.fromNode);
    const to = byId.get(edge.toNode);
    assert.ok(from && to);
    assert.ok(from.tier <= to.tier, `${edge.fromNode} (tier ${from.tier}) -> ${edge.toNode} (tier ${to.tier})`);
  }

  // DFS cycle check. Same-tier chains are allowed (jab -> cross -> hook).
  const outgoing = new Map<string, string[]>();
  for (const edge of ALL_TREE_EDGES) {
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

  for (const node of ALL_TREE_NODES) visit(node.id);
});

test('every non-root node is reachable from a tier 0 node in its tree', () => {
  for (const { tree, nodes, edges } of TREES) {
    const outgoing = new Map<string, string[]>();
    for (const edge of edges) {
      const list = outgoing.get(edge.fromNode) ?? [];
      list.push(edge.toNode);
      outgoing.set(edge.fromNode, list);
    }

    const reached = new Set<string>(nodes.filter((node) => node.tier === 0).map((node) => node.id));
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

    const unreachable = nodes.filter((node) => !reached.has(node.id)).map((node) => node.id);
    assert.equal(reached.size, nodes.length, `${tree.id} unreachable: ${unreachable.join(', ')}`);
  }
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
  const nodeIds = new Set(ALL_TREE_NODES.map((node) => node.id));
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
