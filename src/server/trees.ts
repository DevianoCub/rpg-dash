import type { DatabaseSync } from 'node:sqlite';
import type {
  NodeStatus,
  SkillEdge,
  SkillNode,
  SkillTree,
  UnlockRule,
} from '../core/types.ts';
import { ATTRIBUTE_IDS } from '../core/types.ts';
import { TREES, type TreeDefinition } from '../data/trees/index.ts';
import { deriveEdges } from '../data/trees/edges.ts';
import { deleteTreeOverride, listTreeOverrides, setTreeOverride } from '../db/store.ts';
import { listCustomTreeDefinitions } from './customTrees.ts';

export interface EffectiveTree {
  tree: SkillTree;
  nodes: SkillNode[];
  edges: SkillEdge[];
  custom: boolean;
}

export interface EffectiveTrees {
  trees: EffectiveTree[];
  nodes: SkillNode[];
  nodeMap: Map<string, SkillNode>;
  customized: Set<string>;
}

const NODE_KINDS: ReadonlySet<string> = new Set(['habit', 'drill', 'knowledge', 'milestone', 'capstone']);
const NODE_UNITS: ReadonlySet<string> = new Set(['sessions', 'minutes', 'reps', 'pages', 'percent', 'rounds', 'binary']);
const EVIDENCE_KINDS: ReadonlySet<string> = new Set(['manual', 'github', 'htb', 'wakatime', 'test']);
const NODE_STATUSES: ReadonlySet<string> = new Set(['locked', 'available', 'active', 'mastered', 'archived']);

export const PATCHABLE_FIELDS = [
  'title',
  'description',
  'target',
  'xpReward',
  'tier',
  'kind',
  'unit',
  'evidence',
  'unlockRule',
  'posX',
  'posY',
  'tags',
] as const;

export function loadBaseTrees(db: DatabaseSync): TreeDefinition[] {
  return [...TREES, ...listCustomTreeDefinitions(db)];
}

export function loadEffectiveTrees(db: DatabaseSync): EffectiveTrees {
  const overrides = new Map(listTreeOverrides(db).map((entry) => [entry.nodeId, entry]));
  const customized = new Set<string>();

  const trees = loadBaseTrees(db).map((definition) => {
    const nodes = definition.nodes.map((node) => {
      const override = overrides.get(node.id);
      if (!override || override.treeId !== node.treeId) return node;
      customized.add(node.id);
      return applyNodePatch(node, override.patch);
    });
    return {
      tree: definition.tree,
      nodes,
      edges: deriveEdges(nodes),
      custom: definition.custom ?? false,
    };
  });

  const nodes = trees.flatMap((entry) => entry.nodes);
  return {
    trees,
    nodes,
    nodeMap: new Map(nodes.map((node) => [node.id, node])),
    customized,
  };
}

export function getTreeDefinition(db: DatabaseSync, treeId: string): TreeDefinition | undefined {
  return loadBaseTrees(db).find((entry) => entry.tree.id === treeId);
}

/**
 * Validates a partial node edit. Returns only the keys that were supplied, so
 * a patch can change one field without restating the rest of the node.
 */
