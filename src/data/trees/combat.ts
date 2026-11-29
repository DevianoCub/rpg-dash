import type { NodeKind, NodeStatus, NodeUnit, SkillEdge, SkillNode, SkillTree, UnlockRule } from '../../core/types.ts';

const TREE_ID = 'combat';

export const COMBAT_TREE: SkillTree = {
  id: TREE_ID,
  domainId: 'mma',
  name: 'Combat — striking & clinch',
  description:
    'Season 1 tree. Standing and clinch only; grappling, submissions and fight camp are added in a later season.',
  version: 1,
};

interface NodeInput {
  id: string;
  title: string;
  description: string;
  tier: number;
  kind: NodeKind;
  unit: NodeUnit;
  target: number;
  xp: number;
  x: number;
  rule?: UnlockRule;
}

const ref = (id: string, status: NodeStatus = 'mastered'): UnlockRule => ({
  node: `${TREE_ID}.${id}`,
  status,
});

const all = (...rules: UnlockRule[]): UnlockRule => ({ all: rules });

function node(input: NodeInput): SkillNode {
  return {
    id: `${TREE_ID}.${input.id}`,
    treeId: TREE_ID,
    title: input.title,
    description: input.description,
    tier: input.tier,
    kind: input.kind,
    unit: input.unit,
    target: input.target,
    xpReward: input.xp,
    evidence: 'manual',
    unlockRule: input.rule,
    posX: input.x,
    posY: input.tier * 150,
  };
}

