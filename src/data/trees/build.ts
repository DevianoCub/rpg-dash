import type {
  EvidenceKind,
  NodeKind,
  NodeStatus,
  NodeUnit,
  SkillNode,
  UnlockRule,
} from '../../core/types.ts';

export interface NodeSpec {
  /** Local id, automatically prefixed with the tree id. */
  id: string;
  title: string;
  description?: string;
  tier: number;
  kind: NodeKind;
  unit: NodeUnit;
  target: number;
  xp: number;
  x: number;
  y?: number;
  rule?: UnlockRule;
  evidence?: EvidenceKind;
  tags?: string[];
}

export function ref(treeId: string, id: string, status: NodeStatus = 'mastered'): UnlockRule {
  return { node: `${treeId}.${id}`, status };
}

export function all(...rules: UnlockRule[]): UnlockRule {
  return { all: rules };
}

export function any(...rules: UnlockRule[]): UnlockRule {
  return { any: rules };
}

export function buildNodes(treeId: string, specs: readonly NodeSpec[]): SkillNode[] {
  return specs.map((spec) => ({
    id: `${treeId}.${spec.id}`,
    treeId,
    title: spec.title,
    description: spec.description,
    tier: spec.tier,
    kind: spec.kind,
    unit: spec.unit,
    target: spec.target,
    xpReward: spec.xp,
    evidence: spec.evidence ?? 'manual',
    unlockRule: spec.rule,
    posX: spec.x,
    posY: spec.y ?? spec.tier * 150,
    tags: spec.tags,
  }));
}
