import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Activity, Intensity, QuestScope, SourceKind } from '../core/types.ts';
import { applySchema, seedReferenceData } from './apply.ts';

export interface QuestCompletion {
  id: string;
  templateId: string;
  day: string;
  domainId: string;
  title: string;
  xp: number;
  gold: number;
  completedAt: string;
}

export interface InsertActivityResult {
  activity: Activity;
  duplicate: boolean;
}

export function openStore(path: string): DatabaseSync {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA journal_mode = WAL');
  applySchema(db);
  seedReferenceData(db);
  return db;
}

export function listActivities(db: DatabaseSync): Activity[] {
  const rows = db.prepare('SELECT * FROM activity ORDER BY started_at ASC').all() as Array<Record<string, unknown>>;
  return rows.map(rowToActivity);
}

export function getActivity(db: DatabaseSync, id: string): Activity | undefined {
  const row = db.prepare('SELECT * FROM activity WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  return row ? rowToActivity(row) : undefined;
}

export function insertActivity(db: DatabaseSync, activity: Activity): InsertActivityResult {
  const statement = db.prepare(
    `INSERT INTO activity(
       id, started_at, day, duration_min, domain_id, subdomain, intensity, source,
       source_ref, verified, note, metrics, node_ids, formula_version, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  try {
    statement.run(
      activity.id,
      activity.startedAt,
      activity.day,
      activity.durationMin,
      activity.domainId,
      activity.subdomain ?? null,
      activity.intensity,
      activity.source,
      activity.sourceRef ?? null,
      activity.verified ? 1 : 0,
      activity.note ?? null,
      activity.metrics ? JSON.stringify(activity.metrics) : null,
      activity.nodeIds ? JSON.stringify(activity.nodeIds) : null,
      activity.formulaVersion,
      new Date().toISOString(),
    );
    return { activity, duplicate: false };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    if (!activity.sourceRef) throw error;
    const existing = db
      .prepare('SELECT * FROM activity WHERE source = ? AND source_ref = ?')
      .get(activity.source, activity.sourceRef) as Record<string, unknown> | undefined;
    if (!existing) throw error;
    return { activity: rowToActivity(existing), duplicate: true };
  }
}

export function deleteActivity(db: DatabaseSync, id: string): boolean {
  const result = db.prepare('DELETE FROM activity WHERE id = ?').run(id);
  return Number(result.changes) > 0;
}

export function listQuestCompletions(db: DatabaseSync, day: string): QuestCompletion[] {
  const rows = db
    .prepare(
      `SELECT id, template_id, due_at AS day, domain_id, title, xp_reward AS xp, gold_reward AS gold, completed_at
       FROM quest WHERE status = 'done' AND due_at = ?`,
    )
    .all(day) as Array<Record<string, unknown>>;

  return rows.map((row) => ({
    id: String(row.id),
    templateId: String(row.template_id),
    day: String(row.day),
    domainId: String(row.domain_id),
    title: String(row.title),
    xp: Number(row.xp),
    gold: Number(row.gold),
    completedAt: String(row.completed_at),
  }));
}

export function listAllQuestCompletions(db: DatabaseSync): QuestCompletion[] {
  const rows = db
    .prepare(
      `SELECT id, template_id, due_at AS day, domain_id, title, xp_reward AS xp, gold_reward AS gold, completed_at
       FROM quest WHERE status = 'done' ORDER BY due_at ASC`,
    )
    .all() as Array<Record<string, unknown>>;

  return rows.map((row) => ({
    id: String(row.id),
    templateId: String(row.template_id),
    day: String(row.day),
    domainId: String(row.domain_id),
    title: String(row.title),
    xp: Number(row.xp),
    gold: Number(row.gold),
    completedAt: String(row.completed_at),
  }));
}

export function completeQuest(
  db: DatabaseSync,
  input: {
    templateId: string;
    day: string;
    title: string;
    scope: QuestScope;
    domainId: string;
    xp: number;
    gold: number;
    seasonId?: string;
  },
): void {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO quest(id, template_id, season_id, title, scope, domain_id, xp_reward, gold_reward, due_at, status, completed_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'done', ?, ?)
     ON CONFLICT(id) DO NOTHING`,
  ).run(
    `${input.day}:${input.templateId}`,
    input.templateId,
    input.seasonId ?? null,
    input.title,
    input.scope,
    input.domainId,
    input.xp,
    input.gold,
    input.day,
    now,
    now,
  );
}

export function uncompleteQuest(db: DatabaseSync, day: string, templateId: string): boolean {
  const result = db.prepare('DELETE FROM quest WHERE id = ?').run(`${day}:${templateId}`);
  return Number(result.changes) > 0;
}

export function getSetting(db: DatabaseSync, key: string): string | undefined {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
  return row?.value;
}

export function setSetting(db: DatabaseSync, key: string, value: string): void {
  db.prepare(
    'INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  ).run(key, value);
}

export function insertInboxEvent(
  db: DatabaseSync,
  input: { source: string; sourceRef?: string; type: string; payload: unknown; error?: string },
): string {
  const id = globalThis.crypto.randomUUID();
  db.prepare(
    `INSERT INTO inbox_event(id, received_at, source, source_ref, type, payload, status, error)
     VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`,
  ).run(
    id,
    new Date().toISOString(),
    input.source,
    input.sourceRef ?? null,
    input.type,
    JSON.stringify(input.payload),
    input.error ?? null,
  );
  return id;
}

export function exportAll(db: DatabaseSync): {
  exportedAt: string;
  activities: Activity[];
  quests: QuestCompletion[];
  settings: Record<string, string>;
} {
  const settings: Record<string, string> = {};
  const rows = db.prepare('SELECT key, value FROM settings').all() as Array<{ key: string; value: string }>;
  for (const row of rows) settings[row.key] = row.value;

  return {
    exportedAt: new Date().toISOString(),
    activities: listActivities(db),
    quests: listAllQuestCompletions(db),
    settings,
  };
}

function rowToActivity(row: Record<string, unknown>): Activity {
  return {
    id: String(row.id),
    startedAt: String(row.started_at),
    day: String(row.day),
    durationMin: Number(row.duration_min),
    domainId: String(row.domain_id),
    subdomain: row.subdomain === null || row.subdomain === undefined ? undefined : String(row.subdomain),
    intensity: String(row.intensity) as Intensity,
    source: String(row.source) as SourceKind,
    sourceRef: row.source_ref === null || row.source_ref === undefined ? undefined : String(row.source_ref),
    verified: Number(row.verified) === 1,
    note: row.note === null || row.note === undefined ? undefined : String(row.note),
    metrics: row.metrics ? (JSON.parse(String(row.metrics)) as Record<string, number | string | boolean>) : undefined,
    nodeIds: row.node_ids ? (JSON.parse(String(row.node_ids)) as string[]) : undefined,
    formulaVersion: Number(row.formula_version),
  };
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && /UNIQUE constraint failed/i.test(error.message);
}
