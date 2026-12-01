import type { DatabaseSync } from 'node:sqlite';
import type {
  EvidenceKind,
  NodeKind,
  NodeUnit,
  SkillNode,
  SkillTree,
  UnlockRule,
} from '../core/types.ts';
import { DOMAIN_MAP } from '../data/domains.ts';
import { TREES, type TreeDefinition } from '../data/trees/index.ts';
import { deleteTreeOverride, deleteTreeOverridesByTree, getSetting, setSetting } from '../db/store.ts';

const KEY = 'custom_trees:v1';

const NODE_KINDS: ReadonlySet<string> = new Set(['habit', 'drill', 'knowledge', 'milestone', 'capstone']);
const NODE_UNITS: ReadonlySet<string> = new Set(['sessions', 'minutes', 'reps', 'pages', 'percent', 'rounds', 'binary']);
const EVIDENCE_KINDS: ReadonlySet<string> = new Set(['manual', 'github', 'htb', 'wakatime', 'test']);

export interface CustomTreeRecord {
  tree: SkillTree;
  nodes: SkillNode[];
  createdAt: string;
}

export interface CustomTreeInput {
  name: string;
  domainId: string;
  description?: string;
}

export interface CustomNodeInput {
  title: string;
  description?: string;
  tier?: number;
  kind?: NodeKind;
  unit?: NodeUnit;
  target?: number;
  xpReward?: number;
  evidence?: EvidenceKind;
  /** Optional node in the same tree that must be mastered first. */
  prereqNodeId?: string;
}

/** All user-built trees, without applying node overrides. */
export function listCustomTreeDefinitions(db: DatabaseSync): TreeDefinition[] {
  return readCustomTreeRecords(db).map((record) => ({
    tree: record.tree,
    nodes: record.nodes,
    edges: [],
    custom: true,
  }));
}

export function readCustomTreeRecords(db: DatabaseSync): CustomTreeRecord[] {
  const raw = getSetting(db, KEY);
  if (!raw) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const records: CustomTreeRecord[] = [];
  for (const entry of parsed) {
    if (!isRecord(entry) || !isRecord(entry.tree) || !Array.isArray(entry.nodes)) continue;
    const tree = parseTree(entry.tree);
    if (!tree) continue;
    const nodes = entry.nodes.map((node) => parseNode(node, tree.id)).filter((node): node is SkillNode => node !== null);
    records.push({ tree, nodes, createdAt: typeof entry.createdAt === 'string' ? entry.createdAt : new Date().toISOString() });
  }
  return records;
}

export function createCustomTree(db: DatabaseSync, input: CustomTreeInput): SkillTree {
  const name = requireText(input.name, 'name', 80);
  const domainId = requireDomain(input.domainId);
  const description = optionalText(input.description, 500);

  const records = readCustomTreeRecords(db);
  const existing = new Set([...TREES.map((entry) => entry.tree.id), ...records.map((record) => record.tree.id)]);
  const treeId = uniqueId(`custom-${slug(name)}`, existing);

  const tree: SkillTree = { id: treeId, domainId, name, description, version: 1 };
  records.push({ tree, nodes: [], createdAt: new Date().toISOString() });
  writeCustomTreeRecords(db, records);
  return tree;
}

export function updateCustomTree(
  db: DatabaseSync,
  treeId: string,
  input: { name?: string; description?: string; domainId?: string },
): SkillTree {
  const records = readCustomTreeRecords(db);
  const record = findCustom(records, treeId);

  if (input.name !== undefined) record.tree.name = requireText(input.name, 'name', 80);
  if (input.description !== undefined) record.tree.description = optionalText(input.description, 500);
  if (input.domainId !== undefined) record.tree.domainId = requireDomain(input.domainId);

  writeCustomTreeRecords(db, records);
  return record.tree;
}

export function addCustomNode(db: DatabaseSync, treeId: string, input: CustomNodeInput): SkillNode {
  const records = readCustomTreeRecords(db);
  const record = findCustom(records, treeId);

  const title = requireText(input.title, 'title', 120);
  const description = optionalText(input.description, 600);
  const tier = input.tier === undefined ? 0 : integerInRange(input.tier, 'tier', 0, 20);
  const kind = requireOption(input.kind ?? 'habit', NODE_KINDS, 'kind') as NodeKind;
  const unit = requireOption(input.unit ?? 'sessions', NODE_UNITS, 'unit') as NodeUnit;
  const target = positiveNumber(input.target ?? 6, 'target');
  const xpReward = nonNegativeNumber(input.xpReward ?? 40, 'xpReward');
  const evidence = requireOption(input.evidence ?? 'manual', EVIDENCE_KINDS, 'evidence') as EvidenceKind;

  let unlockRule: UnlockRule | undefined;
  if (input.prereqNodeId) {
    const prereq = record.nodes.find((node) => node.id === input.prereqNodeId);
    if (!prereq) throw new Error('Prerequisite must be a node in the same tree');
    unlockRule = { node: prereq.id };
  }

  const ids = new Set([...TREES.flatMap((entry) => entry.nodes.map((node) => node.id)), ...records.flatMap((entry) => entry.nodes.map((node) => node.id))]);
  const nodeId = uniqueId(`${treeId}.${slug(title)}`, ids);
  const sameTier = record.nodes.filter((node) => node.tier === tier).length;

  const node: SkillNode = {
    id: nodeId,
    treeId,
    title,
    description: description || undefined,
    tier,
    kind,
    unit,
    target,
    xpReward,
    evidence,
    unlockRule,
    posX: sameTier * 220,
    posY: tier * 150,
  };

  record.nodes.push(node);
  writeCustomTreeRecords(db, records);
  return node;
}

