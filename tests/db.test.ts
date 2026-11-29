import test from 'node:test';
import assert from 'node:assert/strict';
import { applySchema, createSeededDatabase, openDatabase, seedReferenceData } from '../src/db/apply.ts';

function count(db: ReturnType<typeof createSeededDatabase>, table: string): number {
  const row = db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number } | undefined;
  return Number(row?.c ?? -1);
}

test('schema applies cleanly to an empty database', () => {
  const db = openDatabase(':memory:');
  applySchema(db);
  assert.equal(count(db, 'schema_migrations'), 1);
  assert.equal(count(db, 'domain'), 0);
  db.close();
});

test('seed populates reference data and is idempotent', () => {
  const db = createSeededDatabase();
  assert.equal(count(db, 'domain'), 8);
  assert.equal(count(db, 'attribute'), 6);
  assert.equal(count(db, 'domain_attribute'), 19);
  assert.equal(count(db, 'skill_tree'), 1);
  assert.equal(count(db, 'skill_node'), 29);
  assert.equal(count(db, 'quest_template'), 36);
  assert.equal(count(db, 'season'), 1);
  assert.equal(count(db, 'season_focus'), 2);
  assert.ok(count(db, 'skill_edge') > 0);

  seedReferenceData(db);
  assert.equal(count(db, 'domain'), 8);
  assert.equal(count(db, 'skill_node'), 29);
  db.close();
});

test('activity imports are idempotent by (source, source_ref)', () => {
  const db = createSeededDatabase();
  const insert = db.prepare(
    `INSERT INTO activity(id, started_at, day, duration_min, domain_id, source, source_ref, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  insert.run('a1', '2026-11-30T10:00:00+03:00', '2026-11-30', 60, 'mma', 'cli', 'ref-1', '2026-11-30T10:00:00Z');
  assert.throws(() =>
    insert.run('a2', '2026-11-30T11:00:00+03:00', '2026-11-30', 60, 'mma', 'cli', 'ref-1', '2026-11-30T11:00:00Z'),
  );
  assert.equal(count(db, 'activity'), 1);
  db.close();
});

test('foreign keys are enforced', () => {
  const db = createSeededDatabase();
  const insert = db.prepare(
    `INSERT INTO activity(id, started_at, day, duration_min, domain_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  assert.throws(
    () => insert.run('bad', '2026-11-30T10:00:00+03:00', '2026-11-30', 60, 'not-a-domain', '2026-11-30T10:00:00Z'),
    /FOREIGN KEY/i,
  );
  db.close();
});

test('xp ledger refuses a second award for the same entity', () => {
  const db = createSeededDatabase();
  const insert = db.prepare(
    `INSERT INTO xp_ledger(day, entity_type, entity_id, domain_id, xp, formula_version, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  insert.run('2026-11-30', 'activity', 'a1', 'mma', 100, 1, '2026-12-01T04:00:00Z');
  assert.throws(() =>
    insert.run('2026-11-30', 'activity', 'a1', 'mma', 100, 1, '2026-12-01T04:01:00Z'),
  );
  db.close();
});
