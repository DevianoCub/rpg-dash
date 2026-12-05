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
import type { RankInfo } from '../core/rank.ts';

export interface AttributeView {
  id: AttributeId;
  name: string;
  score: number;
  xp: number;
  rank: RankInfo;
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

export interface WeekTotalsView {
  xp: number;
  gold: number;
  minutes: number;
  sessions: number;
  activeDays: number;
  quests: number;
  questDays: number;
  screenMinutes: number;
  distractionMinutes: number;
}

export interface WeekDeltaView {
  xp: number;
  minutes: number;
  sessions: number;
  activeDays: number;
  quests: number;
  screenMinutes: number;
}

export interface WeeklyDayView {
  day: string;
  label: string;
  xp: number;
  minutes: number;
  sessions: number;
  quests: number;
  future: boolean;
  today: boolean;
}

export interface WeeklyDomainView {
  domainId: string;
  name: string;
  color: string;
  xp: number;
  minutes: number;
  sessions: number;
  previousXp: number;
  share: number;
}

export interface WeeklyReport {
  day: string;
  today: string;
  weekStart: string;
  weekEnd: string;
  label: string;
  isCurrent: boolean;
  elapsedDays: number;
  totals: WeekTotalsView;
  previous: WeekTotalsView;
  delta: WeekDeltaView;
  domains: WeeklyDomainView[];
  daily: WeeklyDayView[];
  bestDay: { day: string; label: string; xp: number; minutes: number } | null;
  focusRatio: number;
  balance: number;
  consistency: number;
  hasData: boolean;
  hasUsage: boolean;
}

export type CorrelationStrength = 'none' | 'weak' | 'moderate' | 'strong';
export type CorrelationDirection = 'positive' | 'negative' | 'none';

export interface CorrelationView {
  id: string;
  label: string;
  detail: string;
  r: number | null;
  n: number;
  strength: CorrelationStrength;
  direction: CorrelationDirection;
  available: boolean;
}

export interface WeekdayPatternView {
  day: string;
  label: string;
  occurrences: number;
  activeDays: number;
  sessions: number;
  avgXp: number;
  avgMinutes: number;
}

export interface TimeOfDayView {
  id: 'morning' | 'afternoon' | 'evening' | 'night';
  label: string;
  sessions: number;
  minutes: number;
  share: number;
}

export interface InsightsView {
  fromDay: string;
  toDay: string;
  windowDays: number;
  hasUsage: boolean;
  correlations: CorrelationView[];
  weekdays: WeekdayPatternView[];
  timeOfDay: TimeOfDayView[];
  observations: string[];
  inputMinutes: number;
  outputMinutes: number;
  inputOutput: number | null;
  screenMinutes: number;
  distractionMinutes: number;
  activeMinutes: number;
}

export interface CharacterView {
  totalXp: number;
  totalGold: number;
  level: number;
  title: string;
  rank: RankInfo;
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
  custom: boolean;
  nodes: TreeNodeView[];
  edges: SkillEdge[];
  summary: TreeSummary;
  rank: RankInfo;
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
  rank: RankInfo;
}

export interface UsageAppView {
  app: string;
  minutes: number;
  share: number;
  category: string;
}

export interface UsageDayView {
  day: string;
  minutes: number;
}

export interface UsageCategoryView {
  category: string;
  minutes: number;
  share: number;
}

export type SuggestionKind = 'project' | 'study' | 'practice' | 'recovery';

export interface SuggestionView {
  id: string;
  kind: SuggestionKind;
  title: string;
  description: string;
  domainId: string;
  domainName: string;
  domainColor: string;
  /** Suggested session length in minutes. */
  timeCost: number;
  difficulty: number;
  /** Why this showed up now. */
  reason: string;
  source: 'catalog' | 'node';
  nodeId?: string;
  treeId?: string;
  treeName?: string;
  score: number;
}

export interface UsageReport {
  fromDay: string;
  toDay: string;
  days: number;
  totalMinutes: number;
  dailyAverage: number;
  activeDays: number;
  apps: UsageAppView[];
  daily: UsageDayView[];
  categories: UsageCategoryView[];
  sources: string[];
}

export type InboxStatus = 'pending' | 'processed' | 'rejected' | 'duplicate';

export interface InboxEventView {
  id: string;
  receivedAt: string;
  source: string;
  sourceRef?: string;
  type: string;
  payload: unknown;
  status: string;
  error?: string;
  processedAt?: string;
}

export type ImportSourceId = 'wakatime' | 'github' | 'htb' | 'activitywatch';

export interface ImportSourceView {
  id: ImportSourceId;
  label: string;
  description: string;
  configured: boolean;
  requires: string[];
  defaultDays: number;
}

export interface ImportResultView {
  source: ImportSourceId;
  result: Record<string, number>;
  state: AppState;
}

export interface ApiTokenView {
  id: string;
  name: string;
  scopes: string;
  createdAt: string;
  lastUsedAt?: string;
  revokedAt?: string;
}

export interface CreatedApiTokenView extends ApiTokenView {
  /** Plaintext token. Returned once at creation, never stored. */
  token: string;
}

export interface AuthStatusView {
  required: boolean;
  authenticated: boolean;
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
  suggestions: SuggestionView[];
  usage: UsageReport;
  inboxPending: number;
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
