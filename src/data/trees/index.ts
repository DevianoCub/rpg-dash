import type { SkillEdge, SkillNode, SkillTree } from '../../core/types.ts';
import { COMBAT_NODES, COMBAT_TREE } from './combat.ts';
import { CYBER_NODES, CYBER_TREE } from './cyber.ts';
import { PROGRAMMING_NODES, PROGRAMMING_TREE } from './programming.ts';
import { READING_NODES, READING_TREE } from './reading.ts';
import { deriveEdges } from './edges.ts';

export interface TreeDefinition {
  tree: SkillTree;
  nodes: SkillNode[];
  edges: SkillEdge[];
  /** True for user-built trees, false for the shipped seeds. */
  custom?: boolean;
}

export const TREES: TreeDefinition[] = [
  { tree: COMBAT_TREE, nodes: COMBAT_NODES, edges: deriveEdges(COMBAT_NODES) },
  { tree: CYBER_TREE, nodes: CYBER_NODES, edges: deriveEdges(CYBER_NODES) },
  { tree: PROGRAMMING_TREE, nodes: PROGRAMMING_NODES, edges: deriveEdges(PROGRAMMING_NODES) },
  { tree: READING_TREE, nodes: READING_NODES, edges: deriveEdges(READING_NODES) },
];

export const TREE_MAP: ReadonlyMap<string, TreeDefinition> = new Map(
  TREES.map((definition) => [definition.tree.id, definition]),
);

export const ALL_TREE_NODES: SkillNode[] = TREES.flatMap((definition) => definition.nodes);

export const ALL_TREE_EDGES: SkillEdge[] = TREES.flatMap((definition) => definition.edges);

export const TREE_NODE_MAP: ReadonlyMap<string, SkillNode> = new Map(
  ALL_TREE_NODES.map((node) => [node.id, node]),
);

export const NODE_TREE: ReadonlyMap<string, SkillTree> = new Map(
  TREES.flatMap((definition) =>
    definition.nodes.map((node) => [node.id, definition.tree] as const),
  ),
);

export { COMBAT_NODES, COMBAT_TREE, COMBAT_EDGES } from './combat.ts';
export { CYBER_NODES, CYBER_TREE } from './cyber.ts';
export { PROGRAMMING_NODES, PROGRAMMING_TREE } from './programming.ts';
export { READING_NODES, READING_TREE } from './reading.ts';
export { deriveEdges } from './edges.ts';
