import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateUnlock, unlockProgress, type UnlockContext } from '../src/core/unlock.ts';
import type { UnlockRule } from '../src/core/types.ts';

function context(overrides: Partial<UnlockContext> = {}): UnlockContext {
  return {
    nodeStatus: () => 'locked',
    attributeScore: () => 0,
    domainMinutes: () => 0,
    achievements: new Set<string>(),
    ...overrides,
  };
}

test('an empty rule is always unlocked', () => {
  assert.equal(evaluateUnlock(undefined, context()), true);
  assert.equal(evaluateUnlock({ all: [] }, context()), true);
  assert.equal(evaluateUnlock({ any: [] }, context()), false);
});

test('node rules compare status ranks', () => {
  const rule: UnlockRule = { node: 'a', status: 'active' };
  assert.equal(evaluateUnlock(rule, context({ nodeStatus: () => 'available' })), false);
  assert.equal(evaluateUnlock(rule, context({ nodeStatus: () => 'active' })), true);
  assert.equal(evaluateUnlock(rule, context({ nodeStatus: () => 'mastered' })), true);
  assert.equal(evaluateUnlock(rule, context({ nodeStatus: () => 'archived' })), false);
});

test('node rules default to mastered', () => {
  const rule: UnlockRule = { node: 'a' };
  assert.equal(evaluateUnlock(rule, context({ nodeStatus: () => 'active' })), false);
  assert.equal(evaluateUnlock(rule, context({ nodeStatus: () => 'mastered' })), true);
});

test('all and any compose', () => {
  const rule: UnlockRule = {
    all: [
      { attr: 'STR', min: 20 },
      { any: [{ domainMinutes: { domain: 'mma', total: 100 } }, { achievement: 'first_fight' }] },
    ],
  };
  assert.equal(evaluateUnlock(rule, context({ attributeScore: () => 10 })), false);
  assert.equal(evaluateUnlock(rule, context({ attributeScore: () => 30 })), false);
  assert.equal(
    evaluateUnlock(rule, context({ attributeScore: () => 30, domainMinutes: () => 120 })),
    true,
  );
  assert.equal(
    evaluateUnlock(rule, context({ attributeScore: () => 30, achievements: new Set(['first_fight']) })),
    true,
  );
});

test('unlockProgress reports partial completion', () => {
  assert.equal(unlockProgress(undefined, context()), 1);
  assert.equal(unlockProgress({ attr: 'STR', min: 40 }, context({ attributeScore: () => 20 })), 0.5);
  assert.equal(unlockProgress({ attr: 'STR', min: 40 }, context({ attributeScore: () => 80 })), 1);
  assert.equal(
    unlockProgress({ node: 'a' }, context({ nodeStatus: () => 'active' })),
    2 / 3,
  );
  assert.equal(
    unlockProgress({ domainMinutes: { domain: 'mma', total: 100 } }, context({ domainMinutes: () => 25 })),
    0.25,
  );
  assert.equal(
    unlockProgress({ all: [{ attr: 'STR', min: 10 }, { attr: 'DEX', min: 10 }] }, context({ attributeScore: () => 5 })),
    0.5,
  );
  assert.equal(
    unlockProgress({ any: [{ attr: 'STR', min: 10 }, { attr: 'DEX', min: 10 }] }, context({ attributeScore: (id) => (id === 'DEX' ? 10 : 0) })),
    1,
  );
});

test('achievement progress is binary', () => {
  const rule: UnlockRule = { achievement: 'first_fight' };
  assert.equal(unlockProgress(rule, context()), 0);
  assert.equal(unlockProgress(rule, context({ achievements: new Set(['first_fight']) })), 1);
});
