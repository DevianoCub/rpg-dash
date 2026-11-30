import type {
  AttributeId,
  Domain,
  EvidenceKind,
  Intensity,
  NodeKind,
  NodeStatus,
  NodeUnit,
  QuestScope,
  Season,
  SkillEdge,
  SkillNode,
  SkillTree,
  SourceKind,
  UnlockRule,
} from '../core/types.ts';

export interface AttributeView {
  id: AttributeId;
  name: string;
  score: number;
  xp: number;
}

export interface QuestView {
  id: string;
  title: string;
  detail?: string;
  domainId: string;
  domainName: string;
  domainColor: string;
  scope: QuestScope;
  xp: number;
  timeCost: number;
  difficulty: number;
  completed: boolean;
  keystone: boolean;
}

export interface ActivityView {
  id: string;
  startedAt: string;
  day: string;
  durationMin: number;
  domainId: string;
  domainName: string;
  domainColor: string;
  intensity: Intensity;
  note?: string;
  nodeIds?: string[];
  xp: number;
}

export interface DayView {
  day: string;
  xp: number;
  minutes: number;
}

export interface TreeNodeView {
  id: string;
  treeId: string;
  title: string;
  description?: string;
  tier: number;
  kind: NodeKind;
  unit: NodeUnit;
  target: number;
  xpReward: number;
  evidence: EvidenceKind;
  posX: number;
  posY: number;
  status: NodeStatus;
  value: number;
  unlockRule?: UnlockRule;
  customized: boolean;
}

export interface LedgerRowView {
  domainId: string;
  name: string;
  color: string;
  minutes: number;
  xp: number;
}

export interface RegretView {
  domainId: string;
  name: string;
  priority: number;
  daysSince: number;
  never: boolean;
}

export interface AnalyticsView {
  focusRatio: number;
  balance: number;
  consistency: number;
  inputOutput: number | null;
  timeLedger: LedgerRowView[];
  regrets: RegretView[];
  windowDays: number;
}

export interface CharacterView {
  totalXp: number;
  totalGold: number;
  level: number;
  title: string;
  xpIntoLevel: number;
  xpForNext: number;
  progress: number;
  attributes: AttributeView[];
  activityCount: number;
  questCount: number;
  activeDays: number;
}

export interface TreeSummary {
  mastered: number;
  active: number;
  available: number;
  locked: number;
}

export interface TreeView {
  id: string;
  domainId: string;
  name: string;
  description: string;
  version: number;
  nodes: TreeNodeView[];
  edges: SkillEdge[];
  summary: TreeSummary;
}

export interface SeasonReview {
  season: Season;
  day: string;
  start: string;
  end: string;
  daysElapsed: number;
  daysTotal: number;
  daysRemaining: number;
  level: number;
  title: string;
  totalXp: number;
  totalGold: number;
  sessions: number;
  minutes: number;
  activeDays: number;
  consistency: number;
  longestStreak: number;
  questsCompleted: number;
  questDays: number;
  domains: ReviewDomainView[];
  weeks: ReviewWeekView[];
  attributes: ReviewAttributeView[];
  trees: ReviewTreeView[];
  note: string;
}

export interface ReviewDomainView {
  domainId: string;
  name: string;
  color: string;
  xp: number;
  minutes: number;
  sessions: number;
  share: number;
}

export interface ReviewWeekView {
  weekStart: string;
  label: string;
  xp: number;
  minutes: number;
}

export interface ReviewAttributeView {
  id: AttributeId;
  name: string;
  start: number;
  end: number;
  delta: number;
}

export interface ReviewTreeView {
  treeId: string;
  name: string;
  domainId: string;
  color: string;
  mastered: number;
  total: number;
  progress: number;
}

export interface TreeExport {
  format: 'life-rpg-tree';
  version: number;
  exportedAt: string;
  tree: SkillTree;
  nodes: SkillNode[];
  edges: SkillEdge[];
}

export type TreeNodePatch = Partial<
  Omit<
    Pick<
      SkillNode,
      | 'title'
      | 'description'
      | 'target'
      | 'xpReward'
      | 'tier'
      | 'kind'
      | 'unit'
      | 'evidence'
      | 'unlockRule'
      | 'posX'
      | 'posY'
      | 'tags'
    >,
    'unlockRule'
  >
> & {
  unlockRule?: UnlockRule | null;
};

export interface AppState {
  day: string;
  today: string;
  character: CharacterView;
  season: Season;
  domains: Domain[];
  quests: {
    keystone: QuestView | null;
    extras: QuestView[];
  };
  activities: ActivityView[];
  days: DayView[];
  trees: TreeView[];
  analytics: AnalyticsView;
  nextUnlocks: Array<{
    id: string;
    title: string;
    tier: number;
    xpReward: number;
    treeId: string;
    treeName: string;
    domainId: string;
  }>;
}

export interface LogActivityInput {
  startedAt?: string;
  durationMin: number;
  domainId: string;
  intensity?: Intensity;
  note?: string;
  nodeIds?: string[];
  metrics?: Record<string, number | string | boolean>;
  source?: SourceKind;
  sourceRef?: string;
}

export interface ApiError {
  error: string;
}