export function deleteCustomNode(db: DatabaseSync, treeId: string, nodeId: string): boolean {
  const records = readCustomTreeRecords(db);
  const record = findCustom(records, treeId);
  const before = record.nodes.length;
  record.nodes = record.nodes.filter((node) => node.id !== nodeId);
  if (record.nodes.length === before) return false;

  for (const node of record.nodes) {
    node.unlockRule = pruneRule(node.unlockRule, nodeId);
  }

  deleteTreeOverride(db, nodeId);
  writeCustomTreeRecords(db, records);
  return true;
}

export function deleteCustomTree(db: DatabaseSync, treeId: string): boolean {
  const records = readCustomTreeRecords(db);
  const index = records.findIndex((record) => record.tree.id === treeId);
  if (index === -1) return false;

  const [removed] = records.splice(index, 1);
  for (const node of removed?.nodes ?? []) deleteTreeOverride(db, node.id);
  deleteTreeOverridesByTree(db, treeId);
  writeCustomTreeRecords(db, records);
  return true;
}

function writeCustomTreeRecords(db: DatabaseSync, records: CustomTreeRecord[]): void {
  setSetting(db, KEY, JSON.stringify(records));
}

function findCustom(records: CustomTreeRecord[], treeId: string): CustomTreeRecord {
  const record = records.find((entry) => entry.tree.id === treeId);
  if (!record) throw new Error(`Unknown custom tree: ${treeId}`);
  return record;
}

function parseTree(value: Record<string, unknown>): SkillTree | null {
  if (typeof value.id !== 'string' || typeof value.name !== 'string') return null;
  if (typeof value.domainId !== 'string' || !DOMAIN_MAP.has(value.domainId)) return null;
  if (!value.id.startsWith('custom-')) return null;
  return {
    id: value.id,
    domainId: value.domainId,
    name: value.name,
    description: typeof value.description === 'string' ? value.description : '',
    version: typeof value.version === 'number' ? value.version : 1,
  };
}

function parseNode(value: unknown, treeId: string): SkillNode | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== 'string' || typeof value.title !== 'string') return null;
  if (!value.id.startsWith(`${treeId}.`)) return null;
  if (typeof value.tier !== 'number' || typeof value.kind !== 'string' || typeof value.unit !== 'string') return null;
  if (typeof value.target !== 'number' || typeof value.xpReward !== 'number') return null;

  return {
    id: value.id,
    treeId,
    title: value.title,
    description: typeof value.description === 'string' ? value.description : undefined,
    tier: value.tier,
    kind: value.kind as NodeKind,
    unit: value.unit as NodeUnit,
    target: value.target,
    xpReward: value.xpReward,
    evidence: (typeof value.evidence === 'string' ? value.evidence : 'manual') as EvidenceKind,
    unlockRule: isRecord(value.unlockRule) ? (value.unlockRule as unknown as UnlockRule) : undefined,
    posX: typeof value.posX === 'number' ? value.posX : 0,
    posY: typeof value.posY === 'number' ? value.posY : value.tier * 150,
    tags: Array.isArray(value.tags) ? value.tags.filter((tag): tag is string => typeof tag === 'string') : undefined,
  };
}

function pruneRule(rule: UnlockRule | undefined, removedId: string): UnlockRule | undefined {
  if (!rule) return undefined;
  if ('node' in rule) return rule.node === removedId ? undefined : rule;
  if ('all' in rule) {
    const children = rule.all.map((child) => pruneRule(child, removedId)).filter((child): child is UnlockRule => child !== undefined);
    return children.length > 0 ? { all: children } : undefined;
  }
  if ('any' in rule) {
    const children = rule.any.map((child) => pruneRule(child, removedId)).filter((child): child is UnlockRule => child !== undefined);
    return children.length > 0 ? { any: children } : undefined;
  }
  return rule;
}

function uniqueId(base: string, existing: ReadonlySet<string>): string {
  if (!existing.has(base)) return base;
  let suffix = 2;
  while (existing.has(`${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
}

function slug(value: string): string {
  const result = value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return result || 'tree';
}

function requireText(value: string, field: string, max: number): string {
  if (typeof value !== 'string') throw new Error(`${field} must be a string`);
  const text = value.trim();
  if (text.length === 0) throw new Error(`${field} cannot be empty`);
  if (text.length > max) throw new Error(`${field} is too long (max ${max})`);
  return text;
}

function optionalText(value: string | undefined, max: number): string {
  if (value === undefined) return '';
  if (typeof value !== 'string') throw new Error('description must be a string');
  const text = value.trim();
  if (text.length > max) throw new Error(`description is too long (max ${max})`);
  return text;
}

function requireDomain(value: string): string {
  if (typeof value !== 'string' || !DOMAIN_MAP.has(value)) throw new Error(`Unknown domain: ${value}`);
  return value;
}

function requireOption(value: string, allowed: ReadonlySet<string>, field: string): string {
  if (typeof value !== 'string' || !allowed.has(value)) throw new Error(`Unknown ${field}: ${value}`);
  return value;
}

function integerInRange(value: number, field: string, min: number, max: number): number {
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${field} must be an integer between ${min} and ${max}`);
  return value;
}

function positiveNumber(value: number, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) throw new Error(`${field} must be positive`);
  return value;
}

function nonNegativeNumber(value: number, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new Error(`${field} must be zero or more`);
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
