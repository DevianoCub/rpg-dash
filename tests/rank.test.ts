import test from 'node:test';
import assert from 'node:assert/strict';
import { overallRank, rankFromScore, rankFromXp, treeRank } from '../src/core/rank.ts';
import { totalXpForLevel } from '../src/core/level.ts';

test('rank thresholds are ordered and cover the whole 0..100 scale', () => {
  const thresholds = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 100];
  const labels = thresholds.map((score) => rankFromScore(score).tier);
  assert.deepEqual(labels, [
    'E3', 'E2', 'E1',
    'D3', 'D2', 'D1',
    'C3', 'C2', 'C1',
    'B3', 'B2', 'B1',
    'A3', 'A2', 'A1',
    'S3', 'S2', 'S1',
    'SS', 'SS',
  ]);
  assert.equal(rankFromScore(0).progress, 0);
  assert.equal(rankFromScore(5).progress, 0);
  assert.equal(rankFromScore(2.5).progress, 0.5);
  assert.equal(rankFromScore(100).progress, 1);
  assert.equal(rankFromScore(-50).tier, 'E3');
});

test('rankFromXp follows the attribute score curve, not raw XP', () => {
  assert.equal(rankFromXp(0).tier, 'E3');
  assert.equal(rankFromXp(1000).tier, 'D2');
  assert.equal(rankFromXp(4000).tier, 'C1');
  assert.equal(rankFromXp(9000).tier, 'A3');
  assert.equal(rankFromXp(25_000).tier, 'SS');
});

test('a couple of months of one focus area cannot reach the top rank', () => {
  // 120 sessions of 60 min at MMA weight 1.2 is roughly 8.6k XP.
  const mmaXp = 120 * 60 * 1.2;
  assert.notEqual(rankFromXp(mmaXp).tier, 'SS');
  assert.ok(rankFromXp(mmaXp).score < 90);
});

test('overall rank needs breadth and tree mastery', () => {
  const onlyOne = overallRank({
    attributeScores: { STR: 100, CON: 0, DEX: 0, INT: 0, WIS: 0, CHA: 0 },
    mastered: 0,
    totalNodes: 80,
  });
  assert.ok(onlyOne.score < 20, `one maxed attribute produced ${onlyOne.label}`);

  const broadButShallow = overallRank({
    attributeScores: { STR: 100, CON: 100, DEX: 100, INT: 100, WIS: 100, CHA: 100 },
    mastered: 0,
    totalNodes: 80,
  });
  assert.equal(broadButShallow.tier, 'A2');

  const complete = overallRank({
    attributeScores: { STR: 100, CON: 100, DEX: 100, INT: 100, WIS: 100, CHA: 100 },
    mastered: 80,
    totalNodes: 80,
  });
  assert.equal(complete.tier, 'SS');
});

test('tree rank blends mastery and partial progress', () => {
  assert.equal(treeRank({ mastered: 0, total: 10, completion: 0 }).tier, 'E3');
  assert.equal(treeRank({ mastered: 10, total: 10, completion: 1 }).tier, 'SS');

  const halfway = treeRank({ mastered: 0, total: 10, completion: 0.5 });
  assert.ok(halfway.score > 15 && halfway.score < 25, `unexpected halfway score ${halfway.score}`);
});

test('the level curve remains a multi-year climb to the top', () => {
  const level20 = totalXpForLevel(20);
  const level50 = totalXpForLevel(50);
  assert.ok(level20 > 30_000, `level 20 should take more than a month: ${level20}`);
  assert.ok(level50 > 300_000, `level 50 should take years: ${level50}`);
});
