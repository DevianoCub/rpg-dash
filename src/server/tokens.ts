import type { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';

export interface TokenRecord {
  id: string;
  name: string;
  scopes: string;
  createdAt: string;
  lastUsedAt?: string;
  revokedAt?: string;
}

export interface CreatedToken extends TokenRecord {
  /** Plaintext token. Shown once, never stored. */
  token: string;
}

/**
 * API tokens are for local clients (the CLI, a phone shortcut, an import
 * script). Only a SHA-256 hash is stored; the plaintext is printed once.
 */
export function createApiToken(db: DatabaseSync, name: string, scopes = 'ingest'): CreatedToken {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Token name cannot be empty');
  if (trimmed.length > 80) throw new Error('Token name is too long (max 80)');

  const token = `rpg_${randomBytes(24).toString('base64url')}`;
  const id = globalThis.crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const tokenHash = hashToken(token);

  db.prepare(
    'INSERT INTO api_token(id, name, token_hash, scopes, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run(id, trimmed, tokenHash, scopes, createdAt);

  return { id, name: trimmed, scopes, createdAt, token };
}

export function listApiTokens(db: DatabaseSync): TokenRecord[] {
  const rows = db
    .prepare(
      `SELECT id, name, scopes, created_at, last_used_at, revoked_at
       FROM api_token ORDER BY created_at DESC`,
    )
    .all() as Array<Record<string, unknown>>;

  return rows.map(rowToToken);
}

export function revokeApiToken(db: DatabaseSync, id: string): boolean {
  const result = db
    .prepare('UPDATE api_token SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL')
    .run(new Date().toISOString(), id);
  return Number(result.changes) > 0;
}

export function hasActiveTokens(db: DatabaseSync): boolean {
  const row = db.prepare('SELECT COUNT(*) AS count FROM api_token WHERE revoked_at IS NULL').get() as
    | { count: number }
    | undefined;
  return Number(row?.count ?? 0) > 0;
}

export function verifyApiToken(db: DatabaseSync, token: string): TokenRecord | null {
  const cleaned = token.trim();
  if (!cleaned) return null;

  const row = db
    .prepare(
      `SELECT id, name, scopes, created_at, last_used_at, revoked_at
       FROM api_token WHERE token_hash = ? AND revoked_at IS NULL`,
    )
    .get(hashToken(cleaned)) as Record<string, unknown> | undefined;

  if (!row) return null;
  db.prepare('UPDATE api_token SET last_used_at = ? WHERE id = ?').run(new Date().toISOString(), String(row.id));
  return rowToToken(row);
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function rowToToken(row: Record<string, unknown>): TokenRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    scopes: String(row.scopes ?? 'ingest'),
    createdAt: String(row.created_at),
    ...(row.last_used_at ? { lastUsedAt: String(row.last_used_at) } : {}),
    ...(row.revoked_at ? { revokedAt: String(row.revoked_at) } : {}),
  };
}
