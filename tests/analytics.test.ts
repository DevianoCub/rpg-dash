import test from 'node:test';
import assert from 'node:assert/strict';
import {
  balanceIndex,
  consistency,
  focusRatio,
  inputOutputRatio,
  pearson,
  regretFlags,
  spearman,
} from '../src/core/analytics.ts';
import { DOMAINS, DOMAIN_MAP } from '../src/data/domains.ts';

test('balanceIndex is 0 for one domain and 1 for an even split', () => {
  assert.equal(balanceIndex({}), 0);
  assert.equal(balanceIndex({ mma: 100 }), 0);
  assert.equal(balanceIndex({ mma: 100, cyber: 100 }), 1);
  const mixed = balanceIndex({ mma: 100, cyber: 50 });
  assert.ok(mixed > 0 && mixed < 1);
});

test('focusRatio measures time inside the season focus', () => {
  assert.equal(focusRatio({ mma: 60, cyber: 60, reading: 0 }, ['mma', 'cyber']), 1);
  assert.equal(focusRatio({ mma: 30, reading: 30 }, ['mma']), 0.5);
  assert.equal(focusRatio({}, ['mma']), 0);
});

test('consistency is clamped', () => {
  assert.equal(consistency(7, 28), 0.25);
  assert.equal(consistency(30, 28), 1);
  assert.equal(consistency(0, 0), 0);
});

test('regretFlags surfaces high-priority domains left idle', () => {
  const flags = regretFlags(
    DOMAINS,
    { mma: '2026-11-29', cyber: '2026-10-01' },
    '2026-11-30',
    30,
    4,
  );
  const ids = flags.map((flag) => flag.domainId);
  assert.ok(ids.includes('cyber'));
  assert.ok(ids.includes('strength'));
  assert.ok(!ids.includes('mma'));
  assert.ok(!ids.includes('reading'));
});

test('regretFlags marks never-logged domains', () => {
  const flags = regretFlags(DOMAINS, {}, '2026-11-30', 30, 5);
  assert.ok(flags.length > 0);
  assert.ok(flags.every((flag) => flag.never));
});

test('inputOutputRatio uses domain roles', () => {
  const ratio = inputOutputRatio({ reading: 60, programming: 120 }, DOMAIN_MAP);
  assert.equal(ratio, 0.5);
  assert.equal(inputOutputRatio({ programming: 60 }, DOMAIN_MAP), 0);
  assert.equal(inputOutputRatio({ reading: 60 }, DOMAIN_MAP), Number.POSITIVE_INFINITY);
  assert.equal(inputOutputRatio({}, DOMAIN_MAP), null);
});

test('spearman detects perfect and inverse monotonic relationships', () => {
  assert.equal(spearman([1, 2, 3, 4], [10, 20, 30, 40]), 1);
  assert.equal(spearman([1, 2, 3, 4], [40, 30, 20, 10]), -1);
  assert.equal(spearman([1, 2], [1, 2]), null);
  assert.equal(spearman([1, 1, 1], [1, 2, 3]), null);
});

test('pearson handles ties and flat series', () => {
  assert.equal(pearson([1, 2, 3], [2, 4, 6]), 1);
  assert.equal(pearson([1, 2, 3], [1, 1, 1]), null);
});
