import test from 'node:test';
import assert from 'node:assert/strict';
import { levelFromXp, MAX_LEVEL, titleForLevel, totalXpForLevel, xpToNext } from '../src/core/level.ts';

test('xpToNext follows the published curve', () => {
  assert.equal(xpToNext(1), 100);
  assert.equal(xpToNext(2), 250);
  assert.equal(xpToNext(5), 810);
  assert.equal(xpToNext(10), 2000);
  assert.equal(xpToNext(MAX_LEVEL), Number.POSITIVE_INFINITY);
});

test('cumulative XP is the sum of the steps', () => {
  let running = 0;
  for (let level = 1; level < 20; level++) {
    running += xpToNext(level);
    assert.equal(totalXpForLevel(level + 1), running);
  }
});

test('levelFromXp handles boundaries', () => {
  assert.deepEqual(
    [levelFromXp(0).level, levelFromXp(0).xpIntoLevel],
    [1, 0],
  );
  assert.equal(levelFromXp(99).level, 1);
  assert.equal(levelFromXp(100).level, 2);
  assert.equal(levelFromXp(349).level, 2);
  assert.equal(levelFromXp(350).level, 3);
});

test('levelFromXp progress stays inside 0..1', () => {
  for (const xp of [0, 1, 99, 100, 500, 5000, 100_000, 10_000_000]) {
    const info = levelFromXp(xp);
    assert.ok(info.progress >= 0 && info.progress <= 1);
    assert.ok(info.level >= 1 && info.level <= MAX_LEVEL);
  }
});

test('titles map to the expected bands', () => {
  assert.equal(titleForLevel(1), 'Novice');
  assert.equal(titleForLevel(4), 'Novice');
  assert.equal(titleForLevel(5), 'Apprentice');
  assert.equal(titleForLevel(10), 'Adept');
  assert.equal(titleForLevel(20), 'Veteran');
  assert.equal(titleForLevel(35), 'Elite');
  assert.equal(titleForLevel(50), 'Legend');
  assert.equal(titleForLevel(99), 'Legend');
});