export const COMBAT_NODES: SkillNode[] = [
  // ── Tier 0: base ───────────────────────────────────────────────
  node({
    id: 'base.stance',
    title: 'Stance & balance',
    description: 'Bladed stance, weight distribution, staying grounded while punching.',
    tier: 0,
    kind: 'habit',
    unit: 'sessions',
    target: 8,
    xp: 50,
    x: 0,
  }),
  node({
    id: 'base.footwork',
    title: 'Footwork & angles',
    description: 'Ladder drills, pivots, entering and exiting at an angle.',
    tier: 0,
    kind: 'habit',
    unit: 'sessions',
    target: 8,
    xp: 50,
    x: 220,
  }),
  node({
    id: 'base.guard_hands',
    title: 'Hands up / guard',
    description: 'High guard, chin tucked, returning hands after every combination.',
    tier: 0,
    kind: 'habit',
    unit: 'sessions',
    target: 6,
    xp: 50,
    x: 440,
  }),
  node({
    id: 'base.breathing',
    title: 'Breathing & pacing',
    description: 'Nasal breathing, staying relaxed, controlling the pace of a round.',
    tier: 0,
    kind: 'habit',
    unit: 'sessions',
    target: 6,
    xp: 50,
    x: 660,
  }),
  node({
    id: 'base.warmup',
    title: 'Warm-up & gym discipline',
    description: 'Showing up early, warming up properly, drilling without shortcuts.',
    tier: 0,
    kind: 'habit',
    unit: 'sessions',
    target: 4,
    xp: 30,
    x: 880,
  }),

  // ── Tier 1: punches ────────────────────────────────────────────
  node({
    id: 'striking.jab',
    title: 'Jab',
    description: 'Range, timing, double jab, jab to the body.',
    tier: 1,
    kind: 'drill',
    unit: 'sessions',
    target: 10,
    xp: 120,
    x: 0,
    rule: all(ref('base.stance')),
  }),
  node({
    id: 'striking.cross',
    title: 'Cross',
    description: 'Hip rotation, rear hand, recovering behind the shoulder.',
    tier: 1,
    kind: 'drill',
    unit: 'sessions',
    target: 10,
    xp: 120,
    x: 220,
    rule: all(ref('striking.jab', 'active')),
  }),
  node({
    id: 'striking.hook',
    title: 'Hook',
    description: 'Lead hook, rear hook, short hook in the pocket.',
    tier: 1,
    kind: 'drill',
    unit: 'sessions',
    target: 10,
    xp: 120,
    x: 440,
    rule: all(ref('striking.cross', 'active')),
  }),
  node({
    id: 'striking.uppercut',
    title: 'Uppercut',
    description: 'Lead and rear uppercut from the clinch and at mid range.',
    tier: 1,
    kind: 'drill',
    unit: 'sessions',
    target: 8,
    xp: 120,
    x: 660,
    rule: all(ref('striking.hook', 'active')),
  }),
  node({
    id: 'striking.combo_1_2',
    title: '1-2 combination',
    description: 'Jab-cross as one motion, with a clean exit.',
    tier: 1,
    kind: 'drill',
    unit: 'sessions',
    target: 8,
    xp: 150,
    x: 880,
    rule: all(ref('striking.jab', 'active'), ref('striking.cross', 'active')),
  }),
  node({
    id: 'striking.combo_1_2_3',
    title: '1-2-3 combination',
    description: 'Jab-cross-hook with rotation and no telegraph.',
    tier: 1,
    kind: 'drill',
    unit: 'sessions',
    target: 8,
    xp: 150,
    x: 1100,
    rule: all(ref('striking.combo_1_2', 'active'), ref('striking.hook', 'active')),
  }),

  // ── Tier 2: kicks ──────────────────────────────────────────────
  node({
    id: 'kicking.low_kick',
    title: 'Low kick',
    description: 'Outside and inside low kick, hitting with the shin, recovering the leg.',
    tier: 2,
    kind: 'drill',
    unit: 'sessions',
    target: 10,
    xp: 120,
    x: 0,
    rule: all(ref('base.footwork')),
  }),
  node({
    id: 'kicking.middle_kick',
    title: 'Middle kick',
    description: 'Roundhouse to the body, hip turnover, balance on one leg.',
    tier: 2,
    kind: 'drill',
    unit: 'sessions',
    target: 10,
    xp: 120,
    x: 220,
    rule: all(ref('kicking.low_kick', 'active')),
  }),
  node({
    id: 'kicking.high_kick',
    title: 'High kick',
    description: 'Head kick with full rotation, set up by the low kick.',
    tier: 2,
    kind: 'drill',
    unit: 'sessions',
    target: 10,
    xp: 120,
    x: 440,
    rule: all(ref('kicking.middle_kick', 'active')),
  }),
  node({
    id: 'kicking.check',
    title: 'Kick check',
    description: 'Checking low kicks without turning away, staying in range to counter.',
    tier: 2,
    kind: 'drill',
    unit: 'sessions',
    target: 8,
    xp: 120,
    x: 660,
    rule: all(ref('kicking.low_kick', 'active'), ref('base.footwork')),
  }),
  node({
    id: 'kicking.teep',
    title: 'Teep / front kick',
    description: 'Push kick to the body and leg, using it to control distance.',
    tier: 2,
    kind: 'drill',
    unit: 'sessions',
    target: 8,
    xp: 120,
    x: 880,
    rule: all(ref('kicking.check', 'active')),
  }),

  // ── Tier 3: clinch ─────────────────────────────────────────────
  node({
    id: 'clinch.collar_tie',
    title: 'Collar tie',
    description: 'Posting, snapping down, controlling posture with one hand.',
    tier: 3,
    kind: 'drill',
    unit: 'sessions',
    target: 8,
    xp: 120,
    x: 0,
    rule: all(ref('base.guard_hands')),
  }),
  node({
    id: 'clinch.thai_clinch',
    title: 'Thai clinch',
    description: 'Double collar tie, elbow position, keeping the opponent off balance.',
    tier: 3,
    kind: 'drill',
    unit: 'sessions',
    target: 10,
    xp: 150,
    x: 220,
    rule: all(ref('clinch.collar_tie', 'active')),
  }),
  node({
    id: 'clinch.knees',
    title: 'Knees from clinch',
    description: 'Straight and diagonal knees, pulling the opponent into them.',
    tier: 3,
    kind: 'drill',
    unit: 'sessions',
    target: 10,
    xp: 150,
    x: 440,
    rule: all(ref('clinch.thai_clinch', 'active')),
  }),
  node({
    id: 'clinch.off_balance',
    title: 'Off-balancing & trips',
    description: 'Hip position, foot sweeps and trips without losing the clinch.',
    tier: 3,
    kind: 'drill',
    unit: 'sessions',
    target: 8,
    xp: 150,
    x: 660,
    rule: all(ref('clinch.thai_clinch', 'active')),
  }),
  node({
    id: 'clinch.cage_clinch',
    title: 'Cage / wall clinch',
    description: 'Using the fence, wrist control, escaping the wall.',
    tier: 3,
    kind: 'drill',
    unit: 'sessions',
    target: 6,
    xp: 150,
    x: 880,
    rule: all(ref('clinch.off_balance', 'active')),
  }),

  // ── Tier 4: defence ────────────────────────────────────────────
  node({
    id: 'defense.head_movement',
    title: 'Head movement',
    description: 'Slips, rolls and level changes that keep you in range to counter.',
    tier: 4,
    kind: 'drill',
    unit: 'sessions',
    target: 10,
    xp: 120,
    x: 0,
    rule: all(ref('striking.jab', 'active'), ref('striking.cross', 'active')),
  }),
  node({
    id: 'defense.blocks_parries',
    title: 'Blocks & parries',
    description: 'Catching, parrying and blocking without closing your eyes.',
    tier: 4,
    kind: 'drill',
    unit: 'sessions',
    target: 8,
    xp: 120,
    x: 220,
    rule: all(ref('base.guard_hands')),
  }),
  node({
    id: 'defense.angles',
    title: 'Defensive angles & exits',
    description: 'Leaving at 45 degrees instead of straight back.',
    tier: 4,
    kind: 'drill',
    unit: 'sessions',
    target: 8,
    xp: 120,
    x: 440,
    rule: all(ref('base.footwork'), ref('defense.head_movement', 'active')),
  }),
  node({
    id: 'defense.counter_after_defense',
    title: 'Counter after defence',
    description: 'Slip-counter, check-counter, parry-counter as one habit.',
    tier: 4,
    kind: 'drill',
    unit: 'sessions',
    target: 8,
    xp: 150,
    x: 660,
    rule: all(ref('defense.head_movement', 'active'), ref('defense.blocks_parries', 'active')),
  }),
  node({
    id: 'defense.clinch_break',
    title: 'Clinch break & disengage',
    description: 'Breaking grips, framing off and resetting at range.',
    tier: 4,
    kind: 'drill',
    unit: 'sessions',
    target: 6,
    xp: 120,
    x: 880,
    rule: all(ref('clinch.thai_clinch', 'active')),
  }),

  // ── Tier 5: sparring ───────────────────────────────────────────
  node({
    id: 'sparring.standing_20',
    title: '20 rounds of standing sparring',
    description: 'Controlled rounds: touch contact, no ego, working the game plan.',
    tier: 5,
    kind: 'habit',
    unit: 'rounds',
    target: 20,
    xp: 300,
    x: 220,
    rule: all(ref('striking.combo_1_2_3'), ref('defense.angles', 'active')),
  }),
  node({
    id: 'sparring.clinch_10',
    title: '10 rounds of clinch sparring',
    description: 'Clinch-only rounds: posture, knees, off-balancing, escapes.',
    tier: 5,
    kind: 'habit',
    unit: 'rounds',
    target: 10,
    xp: 200,
    x: 660,
    rule: all(ref('clinch.knees', 'active'), ref('defense.clinch_break', 'active')),
  }),

  // ── Tier 6: capstone ───────────────────────────────────────────
  node({
    id: 'capstone.spar_30',
    title: '30 rounds of standing & clinch sparring',
    description: 'Season capstone: thirty logged rounds across striking and clinch.',
    tier: 6,
    kind: 'capstone',
    unit: 'binary',
    target: 1,
    xp: 800,
    x: 440,
    rule: all(ref('sparring.standing_20'), ref('sparring.clinch_10')),
  }),
];

function collectEdges(rule: UnlockRule | undefined, toNode: string, kind: 'prereq' | 'soft', out: SkillEdge[]): void {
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

export const COMBAT_EDGES: SkillEdge[] = dedupeEdges(
  COMBAT_NODES.flatMap((node) => {
    const edges: SkillEdge[] = [];
    collectEdges(node.unlockRule, node.id, 'prereq', edges);
    return edges;
  }),
);

export const COMBAT_NODE_MAP: ReadonlyMap<string, SkillNode> = new Map(
  COMBAT_NODES.map((node) => [node.id, node]),
);
