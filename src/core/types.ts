/**
 * Core domain types. These are shared by the engine, the database layer,
 * the API and the UI. Nothing here imports anything else, so it is safe to
 * use from tests and from the browser bundle.
 */

export const ATTRIBUTE_IDS = ['STR', 'CON', 'DEX', 'INT', 'WIS', 'CHA'] as const;
export type AttributeId = (typeof ATTRIBUTE_IDS)[number];

export const ATTRIBUTE_NAMES: Record<AttributeId, string> = {
  STR: 'Strength',
  CON: 'Conditioning',
  DEX: 'Dexterity',
  INT: 'Intellect',
  WIS: 'Wisdom',
  CHA: 'Charisma',
};

export type DomainKind = 'physical' | 'mental' | 'creative' | 'social' | 'meta';
export type DomainStatus = 'active' | 'passive' | 'archived';
export type IORole = 'input' | 'output' | 'neutral';

export type Intensity = 'recovery' | 'light' | 'normal' | 'hard' | 'max';

export type SourceKind =
  | 'manual'
  | 'cli'
  | 'github'
  | 'wakatime'
  | 'activitywatch'
  | 'htb'
  | 'health'
  | 'telegram'
  | 'import';

export type NodeKind = 'habit' | 'drill' | 'knowledge' | 'milestone' | 'capstone';
export type NodeUnit = 'sessions' | 'minutes' | 'reps' | 'pages' | 'percent' | 'rounds' | 'binary';
export type NodeStatus = 'locked' | 'available' | 'active' | 'mastered' | 'archived';
export type EvidenceKind = 'manual' | 'github' | 'htb' | 'wakatime' | 'test';

export type QuestScope = 'daily' | 'weekly' | 'monthly' | 'season';
export type ConditionKind = 'injury' | 'illness' | 'deload' | 'travel';

export interface Attribute {
  id: AttributeId;
  name: string;
  description: string;
}

export interface Domain {
  id: string;
  name: string;
  kind: DomainKind;
  ioRole: IORole;
  /** How "dense" an hour in this domain is. Deliberate practice 1.0-1.2, passive consumption 0.6. */
  xpWeight: number;
  /** Minutes at full rate per day; anything above is counted at OVER_CAP_MULT. */
  dailyCapMin: number;
  status: DomainStatus;
  /** 1..5, set by the user. Drives quest weighting and regret flags. */
  priority: number;
  color: string;
  sortOrder: number;
}

export interface DomainAttributeWeight {
  domainId: string;
  attributeId: AttributeId;
  /** Weights of a domain must sum to 1.0. */
  weight: number;
}

export interface Activity {
  id: string;
  /** ISO-8601 with an explicit offset, e.g. 2026-11-30T19:30:00+03:00 */
  startedAt: string;
  /** Local day key, computed with the 04:00 cutoff. Stored, not generated. */
  day: string;
  durationMin: number;
  domainId: string;
  subdomain?: string;
  intensity: Intensity;
  source: SourceKind;
  /** Stable id from the source system, used for idempotent imports. */
  sourceRef?: string;
  verified: boolean;
  note?: string;
  metrics?: Record<string, number | string | boolean>;
  /** Skill nodes this activity contributes to. Optional: logging never requires it. */
  nodeIds?: string[];
  formulaVersion: number;
}

export interface Season {
  id: string;
  name: string;
  theme: string;
  startsOn: string;
  endsOn: string;
  status: 'planned' | 'active' | 'closed';
  /** 2-3 domains that get full XP and keystone quests. */
  focusDomains: string[];
}

export interface Condition {
  id: string;
  kind: ConditionKind;
  area?: string;
  severity: 1 | 2 | 3;
  startedOn: string;
  endedOn?: string;
  /** Per-domain XP multiplier, e.g. { mma: 0.5 } for a knee injury. */
  domainXpModifiers?: Record<string, number>;
  affectedAttributes?: AttributeId[];
  note?: string;
}

export interface SkillTree {
  id: string;
  domainId: string;
  name: string;
  description: string;
  version: number;
}

/**
 * Small JSON DSL for node availability. Deliberately limited to four leaf
 * predicates so it stays auditable and easy to render as a progress bar.
 */
export type UnlockRule =
  | { all: UnlockRule[] }
  | { any: UnlockRule[] }
  | { node: string; status?: NodeStatus }
  | { attr: AttributeId; min: number }
  | { domainMinutes: { domain: string; total: number } }
  | { achievement: string };

export interface SkillNode {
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
  unlockRule?: UnlockRule;
  posX: number;
  posY: number;
  tags?: string[];
}

export interface SkillEdge {
  fromNode: string;
  toNode: string;
  kind: 'prereq' | 'soft';
}

export interface NodeProgress {
  nodeId: string;
  status: NodeStatus;
  value: number;
  startedAt?: string;
  masteredAt?: string;
  evidence?: Record<string, unknown>;
}

export interface QuestTemplate {
  id: string;
  domainId: string;
  nodeId?: string;
  title: string;
  detail?: string;
  scope: QuestScope;
  /** Estimated minutes. */
  timeCost: number;
  xpBase: number;
  difficulty: 1 | 2 | 3;
  minLevel: number;
  cooldownDays: number;
  requires?: string[];
  weight: number;
  active: boolean;
}

export interface Quest {
  id: string;
  templateId: string;
  seasonId?: string;
  title: string;
  detail?: string;
  scope: QuestScope;
  domainId: string;
  xpReward: number;
  goldReward: number;
  dueAt: string;
  status: 'open' | 'done' | 'skipped' | 'expired';
  rerolledFrom?: string;
  completedAt?: string;
  createdAt: string;
}

export interface XpBreakdown {
  effectiveMinutes: number;
  intensity: number;
  domainWeight: number;
  source: number;
  focus: number;
  status: number;
  condition: number;
  formulaVersion: number;
}

export interface LedgerEntry {
  day: string;
  entityType: 'activity' | 'quest' | 'achievement' | 'metric';
  entityId: string;
  domainId: string;
  xp: number;
  gold: number;
  breakdown: XpBreakdown;
  formulaVersion: number;
}

export interface AttributeXp {
  STR: number;
  CON: number;
  DEX: number;
  INT: number;
  WIS: number;
  CHA: number;
}

export interface DayCloseResult {
  day: string;
  totalXp: number;
  totalGold: number;
  entries: LedgerEntry[];
  attributeXp: AttributeXp;
  minutesByDomain: Record<string, number>;
}

export function emptyAttributeXp(): AttributeXp {
  return { STR: 0, CON: 0, DEX: 0, INT: 0, WIS: 0, CHA: 0 };
}

export function isAttributeId(value: string): value is AttributeId {
  return (ATTRIBUTE_IDS as readonly string[]).includes(value);
}
