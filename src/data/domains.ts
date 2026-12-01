import type { Attribute, Domain, DomainAttributeWeight, Season } from '../core/types.ts';

export const ATTRIBUTES: Attribute[] = [
  { id: 'STR', name: 'Strength', description: 'Force, power, physical resilience.' },
  { id: 'CON', name: 'Conditioning', description: 'Cardio, recovery, sleep, ability to keep going.' },
  { id: 'DEX', name: 'Dexterity', description: 'Technique, precision, tooling fluency.' },
  { id: 'INT', name: 'Intellect', description: 'Programming, security, reading, problem solving.' },
  { id: 'WIS', name: 'Wisdom', description: 'Philosophy, reflection, judgement, synthesis.' },
  { id: 'CHA', name: 'Charisma', description: 'Writing, teaching, social connection.' },
];

export const DOMAINS: Domain[] = [
  {
    id: 'mma',
    name: 'MMA',
    kind: 'physical',
    ioRole: 'neutral',
    xpWeight: 1.2,
    dailyCapMin: 180,
    status: 'active',
    priority: 5,
    color: '#e5484d',
    sortOrder: 1,
  },
  {
    id: 'strength',
    name: 'Strength & conditioning',
    kind: 'physical',
    ioRole: 'neutral',
    xpWeight: 1.1,
    dailyCapMin: 90,
    status: 'active',
    priority: 4,
    color: '#f76b15',
    sortOrder: 2,
  },
  {
    id: 'cyber',
    name: 'Cybersecurity',
    kind: 'mental',
    ioRole: 'output',
    xpWeight: 1.1,
    dailyCapMin: 240,
    status: 'active',
    priority: 5,
    color: '#30a46c',
    sortOrder: 3,
  },
  {
    id: 'programming',
    name: 'Programming',
    kind: 'mental',
    ioRole: 'output',
    xpWeight: 1.0,
    dailyCapMin: 240,
    status: 'active',
    priority: 3,
    color: '#3e63dd',
    sortOrder: 4,
  },
  {
    id: 'reading',
    name: 'Reading',
    kind: 'mental',
    ioRole: 'input',
    xpWeight: 0.6,
    dailyCapMin: 120,
    status: 'active',
    priority: 3,
    color: '#8e4ec6',
    sortOrder: 5,
  },
  {
    id: 'philosophy',
    name: 'Philosophy',
    kind: 'mental',
    ioRole: 'input',
    xpWeight: 0.7,
    dailyCapMin: 90,
    status: 'active',
    priority: 2,
    color: '#ab4aba',
    sortOrder: 6,
  },
  {
    id: 'social',
    name: 'Social',
    kind: 'social',
    ioRole: 'neutral',
    xpWeight: 0.6,
    dailyCapMin: 180,
    status: 'active',
    priority: 3,
    color: '#12a594',
    sortOrder: 7,
  },
  {
    // The home for hobby trees that do not belong to a focus domain.
    id: 'craft',
    name: 'Craft & hobbies',
    kind: 'creative',
    ioRole: 'output',
    xpWeight: 0.9,
    dailyCapMin: 180,
    status: 'active',
    priority: 2,
    color: '#d6409f',
    sortOrder: 8,
  },
  {
    id: 'screen',
    name: 'Screen time',
    kind: 'meta',
    ioRole: 'neutral',
    xpWeight: 0,
    dailyCapMin: 1440,
    status: 'passive',
    priority: 1,
    color: '#6b7280',
    sortOrder: 9,
  },
];

/**
 * Attribute weights per domain. Every domain with xpWeight > 0 must sum to 1.0
 * (enforced in tests). The meta "screen" domain intentionally has no weights:
 * it is tracked for the time ledger, never for XP.
 */
export const DOMAIN_ATTRIBUTES: DomainAttributeWeight[] = [
  { domainId: 'mma', attributeId: 'STR', weight: 0.6 },
  { domainId: 'mma', attributeId: 'CON', weight: 0.25 },
  { domainId: 'mma', attributeId: 'DEX', weight: 0.15 },

  { domainId: 'strength', attributeId: 'STR', weight: 0.55 },
  { domainId: 'strength', attributeId: 'CON', weight: 0.35 },
  { domainId: 'strength', attributeId: 'DEX', weight: 0.1 },

  { domainId: 'cyber', attributeId: 'INT', weight: 0.6 },
  { domainId: 'cyber', attributeId: 'DEX', weight: 0.25 },
  { domainId: 'cyber', attributeId: 'WIS', weight: 0.15 },

  { domainId: 'programming', attributeId: 'INT', weight: 0.65 },
  { domainId: 'programming', attributeId: 'DEX', weight: 0.2 },
  { domainId: 'programming', attributeId: 'WIS', weight: 0.15 },

  { domainId: 'reading', attributeId: 'INT', weight: 0.7 },
  { domainId: 'reading', attributeId: 'WIS', weight: 0.3 },

  { domainId: 'philosophy', attributeId: 'WIS', weight: 0.6 },
  { domainId: 'philosophy', attributeId: 'CHA', weight: 0.25 },
  { domainId: 'philosophy', attributeId: 'INT', weight: 0.15 },

  { domainId: 'social', attributeId: 'CHA', weight: 0.7 },
  { domainId: 'social', attributeId: 'WIS', weight: 0.3 },

  { domainId: 'craft', attributeId: 'DEX', weight: 0.45 },
  { domainId: 'craft', attributeId: 'WIS', weight: 0.25 },
  { domainId: 'craft', attributeId: 'CHA', weight: 0.3 },
];

export const CURRENT_SEASON: Season = {
  id: 's1',
  name: 'Season 1 — Foundation',
  theme: 'Striking and clinch fundamentals, plus offensive security basics',
  startsOn: '2026-11-30',
  endsOn: '2027-02-21',
  status: 'active',
  focusDomains: ['mma', 'cyber'],
};

export const DOMAIN_MAP: ReadonlyMap<string, Domain> = new Map(DOMAINS.map((domain) => [domain.id, domain]));
