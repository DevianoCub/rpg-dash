import type {
  SuggestionView,
  UsageReport,
} from '../shared/api.ts';
import type { NodeStatus, SkillNode } from '../core/types.ts';
import type { SuggestionTemplate } from '../data/suggestions.ts';
import { SUGGESTION_TEMPLATES } from '../data/suggestions.ts';
import { DOMAIN_MAP } from '../data/domains.ts';

export interface NeglectSignal {
  domainId: string;
  daysSince: number;
  never: boolean;
}

export interface SuggestionInput {
  level: number;
  nodes: readonly SkillNode[];
  progress: ReadonlyMap<string, { status: NodeStatus; value: number }>;
  treeOfNode: ReadonlyMap<string, { treeId: string; treeName: string; domainId: string }>;
  /** Domains the current season is focused on. */
  focusDomains: readonly string[];
  usage?: UsageReport;
  neglect?: readonly NeglectSignal[];
  limit?: number;
}

interface Candidate {
  view: SuggestionView;
  score: number;
}

const DEFAULT_LIMIT = 6;
const MAX_PER_DOMAIN = 2;
const MAX_PER_TREE = 2;

/**
 * Builds a small, explainable board of "what next" suggestions.
 *
 * Candidates come from two places: curated project/study templates and nodes
 * that are already reachable in any tree (including user-built trees). Every
 * suggestion carries a reason so the board never feels like a random dice roll.
 */
export function buildSuggestions(input: SuggestionInput): SuggestionView[] {
  const limit = Math.min(12, Math.max(1, input.limit ?? DEFAULT_LIMIT));
  const nodeById = new Map(input.nodes.map((node) => [node.id, node]));
  const neglectByDomain = new Map((input.neglect ?? []).map((entry) => [entry.domainId, entry]));
  const focus = new Set(input.focusDomains);
  const usage = analyzeUsage(input.usage);

  const candidates: Candidate[] = [
    ...nodeCandidates(input, nodeById, neglectByDomain, focus),
    ...catalogCandidates(input, nodeById, neglectByDomain, focus, usage),
  ];

  candidates.sort((a, b) => b.score - a.score || a.view.title.localeCompare(b.view.title));

  const picked: SuggestionView[] = [];
  const perDomain = new Map<string, number>();
  const perTree = new Map<string, number>();

  for (const candidate of candidates) {
    const { view } = candidate;
    if (picked.some((entry) => entry.id === view.id)) continue;
    // A curated project and its tree node are two cards about the same step.
    if (view.nodeId && picked.some((entry) => entry.nodeId === view.nodeId)) continue;
    if ((perDomain.get(view.domainId) ?? 0) >= MAX_PER_DOMAIN) continue;
    if (view.treeId && (perTree.get(view.treeId) ?? 0) >= MAX_PER_TREE) continue;

    picked.push(view);
    perDomain.set(view.domainId, (perDomain.get(view.domainId) ?? 0) + 1);
    if (view.treeId) perTree.set(view.treeId, (perTree.get(view.treeId) ?? 0) + 1);
    if (picked.length >= limit) break;
  }

  return picked;
}

function nodeCandidates(
  input: SuggestionInput,
  nodeById: ReadonlyMap<string, SkillNode>,
  neglectByDomain: ReadonlyMap<string, NeglectSignal>,
  focus: ReadonlySet<string>,
): Candidate[] {
  const candidates: Candidate[] = [];

  for (const node of input.nodes) {
    const progress = input.progress.get(node.id);
    if (!progress) continue;
    // Only suggest things the user can act on now, or continue once started.
    if (progress.status !== 'available' && progress.status !== 'active') continue;
    if (progress.status === 'active' && progress.value >= node.target) continue;
    if (!nodeById.has(node.id)) continue;

    const tree = input.treeOfNode.get(node.id);
    if (!tree) continue;
    const domain = DOMAIN_MAP.get(tree.domainId);
    if (!domain) continue;

    const reasons: string[] = [
      progress.status === 'available' ? `Open node in ${tree.treeName}` : `Continue ${tree.treeName}`,
    ];
    let score = 54 + Math.min(18, node.tier * 3) + Math.min(10, node.xpReward / 20);
    if (progress.status === 'available') score += 12;

    const neglect = neglectByDomain.get(tree.domainId);
    if (neglect && neglect.daysSince >= 7) {
      score += Math.min(18, 8 + neglect.daysSince);
      reasons.push(neglect.never ? `${domain.name} never started` : `${domain.name} idle ${neglect.daysSince}d`);
    }
    if (focus.has(tree.domainId)) {
      score += 6;
      reasons.push('Season focus');
    }

    candidates.push({
      score,
      view: {
        id: `node:${node.id}`,
        kind: kindForNode(node),
        title: node.title,
        description: node.description ?? `A ${node.kind} in ${tree.treeName}. Target: ${node.target} ${node.unit}.`,
        domainId: tree.domainId,
        domainName: domain.name,
        domainColor: domain.color,
        timeCost: Math.min(120, Math.max(15, Math.round(minutesPerUnit(node.unit)))),
        difficulty: Math.min(3, Math.max(1, Math.ceil(node.tier / 2))) as 1 | 2 | 3,
        reason: reasons.slice(0, 2).join(' · '),
        source: 'node',
        nodeId: node.id,
        treeId: tree.treeId,
        treeName: tree.treeName,
        score: round1(score),
      },
    });
  }

  return candidates;
}

