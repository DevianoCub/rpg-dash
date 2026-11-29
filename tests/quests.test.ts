import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDailyQuests,
  daysBetween,
  mulberry32,
  neglectScore,
  pickKeystone,
  questWeight,
  rerollDaily,
  seededRng,
  type QuestContext,
} from '../src/core/quests.ts';
import type { Domain, QuestTemplate } from '../src/core/types.ts';
import { CURRENT_SEASON, DOMAIN_MAP } from '../src/data/domains.ts';
import { QUEST_TEMPLATES } from '../src/data/quests.ts';

function context(overrides: Partial<QuestContext> = {}): QuestContext {
  return {
    day: '2026-11-30',
    level: 10,
    season: CURRENT_SEASON,
    domains: DOMAIN_MAP,
    lastActivityDay: {},
    sessionsLast7d: {},
    completedTemplateIds: new Set(),
    ...overrides,
  };
}

const mma = DOMAIN_MAP.get('mma');
if (!mma) throw new Error('missing mma domain');

test('seeded rng is deterministic', () => {
  const first = seededRng('2026-11-30', 'daily');
  const second = seededRng('2026-11-30', 'daily');
  assert.equal(first(), second());
  assert.equal(mulberry32(42)(), mulberry32(42)());
  assert.notEqual(mulberry32(42)(), mulberry32(43)());
});

test('daysBetween and neglectScore behave', () => {
  assert.equal(daysBetween('2026-11-01', '2026-11-30'), 29);
  assert.equal(daysBetween('2026-11-30', '2026-11-30'), 0);
  assert.equal(neglectScore(undefined, '2026-11-30'), 1.15);
  assert.equal(neglectScore('2026-11-30', '2026-11-30'), 0.15);
  assert.equal(neglectScore('2026-11-01', '2026-11-30'), 1.15);
});

test('questWeight respects status, level, cooldown and focus', () => {
  const template = QUEST_TEMPLATES.find((entry) => entry.id === 'cyber.portswigger_30');
  if (!template) throw new Error('missing template');

  assert.ok(questWeight(template, context()) > 0);

  const archived = new Map(DOMAIN_MAP);
  archived.set('cyber', { ...(DOMAIN_MAP.get('cyber') as Domain), status: 'archived' });
  assert.equal(questWeight(template, context({ domains: archived })), 0);

  assert.equal(questWeight(template, context({ level: 0 })), 0);
  assert.equal(questWeight(template, context({ completedTemplateIds: new Set([template.id]) })), 0);

  const focused = questWeight(template, context());
  const unfocused = questWeight(template, { ...context(), season: { ...CURRENT_SEASON, focusDomains: ['mma'] } });
  assert.ok(focused > unfocused);
});

test('keystone comes from the most neglected focus domain', () => {
  const keystone = pickKeystone(QUEST_TEMPLATES, context({
    lastActivityDay: { mma: '2026-11-30', cyber: '2026-11-01' },
    sessionsLast7d: { mma: 5, cyber: 0 },
  }));
  assert.ok(keystone);
  assert.equal(keystone?.domainId, 'cyber');
});

test('daily quests are stable for the same day and exclude the keystone', () => {
  const first = buildDailyQuests(QUEST_TEMPLATES, context({ lastActivityDay: { mma: '2026-11-29', cyber: '2026-11-20' } }));
  const second = buildDailyQuests(QUEST_TEMPLATES, context({ lastActivityDay: { mma: '2026-11-29', cyber: '2026-11-20' } }));

  assert.deepEqual(
    [first.keystone?.template.id, ...first.extras.map((entry) => entry.id)],
    [second.keystone?.template.id, ...second.extras.map((entry) => entry.id)],
  );
  assert.equal(first.extras.length, 2);
  assert.ok(first.keystone);
  assert.ok(first.extras.every((entry) => entry.id !== first.keystone?.template.id));
});

test('daily quests never repeat templates', () => {
  const quests = buildDailyQuests(QUEST_TEMPLATES, context(), 3);
  const ids = [quests.keystone?.template.id, ...quests.extras.map((entry) => entry.id)].filter(Boolean);
  assert.equal(new Set(ids).size, ids.length);
});

test('reroll returns a template outside the excluded set', () => {
  const excluded = new Set(QUEST_TEMPLATES.filter((entry) => entry.scope === 'daily').slice(0, -1).map((entry) => entry.id));
  const [rerolled] = rerollDaily(QUEST_TEMPLATES, context(), excluded, 1);
  assert.ok(rerolled);
  assert.equal(excluded.has(rerolled.id), false);
});

test('templates with a high minLevel are filtered out', () => {
  const template: QuestTemplate = {
    id: 'test.high_level',
    domainId: 'mma',
    title: 'Impossible',
    scope: 'daily',
    timeCost: 10,
    xpBase: 10,
    difficulty: 1,
    minLevel: 50,
    cooldownDays: 0,
    weight: 1,
    active: true,
  };
  assert.equal(questWeight(template, context({ level: 10 })), 0);
  assert.ok(questWeight(template, context({ level: 50 })) > 0);
});
