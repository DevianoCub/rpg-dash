import test from 'node:test';
import assert from 'node:assert/strict';
import { newActivity } from '../src/core/activity.ts';
import {
  activityXp,
  attributeScore,
  attributeSplit,
  closeDay,
  dayKey,
  FORMULA_VERSION,
} from '../src/core/xp.ts';
import { ATTRIBUTE_IDS, emptyAttributeXp } from '../src/core/types.ts';
import type { Condition } from '../src/core/types.ts';
import { CURRENT_SEASON, DOMAIN_ATTRIBUTES, DOMAIN_MAP } from '../src/data/domains.ts';

const mma = DOMAIN_MAP.get('mma');
const cyber = DOMAIN_MAP.get('cyber');
const reading = DOMAIN_MAP.get('reading');
const social = DOMAIN_MAP.get('social');
const screen = DOMAIN_MAP.get('screen');

if (!mma || !cyber || !reading || !social || !screen) throw new Error('seed data is incomplete');

test('dayKey uses the 04:00 cutoff', () => {
  assert.equal(dayKey('2026-11-30T03:30:00+03:00'), '2026-11-29');
  assert.equal(dayKey('2026-11-30T04:00:00+03:00'), '2026-11-30');
  assert.equal(dayKey('2026-11-30T23:59:00+03:00'), '2026-11-30');
  assert.equal(dayKey('2026-12-01T02:00:00-05:00'), '2026-11-30');
});

test('dayKey rejects timestamps without an offset', () => {
  assert.throws(() => dayKey('2026-11-30T10:00:00'), /Invalid ISO-8601/);
});

test('activityXp matches the worked example', () => {
  const activities = [
    newActivity({ id: 'a1', startedAt: '2026-11-30T10:00:00+03:00', durationMin: 60, domainId: 'mma', intensity: 'hard' }),
    newActivity({ id: 'a2', startedAt: '2026-11-30T12:00:00+03:00', durationMin: 45, domainId: 'cyber', intensity: 'normal' }),
    newActivity({ id: 'a3', startedAt: '2026-11-30T21:00:00+03:00', durationMin: 30, domainId: 'reading', intensity: 'light' }),
    newActivity({ id: 'a4', startedAt: '2026-11-30T19:00:00+03:00', durationMin: 20, domainId: 'social', intensity: 'normal' }),
  ];

  const expected = [100.8, 49.5, 11.52, 9.6];
  const domains = [mma, cyber, reading, social];

  activities.forEach((activity, index) => {
    const domain = domains[index];
    if (!domain) throw new Error('missing domain');
    const result = activityXp(activity, domain, CURRENT_SEASON);
    assert.equal(result.xp, expected[index], `${activity.domainId} XP`);
    assert.equal(result.breakdown.formulaVersion, FORMULA_VERSION);
  });
});

test('minutes above the daily cap are counted at 30%', () => {
  const activity = newActivity({ id: 'long', startedAt: '2026-11-30T10:00:00+03:00', durationMin: 300, domainId: 'mma' });
  const result = activityXp(activity, mma, CURRENT_SEASON);
  // 180 full + 120 * 0.3 = 216 effective minutes
  assert.equal(result.breakdown.effectiveMinutes, 216);
  assert.equal(result.xp, 259.2);
});

test('focus domains earn more than passive ones', () => {
  const activity = newActivity({ id: 'focus', startedAt: '2026-11-30T10:00:00+03:00', durationMin: 60, domainId: 'reading' });
  const inFocus = activityXp(activity, reading, { ...CURRENT_SEASON, focusDomains: ['reading'] });
  const outOfFocus = activityXp(activity, reading, CURRENT_SEASON);
  assert.ok(inFocus.xp > outOfFocus.xp);
  assert.equal(inFocus.xp, outOfFocus.xp / 0.8);
});

test('archived domains award nothing and passive domains award 60%', () => {
  const activity = newActivity({ id: 'status', startedAt: '2026-11-30T10:00:00+03:00', durationMin: 60, domainId: 'reading' });
  const passive = activityXp(activity, { ...reading, status: 'passive' }, CURRENT_SEASON);
  const archived = activityXp(activity, { ...reading, status: 'archived' }, CURRENT_SEASON);
  assert.equal(archived.xp, 0);
  assert.ok(passive.xp > 0);
  assert.equal(passive.xp, activityXp(activity, reading, CURRENT_SEASON).xp * 0.6);
});

test('screen time never awards XP', () => {
  const activity = newActivity({ id: 'screen', startedAt: '2026-11-30T10:00:00+03:00', durationMin: 120, domainId: 'screen' });
  assert.equal(activityXp(activity, screen, CURRENT_SEASON).xp, 0);
});