function catalogCandidates(
  input: SuggestionInput,
  nodeById: ReadonlyMap<string, SkillNode>,
  neglectByDomain: ReadonlyMap<string, NeglectSignal>,
  focus: ReadonlySet<string>,
  usage: UsageAnalysis,
): Candidate[] {
  const candidates: Candidate[] = [];

  for (const template of SUGGESTION_TEMPLATES) {
    if (template.minLevel > input.level) continue;

    const node = template.nodeId ? nodeById.get(template.nodeId) : undefined;
    const progress = node ? input.progress.get(node.id) : undefined;
    if (progress?.status === 'mastered') continue;

    const domain = DOMAIN_MAP.get(template.domainId);
    if (!domain) continue;

    const reasons: string[] = [];
    let score = 26 + template.difficulty * 5;

    if (progress?.status === 'available') {
      score += 12;
      reasons.push(`Unlocks ${node?.title ?? 'a tree node'}`);
    } else if (progress?.status === 'active') {
      score += 8;
      reasons.push(`Advances ${node?.title ?? 'a tree node'}`);
    }

    if (focus.has(template.domainId)) {
      score += 8;
      reasons.push('Season focus');
    }

    const neglect = neglectByDomain.get(template.domainId);
    if (neglect && neglect.daysSince >= 7) {
      score += Math.min(20, 10 + neglect.daysSince);
      reasons.push(neglect.never ? `${domain.name} never started` : `${domain.name} idle ${neglect.daysSince}d`);
    }

    // Usage-aware nudges: heavy distracting screen time makes a short,
    // offline or recovery-oriented suggestion more valuable.
    const isRecovery = template.kind === 'recovery' || template.tags.includes('recovery');
    const isAntiScroll = template.tags.includes('anti-scroll') || template.tags.includes('focus');
    if (usage.distractionHeavy) {
      if (isAntiScroll) {
        score += 18;
        reasons.push(`Screen time heavy on ${usage.topDistraction ?? 'distractions'}`);
      } else if (isRecovery) {
        score += 10;
        reasons.push('Balance heavy screen time');
      }
    }
    if (usage.focusHour > 8 && isRecovery) {
      score += 8;
      reasons.push('Long screen days lately');
    }

    candidates.push({
      score,
      view: {
        id: `catalog:${template.id}`,
        kind: template.kind,
        title: template.title,
        description: template.description,
        domainId: template.domainId,
        domainName: domain.name,
        domainColor: domain.color,
        timeCost: template.timeCost,
        difficulty: template.difficulty,
        reason: reasons.length > 0 ? reasons.slice(0, 2).join(' · ') : fallbackReason(template, input.level),
        source: 'catalog',
        ...(node ? { nodeId: node.id } : {}),
        score: round1(score),
      },
    });
  }

  return candidates;
}

interface UsageAnalysis {
  distractionHeavy: boolean;
  topDistraction?: string;
  focusHour: number;
}

function analyzeUsage(usage: UsageReport | undefined): UsageAnalysis {
  if (!usage || usage.totalMinutes <= 0) return { distractionHeavy: false, focusHour: 0 };

  const share = new Map(usage.categories.map((entry) => [entry.category, entry.share]));
  const distraction =
    (share.get('social') ?? 0) + (share.get('video') ?? 0) + (share.get('games') ?? 0);
  const productive =
    (share.get('coding') ?? 0) +
    (share.get('learning') ?? 0) +
    (share.get('terminal') ?? 0) +
    (share.get('office') ?? 0);

  const topDistraction = usage.apps.find(
    (app) => app.category === 'social' || app.category === 'video' || app.category === 'games',
  )?.app;

  return {
    distractionHeavy: distraction >= 0.25 && distraction > productive,
    ...(topDistraction ? { topDistraction } : {}),
    focusHour: usage.activeDays > 0 ? usage.totalMinutes / usage.activeDays / 60 : 0,
  };
}

function fallbackReason(template: SuggestionTemplate, level: number): string {
  if (template.kind === 'project') return 'A concrete project to ship';
  if (template.kind === 'recovery') return 'Protect the engine, not just the output';
  if (template.minLevel > 1) return `Fits a level ${level} campaign`;
  return 'A small, useful next step';
}

function kindForNode(node: SkillNode): SuggestionView['kind'] {
  switch (node.kind) {
    case 'capstone':
    case 'milestone':
      return 'project';
    case 'knowledge':
      return 'study';
    case 'habit':
    case 'drill':
    default:
      return 'practice';
  }
}

/** A reasonable single-session length for a node's unit. */
function minutesPerUnit(unit: SkillNode['unit']): number {
  switch (unit) {
    case 'minutes':
      return 30;
    case 'reps':
    case 'rounds':
      return 20;
    case 'pages':
      return 35;
    case 'binary':
      return 60;
    case 'percent':
      return 45;
    case 'sessions':
    default:
      return 45;
  }
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}