export function sanitizeNodePatch(input: unknown): Record<string, unknown> {
  if (!isRecord(input)) throw new Error('Patch must be a JSON object');

  const patch: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(input)) {
    switch (key) {
      case 'title': {
        if (typeof value !== 'string') throw new Error('title must be a string');
        const title = value.trim();
        if (title.length === 0) throw new Error('title cannot be empty');
        if (title.length > 120) throw new Error('title is too long (max 120)');
        patch.title = title;
        break;
      }
      case 'description': {
        if (value !== null && typeof value !== 'string') throw new Error('description must be a string or null');
        const description = value === null ? '' : value.trim();
        if (description.length > 2000) throw new Error('description is too long (max 2000)');
        patch.description = description;
        break;
      }
      case 'target': {
        patch.target = requireNumber(value, 'target', (number) => number > 0);
        break;
      }
      case 'xpReward': {
        patch.xpReward = requireNumber(value, 'xpReward', (number) => number >= 0);
        break;
      }
      case 'tier': {
        const tier = requireNumber(value, 'tier', Number.isInteger);
        if (tier < 0 || tier > 20) throw new Error('tier must be between 0 and 20');
        patch.tier = tier;
        break;
      }
      case 'posX': {
        patch.posX = requireNumber(value, 'posX', Number.isFinite);
        break;
      }
      case 'posY': {
        patch.posY = requireNumber(value, 'posY', Number.isFinite);
        break;
      }
      case 'kind': {
        if (typeof value !== 'string' || !NODE_KINDS.has(value)) throw new Error('unknown node kind');
        patch.kind = value;
        break;
      }
      case 'unit': {
        if (typeof value !== 'string' || !NODE_UNITS.has(value)) throw new Error('unknown node unit');
        patch.unit = value;
        break;
      }
      case 'evidence': {
        if (typeof value !== 'string' || !EVIDENCE_KINDS.has(value)) throw new Error('unknown evidence kind');
        patch.evidence = value;
        break;
      }
      case 'tags': {
        if (value === null) {
          patch.tags = [];
          break;
        }
        if (!Array.isArray(value) || value.length > 20 || !value.every((tag) => typeof tag === 'string')) {
          throw new Error('tags must be an array of up to 20 strings');
        }
        patch.tags = value.map((tag) => tag.trim()).filter(Boolean);
        break;
      }
      case 'unlockRule': {
        patch.unlockRule = value === null ? null : validateUnlockRule(value);
        break;
      }
      default:
        throw new Error(`unknown field: ${key}`);
    }
  }

  if (Object.keys(patch).length === 0) throw new Error('patch contains no editable fields');
  return patch;
}

export function updateNodeOverride(
  db: DatabaseSync,
  treeId: string,
  nodeId: string,
  patch: Record<string, unknown>,
): SkillNode {
  const definition = getTreeDefinition(db, treeId);
  if (!definition) throw new Error(`Unknown tree: ${treeId}`);

  const base = definition.nodes.find((node) => node.id === nodeId);
  if (!base) throw new Error(`Unknown node: ${nodeId}`);

  const sanitized = sanitizeNodePatch(patch);
  const existing = listTreeOverrides(db).find((entry) => entry.nodeId === nodeId);
  const merged =
    existing && existing.treeId === treeId
      ? { ...existing.patch, ...sanitized }
      : sanitized;

  setTreeOverride(db, treeId, nodeId, merged);
  return applyNodePatch(base, merged);
}

export function resetNodeOverride(db: DatabaseSync, treeId: string, nodeId: string): boolean {
  const definition = getTreeDefinition(db, treeId);
  if (!definition) throw new Error(`Unknown tree: ${treeId}`);
  if (!definition.nodes.some((node) => node.id === nodeId)) throw new Error(`Unknown node: ${nodeId}`);
  return deleteTreeOverride(db, nodeId);
}

export function exportTree(db: DatabaseSync, treeId: string): {
  format: 'life-rpg-tree';
  version: number;
  exportedAt: string;
  tree: SkillTree;
  nodes: SkillNode[];
  edges: SkillEdge[];
} {
  const effective = loadEffectiveTrees(db);
  const entry = effective.trees.find((candidate) => candidate.tree.id === treeId);
  if (!entry) throw new Error(`Unknown tree: ${treeId}`);

  return {
    format: 'life-rpg-tree',
    version: 1,
    exportedAt: new Date().toISOString(),
    tree: entry.tree,
    nodes: entry.nodes,
    edges: entry.edges,
  };
}

export function importTree(
  db: DatabaseSync,
  treeId: string,
  payload: unknown,
): { updated: number; reset: number; skipped: number } {
  const definition = getTreeDefinition(db, treeId);
  if (!definition) throw new Error(`Unknown tree: ${treeId}`);

  const input = Array.isArray(payload) ? payload : isRecord(payload) ? payload.nodes : undefined;
  if (!Array.isArray(input)) throw new Error('Import needs a nodes array');
  if (input.length > 200) throw new Error('Import is too large (max 200 nodes)');

  const baseById = new Map(definition.nodes.map((node) => [node.id, node]));
  let updated = 0;
  let reset = 0;
  let skipped = 0;

  for (const entry of input) {
    if (!isRecord(entry) || typeof entry.id !== 'string') {
      skipped += 1;
      continue;
    }
    const base = baseById.get(entry.id);
    if (!base) {
      skipped += 1;
      continue;
    }

    const candidate: Record<string, unknown> = {};
    for (const field of PATCHABLE_FIELDS) {
      if (field in entry) candidate[field] = entry[field];
    }

    let patch: Record<string, unknown>;
    try {
      patch = sanitizeNodePatch(candidate);
    } catch {
      skipped += 1;
      continue;
    }

    const changed: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(patch)) {
      const current = base[field as keyof SkillNode];
      if (!sameValue(current, value)) changed[field] = value;
    }

    if (Object.keys(changed).length === 0) {
      if (deleteTreeOverride(db, base.id)) reset += 1;
      continue;
    }

    setTreeOverride(db, treeId, base.id, changed);
    updated += 1;
  }

  return { updated, reset, skipped };
}

