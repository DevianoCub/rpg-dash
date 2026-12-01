import type { DatabaseSync } from 'node:sqlite';
import { newActivity } from '../core/activity.ts';
import { localIso } from '../core/time.ts';
import type { Intensity, SourceKind } from '../core/types.ts';
import { DOMAIN_MAP } from '../data/domains.ts';
import { getInboxEvent, insertActivity, insertInboxEvent, setInboxStatus } from '../db/store.ts';

const INTENSITIES: ReadonlySet<string> = new Set(['recovery', 'light', 'normal', 'hard', 'max']);
const SOURCES: ReadonlySet<string> = new Set([
  'manual',
  'cli',
  'github',
  'wakatime',
  'activitywatch',
  'htb',
  'health',
  'telegram',
  'import',
]);

export interface IngestResult {
  accepted: number;
  duplicates: number;
  inbox: number;
  inboxIds: string[];
  ids: string[];
}

export const EMPTY_INGEST_RESULT: IngestResult = {
  accepted: 0,
  duplicates: 0,
  inbox: 0,
  inboxIds: [],
  ids: [],
};

/**
 * Ingests one event. Only `activity` events become activities; everything
 * else is parked in the inbox so nothing is lost silently.
 */
export function ingestEvent(db: DatabaseSync, raw: unknown): IngestResult {
  if (!isRecord(raw)) {
    const inboxId = insertInboxEvent(db, {
      source: 'import',
      type: 'unknown',
      payload: raw,
      error: 'Event must be a JSON object',
    });
    return { accepted: 0, duplicates: 0, inbox: 1, inboxIds: [inboxId], ids: [] };
  }

  const type = typeof raw.type === 'string' ? raw.type : 'unknown';
  const source = typeof raw.source === 'string' ? raw.source : 'import';
  const sourceRef = resolveSourceRef(raw, source);

  if (type !== 'activity') {
    const inboxId = insertInboxEvent(db, { source, sourceRef, type, payload: raw });
    return { accepted: 0, duplicates: 0, inbox: 1, inboxIds: [inboxId], ids: [] };
  }

  try {
    const startedAt =
      typeof raw.occurred_at === 'string'
        ? raw.occurred_at
        : typeof raw.startedAt === 'string'
          ? raw.startedAt
          : localIso();

    const domainId = String(raw.domain ?? raw.domainId ?? '');
    if (!DOMAIN_MAP.has(domainId)) throw new Error(`Unknown domain: ${domainId}`);

    const intensity = (typeof raw.intensity === 'string' ? raw.intensity : 'normal') as Intensity;
    if (!INTENSITIES.has(intensity)) throw new Error(`Unknown intensity: ${intensity}`);

    const duration = Number(raw.duration_min ?? raw.durationMin ?? raw.minutes);
    if (!Number.isFinite(duration) || duration <= 0) throw new Error('duration_min must be positive');

    const rawNodes = raw.nodes ?? raw.nodeIds;
    const activity = newActivity({
      startedAt,
      durationMin: duration,
      domainId,
      intensity,
      source: (SOURCES.has(source) ? source : 'import') as SourceKind,
      sourceRef,
      note: typeof raw.note === 'string' ? raw.note : undefined,
      nodeIds: toNodeIds(rawNodes),
      metrics: toMetrics(raw.metrics),
    });

    const result = insertActivity(db, activity);
    return {
      accepted: result.duplicate ? 0 : 1,
      duplicates: result.duplicate ? 1 : 0,
      inbox: 0,
      inboxIds: [],
      ids: [result.activity.id],
    };
  } catch (error) {
    const inboxId = insertInboxEvent(db, {
      source,
      sourceRef,
      type,
      payload: raw,
      error: error instanceof Error ? error.message : 'Invalid event',
    });
    return { accepted: 0, duplicates: 0, inbox: 1, inboxIds: [inboxId], ids: [] };
  }
}

/** Re-runs a parked inbox event and marks the outcome. Returns null if missing. */
export function replayInboxEvent(
  db: DatabaseSync,
  id: string,
): (IngestResult & { status: string; eventId: string }) | null {
  const event = getInboxEvent(db, id);
  if (!event) return null;

  const result = ingestEvent(db, event.payload);
  const status = result.inbox > 0 ? 'rejected' : result.duplicates > 0 ? 'duplicate' : 'processed';
  setInboxStatus(db, event.id, status);
  return { ...result, status, eventId: event.id };
}

export function ingestBatch(db: DatabaseSync, events: readonly unknown[]): IngestResult {
  const total: IngestResult = { accepted: 0, duplicates: 0, inbox: 0, inboxIds: [], ids: [] };
  for (const event of events) {
    const result = ingestEvent(db, event);
    total.accepted += result.accepted;
    total.duplicates += result.duplicates;
    total.inbox += result.inbox;
    total.inboxIds.push(...result.inboxIds);
    total.ids.push(...result.ids);
  }
  return total;
}

function resolveSourceRef(raw: Record<string, unknown>, source: string): string | undefined {
  if (typeof raw.sourceRef === 'string' && raw.sourceRef) return raw.sourceRef;
  const id =
    typeof raw.id === 'string'
      ? raw.id
      : typeof raw.eventId === 'string'
        ? raw.eventId
        : typeof raw.idempotencyKey === 'string'
          ? raw.idempotencyKey
          : undefined;
  return id ? `${source}:${id}` : undefined;
}

function toNodeIds(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const ids = value.filter((id): id is string => typeof id === 'string');
  return ids.length > 0 ? ids : undefined;
}

function toMetrics(value: unknown): Record<string, number | string | boolean> | undefined {
  if (!isRecord(value)) return undefined;
  const metrics: Record<string, number | string | boolean> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'number' || typeof entry === 'string' || typeof entry === 'boolean') {
      metrics[key] = entry;
    }
  }
  return Object.keys(metrics).length > 0 ? metrics : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
