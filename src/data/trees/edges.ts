import type { SkillEdge, SkillNode, UnlockRule } from '../../core/types.ts';

function collectEdges(
  rule: UnlockRule | undefined,
  toNode: string,
  kind: 'prereq' | 'soft',
  out: SkillEdge[],
): void {
  if (!rule) return;
  if ('all' in rule) {
    for (const child of rule.all) collectEdges(child, toNode, kind, out);
    return;
  }
  if ('any' in rule) {
    for (const child of rule.any) collectEdges(child, toNode, 'soft', out);
    return;
  }
  if ('node' in rule) {
    out.push({ fromNode: rule.node, toNode, kind });
  }
}

function dedupeEdges(edges: readonly SkillEdge[]): SkillEdge[] {
  const seen = new Map<string, SkillEdge>();
  for (const edge of edges) {
    const key = `${edge.fromNode}->${edge.toNode}`;
    const existing = seen.get(key);
    if (!existing || (existing.kind === 'soft' && edge.kind === 'prereq')) {
      seen.set(key, edge);
    }
  }
  return [...seen.values()];
}

/** Draws the visible graph from the unlock rules, so the two cannot drift. */
export function deriveEdges(nodes: readonly SkillNode[]): SkillEdge[] {
  return dedupeEdges(
    nodes.flatMap((node) => {
      const edges: SkillEdge[] = [];
      collectEdges(node.unlockRule, node.id, 'prereq', edges);
      return edges;
    }),
  );
}