function applyNodePatch(node: SkillNode, patch: Record<string, unknown>): SkillNode {
  const merged: Record<string, unknown> = { ...node };
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'unlockRule' && value === null) {
      delete merged.unlockRule;
    } else if (key === 'tags' && Array.isArray(value) && value.length === 0) {
      delete merged.tags;
    } else {
      merged[key] = value;
    }
  }
  return merged as unknown as SkillNode;
}

function validateUnlockRule(value: unknown, depth = 0): UnlockRule {
  if (depth > 8) throw new Error('unlock rule is nested too deeply');
  if (!isRecord(value)) throw new Error('unlockRule must be an object');

  const keys = Object.keys(value);
  if (keys.length !== 1) throw new Error('unlockRule must have exactly one operator');

  const operator = keys[0];
  const operand = value[operator as string];

  if (operator === 'all' || operator === 'any') {
    if (!Array.isArray(operand) || operand.length === 0 || operand.length > 20) {
      throw new Error(`${operator} must be a non-empty array (max 20)`);
    }
    return { [operator]: operand.map((child) => validateUnlockRule(child, depth + 1)) } as UnlockRule;
  }

  if (operator === 'node') {
    if (!isRecord(operand) || typeof operand.node !== 'string' || operand.node.trim() === '') {
      throw new Error('node rule needs a node id');
    }
    if (operand.status !== undefined && (typeof operand.status !== 'string' || !NODE_STATUSES.has(operand.status))) {
      throw new Error('node rule has an unknown status');
    }
    const status = typeof operand.status === 'string' ? (operand.status as NodeStatus) : undefined;
    return status ? { node: operand.node, status } : { node: operand.node };
  }

  if (operator === 'attr') {
    if (!isRecord(operand) || typeof operand.attr !== 'string' || !(ATTRIBUTE_IDS as readonly string[]).includes(operand.attr)) {
      throw new Error('attr rule needs a valid attribute id');
    }
    const min = Number(operand.min);
    if (!Number.isFinite(min) || min < 0 || min > 100) throw new Error('attr rule min must be between 0 and 100');
    return { attr: operand.attr, min } as UnlockRule;
  }

  if (operator === 'domainMinutes') {
    if (!isRecord(operand) || !isRecord(operand.domainMinutes)) throw new Error('invalid domainMinutes rule');
    const rule = operand.domainMinutes;
    if (typeof rule.domain !== 'string' || rule.domain.trim() === '') throw new Error('domainMinutes needs a domain');
    const total = Number(rule.total);
    if (!Number.isFinite(total) || total < 0) throw new Error('domainMinutes total must be positive');
    return { domainMinutes: { domain: rule.domain, total } };
  }

  if (operator === 'achievement') {
    if (typeof operand !== 'string' || operand.trim() === '') throw new Error('achievement rule needs an id');
    return { achievement: operand };
  }

  throw new Error(`unknown unlock operator: ${operator}`);
}

function requireNumber(value: unknown, field: string, check: (number: number) => boolean): number {
  const number = Number(value);
  if (typeof value !== 'number' || !Number.isFinite(number) || !check(number)) {
    throw new Error(`${field} has an invalid value`);
  }
  return number;
}

function sameValue(current: unknown, next: unknown): boolean {
  if (current === next) return true;
  if (typeof current === 'object' || typeof next === 'object') {
    return JSON.stringify(current) === JSON.stringify(next);
  }
  return false;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