test('verified sources get a 15% bonus', () => {
  const manual = newActivity({ id: 'm', startedAt: '2026-11-30T10:00:00+03:00', durationMin: 60, domainId: 'mma' });
  const github = newActivity({
    id: 'g',
    startedAt: '2026-11-30T10:00:00+03:00',
    durationMin: 60,
    domainId: 'mma',
    source: 'github',
  });
  assert.equal(activityXp(manual, mma, CURRENT_SEASON).xp * 1.15, activityXp(github, mma, CURRENT_SEASON).xp);
});

test('an injury condition scales the domain down', () => {
  const activity = newActivity({ id: 'injured', startedAt: '2026-11-30T10:00:00+03:00', durationMin: 60, domainId: 'mma', intensity: 'hard' });
  const condition: Condition = {
    id: 'knee',
    kind: 'injury',
    area: 'knee',
    severity: 2,
    startedOn: '2026-11-25',
    endedOn: '2026-12-10',
    domainXpModifiers: { mma: 0.5 },
  };
  const healthy = activityXp(activity, mma, CURRENT_SEASON).xp;
  const injured = activityXp(activity, mma, CURRENT_SEASON, [condition]).xp;
  assert.equal(injured, healthy * 0.5);

  const outsideWindow = activityXp(
    newActivity({ id: 'later', startedAt: '2026-12-20T10:00:00+03:00', durationMin: 60, domainId: 'mma', intensity: 'hard' }),
    mma,
    CURRENT_SEASON,
    [condition],
  );
  assert.equal(outsideWindow.xp, healthy);
});

test('attributeSplit sums back to the domain XP', () => {
  const weights = DOMAIN_ATTRIBUTES.filter((weight) => weight.domainId === 'mma');
  const split = attributeSplit(123.45, weights);
  const sum = ATTRIBUTE_IDS.reduce((total, attributeId) => total + split[attributeId], 0);
  assert.ok(Math.abs(sum - 123.45) < 1e-9);
});

test('closeDay produces a ledger whose attributes sum to total XP', () => {
  const activities = [
    newActivity({ id: 'c1', startedAt: '2026-11-30T10:00:00+03:00', durationMin: 60, domainId: 'mma', intensity: 'hard' }),
    newActivity({ id: 'c2', startedAt: '2026-11-30T12:00:00+03:00', durationMin: 45, domainId: 'cyber' }),
    newActivity({ id: 'c3', startedAt: '2026-11-30T21:00:00+03:00', durationMin: 30, domainId: 'reading', intensity: 'light' }),
    newActivity({ id: 'c4', startedAt: '2026-11-30T19:00:00+03:00', durationMin: 20, domainId: 'social' }),
  ];

  const result = closeDay('2026-11-30', activities, {
    domains: DOMAIN_MAP,
    season: CURRENT_SEASON,
    domainAttributes: DOMAIN_ATTRIBUTES,
  });

  assert.equal(result.totalXp, 171.42);
  assert.equal(result.entries.length, 4);
  const attributeSum = ATTRIBUTE_IDS.reduce((total, attributeId) => total + result.attributeXp[attributeId], 0);
  assert.ok(Math.abs(attributeSum - result.totalXp) < 0.02, `attribute sum ${attributeSum} vs ${result.totalXp}`);
  assert.equal(result.minutesByDomain.mma, 60);
  assert.ok(result.totalGold > 0);
});

test('closeDay ignores activities from other days', () => {
  const activities = [
    newActivity({ id: 'd1', startedAt: '2026-11-30T10:00:00+03:00', durationMin: 60, domainId: 'mma' }),
    newActivity({ id: 'd2', startedAt: '2026-11-29T10:00:00+03:00', durationMin: 60, domainId: 'mma' }),
  ];
  const result = closeDay('2026-11-30', activities, {
    domains: DOMAIN_MAP,
    season: CURRENT_SEASON,
    domainAttributes: DOMAIN_ATTRIBUTES,
  });
  assert.equal(result.entries.length, 1);
  assert.equal(result.entries[0]?.entityId, 'd1');
});

test('attributeScore is bounded and monotonic', () => {
  assert.equal(attributeScore(0), 0);
  assert.equal(attributeScore(1000), 20);
  assert.equal(attributeScore(25_000), 100);
  assert.equal(attributeScore(100_000), 100);
  assert.ok(attributeScore(4000) > attributeScore(1000));
});

test('empty attribute helper is independent per call', () => {
  const first = emptyAttributeXp();
  const second = emptyAttributeXp();
  first.STR = 10;
  assert.equal(second.STR, 0);
});
